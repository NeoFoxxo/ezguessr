import { plain, plainTitle } from "../src/text.ts";
import type { PlaylistMatch, PlaylistPart, Preview, Song, TrackMatch } from "../src/types.ts";
import { AppError, createClient, type JsonOptions } from "./request.ts";

const PAGES_PER_PART = 5; // TIDAL sends 20 songs a page, whatever size is asked for

// The parts of TIDAL's replies that are used here.
interface Artist {
  type: "artists";
  id: string;
  attributes?: { name: string };
}

interface Track {
  type: "tracks";
  id: string;
  attributes?: {
    title: string;
    duration?: string;
    isrc?: string;
    availability?: string[];
    mediaTags?: string[];
  };
  relationships?: { artists?: { data?: { id: string }[] } };
}

interface Album {
  type: "albums";
  id: string;
  attributes?: { releaseDate?: string };
}

interface TracksReply {
  data?: Track[];
  included?: Album[];
}

interface SearchReply {
  included?: (Artist | Track)[];
}

interface Artwork {
  type: "artworks";
  id: string;
  attributes?: { files?: { href: string; meta?: { width?: number } }[] };
}

interface FoundPlaylist {
  type: "playlists";
  id: string;
  attributes?: { name?: string; numberOfTrackItems?: number }; // Not numberOfItems, which counts videos too
  relationships?: { coverArt?: { data?: { id: string }[] } };
}

interface PlaylistSearchReply {
  data?: { relationships?: { playlists?: { data?: { id: string }[] } } }[];
  included?: (Artwork | FoundPlaylist)[];
}

interface PlaylistReply {
  data?: { attributes?: { name?: string; numberOfItems?: number } };
}

interface ItemsReply {
  data?: { type: string; id: string }[];
  included?: (Artist | Track)[];
  links?: { meta?: { nextCursor?: string } };
}

interface ManifestReply {
  data?: { attributes?: { uri?: string } };
}

const callApi = createClient("tidal", "https://auth.tidal.com/v1/oauth2/token");

// Turns "PT6M10S" into 370.
function toSeconds(duration: string | undefined): number {
  const [, hours = 0, minutes = 0, seconds = 0] = duration?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ?? [];
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

type Params = Record<string, string> | [string, string][];

function find<T>(env: Env, path: string, params: Params, options: JsonOptions = { missingOk: true }): Promise<T | undefined> {
  const keys = { id: env.TIDAL_CLIENT_ID, secret: env.TIDAL_CLIENT_SECRET };
  return callApi<T>(keys, `https://openapi.tidal.com/v2/${path}?${new URLSearchParams(params)}`, {
    headers: { Accept: "application/vnd.api+json" },
    ...options,
  });
}

// The same, for addresses that always exist. A 404 is an error.
const get = <T>(env: Env, path: string, params: Params, quick = false) => find<T>(env, path, params, { quick }) as Promise<T>;

const canStream = (track: Track) => track.attributes?.availability?.includes("STREAM");
const isHiRes = (track: Track) => track.attributes?.mediaTags?.includes("HIRES_LOSSLESS");

// The year of the earliest album. A recording is often on later reissues and compilations too.
function firstYear(albums: Album[]): number | undefined {
  const years = albums.map((album) => Number(album.attributes?.releaseDate?.slice(0, 4))).filter((year) => year > 0);
  return years.length ? Math.min(...years) : undefined;
}

// Finds a release of one exact recording, and the year it first came out. Artists can make a preview start partway
// through a song, and TIDAL doesn't say when they have. It only seems to happen on hi-res releases, so this prefers
// any other kind.
async function findRecording(env: Env, country: string, isrc: string): Promise<TrackMatch | undefined> {
  try {
    const { data = [], included = [] } = await get<TracksReply>(env, "tracks", {
      "filter[isrc]": isrc,
      countryCode: country,
      include: "albums",
    });
    const releases = data.filter(canStream);
    const best = releases.find((track) => !isHiRes(track)) ?? releases[0];
    return best && { id: best.id, year: firstYear(included) };
  } catch (error) {
    console.error(error); // Searching by title can still find it
  }
}

// Finds the TIDAL track for a Spotify song, or undefined if TIDAL doesn't have it.
export async function findTrack(
  env: Env,
  country: string,
  { title, artists, seconds, isrc }: Song,
): Promise<TrackMatch | undefined> {
  const exact = isrc && (await findRecording(env, country, isrc));
  if (exact) return exact;

  const wantedTitle = plainTitle(title);
  const wantedArtists = new Set(artists.map(plain));

  const { included = [] } = await get<SearchReply>(env, "searchResults", [
    ["filter[query]", `${wantedTitle} ${artists[0]}`],
    ["countryCode", country],
    ["include", "tracks"],
    ["include", "tracks.artists"],
  ]);
  const matchingArtists = new Set<string>();
  for (const item of included) {
    if (item.type === "artists" && wantedArtists.has(plain(item.attributes?.name ?? ""))) matchingArtists.add(item.id);
  }

  // Several releases can match, so take the one closest in length. That avoids remixes and live versions.
  let best: Track | undefined;
  let bestGap = Infinity;
  for (const item of included) {
    if (item.type !== "tracks" || !item.attributes || plainTitle(item.attributes.title) !== wantedTitle) continue;
    if (!canStream(item)) continue;
    if (!item.relationships?.artists?.data?.some((artist) => matchingArtists.has(artist.id))) continue;

    const gap = Math.abs(toSeconds(item.attributes.duration) - seconds);
    if (gap < bestGap) [best, bestGap] = [item, gap];
  }
  if (!best) return;

  const bestIsrc = best.attributes?.isrc;
  const recording = bestIsrc && bestIsrc !== isrc ? await findRecording(env, country, bestIsrc) : undefined;
  return { id: (isHiRes(best) && recording?.id) || best.id, year: recording?.year };
}

// Decodes the first base64 data address in some text.
function readData(text = ""): string {
  const data = text.match(/data:[^,\s]*;base64,([\w+/=]+)/)?.[1];
  return data ? atob(data) : "";
}

// Finds the audio of a song's preview, which is what TIDAL's own embedded player plays.
export async function getPreview(env: Env, id: string): Promise<Preview> {
  let reply: ManifestReply | undefined;
  try {
    reply = await find<ManifestReply>(env, `trackManifests/${id}`, {
      adaptive: "false",
      formats: "AACLC", // Every browser can play it
      manifestType: "HLS",
      uriScheme: "DATA",
      usage: "PLAYBACK",
    });
  } catch (error) {
    // A few releases, such as ones only in Dolby Atmos, can't be played by apps. The keys are fine.
    if (!(error instanceof AppError && error.message.includes("CLIENT_NOT_ENTITLED"))) throw error;
  }
  if (!reply) throw new AppError("not_on_tidal", 404);

  // The address holds a playlist of qualities, which holds the playlist of audio parts.
  const playlist = readData(readData(reply.data?.attributes?.uri));
  const header = playlist.match(/#EXT-X-MAP:URI="([^"]+)"/)?.[1];
  const parts = [...playlist.matchAll(/#EXTINF:([\d.]+).*\n(https:.+)/g)].map(([, seconds, url = ""]) => ({
    url,
    seconds: Number(seconds),
  }));
  if (!header || !parts.length) throw new AppError("tidal_changed", 502, "no audio in the preview");
  return { header, parts };
}

// Finds playlists by name, best match first.
export async function searchPlaylists(env: Env, country: string, query: string, limit: number): Promise<PlaylistMatch[]> {
  const { data, included = [] } = await get<PlaylistSearchReply>(
    env,
    "searchResults",
    [
      ["filter[query]", query],
      ["countryCode", country],
      ["include", "playlists"],
      ["include", "playlists.coverArt"],
    ],
    true,
  );
  const covers = new Map<string, string>();
  const playlists = new Map<string, FoundPlaylist>();
  for (const item of included) {
    if (item.type === "playlists") playlists.set(item.id, item);
    else if (item.type === "artworks") {
      const [smallest] = (item.attributes?.files ?? []).toSorted((a, b) => (a.meta?.width ?? 0) - (b.meta?.width ?? 0));
      if (smallest) covers.set(item.id, smallest.href);
    }
  }

  // Only this list is in order of relevance.
  const ranked = data?.[0]?.relationships?.playlists?.data;
  if (!Array.isArray(ranked)) throw new AppError("tidal_changed", 502, "no playlists in the search");
  const matches = ranked.flatMap(({ id }): PlaylistMatch[] => {
    const { attributes, relationships } = playlists.get(id) ?? {};
    if (!attributes?.name || !attributes.numberOfTrackItems) return [];
    const cover = covers.get(relationships?.coverArt?.data?.[0]?.id ?? "");
    return [{ id, name: attributes.name, songs: attributes.numberOfTrackItems, cover }];
  });
  return matches.slice(0, limit);
}

// Lists the songs on one page of a playlist. Songs that can't be streamed are kept, as findTrack may know another release.
function readSongs({ data = [], included = [] }: ItemsReply): Song[] {
  const artists = new Map<string, string>();
  const tracks = new Map<string, Track>();
  for (const item of included) {
    if (item.type === "tracks") tracks.set(item.id, item);
    else if (item.type === "artists" && item.attributes?.name) artists.set(item.id, item.attributes.name);
  }

  return data.flatMap(({ type, id }) => {
    const track = type === "tracks" ? tracks.get(id) : undefined;
    const names = track?.relationships?.artists?.data?.flatMap((artist) => artists.get(artist.id) ?? []);
    if (!track?.attributes?.title || !names?.length) return [];
    const { title, duration, isrc } = track.attributes;
    return { title, artists: names, seconds: toSeconds(duration), isrc };
  });
}

// Reads the part of a playlist that starts at the cursor, or the first part without one.
export async function getPlaylistPart(env: Env, country: string, id: string, cursor?: string): Promise<PlaylistPart> {
  const details = await find<PlaylistReply>(env, `playlists/${id}`, { countryCode: country });
  if (!details) throw new AppError("not_found", 404);

  const songs: Song[] = [];
  let loaded = 0;
  let next = cursor;
  for (let page = 0; page < PAGES_PER_PART; page++) {
    const params: Record<string, string> = { countryCode: country, include: "items.artists" };
    if (next) params["page[cursor]"] = next;
    let reply: ItemsReply;
    try {
      reply = await get<ItemsReply>(env, `playlists/${id}/relationships/items`, params);
      if (!Array.isArray(reply.data)) throw new AppError("tidal_changed", 502, "no items in the playlist");
    } catch (error) {
      // Send what did load. The next part starts from the page that failed, so it gets another try.
      if (!page) throw error;
      console.error(error);
      break;
    }
    const found = readSongs(reply);
    songs.push(...found);
    loaded += reply.data?.length ?? 0;
    next = reply.links?.meta?.nextCursor;
    if (!next) break;
  }

  const { name, numberOfItems } = details.data?.attributes ?? {};
  return { name: name || "TIDAL playlist", songs, skipped: loaded - songs.length, total: numberOfItems ?? loaded, next };
}
