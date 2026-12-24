import { plain, plainTitle } from "../src/text.ts";
import type { Song } from "../src/types.ts";
import { createClient } from "./request.ts";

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

interface TracksReply {
  data?: Track[];
}

interface SearchReply {
  included?: (Artist | Track)[];
}

const callApi = createClient("tidal", "https://auth.tidal.com/v1/oauth2/token");

// Turns "PT6M10S" into 370.
function toSeconds(duration: string | undefined): number {
  const [, hours = 0, minutes = 0, seconds = 0] = duration?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ?? [];
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

function get<T>(env: Env, path: string, params: Record<string, string> | [string, string][]): Promise<T> {
  const keys = { id: env.TIDAL_CLIENT_ID, secret: env.TIDAL_CLIENT_SECRET };
  return callApi<T>(keys, `https://openapi.tidal.com/v2/${path}?${new URLSearchParams(params)}`, {
    headers: { Accept: "application/vnd.api+json" },
  });
}

const canStream = (track: Track) => track.attributes?.availability?.includes("STREAM");
const isHiRes = (track: Track) => track.attributes?.mediaTags?.includes("HIRES_LOSSLESS");

// Finds a release of one exact recording. Artists can make a preview start partway through a song, and TIDAL
// doesn't say when they have. It only seems to happen on hi-res releases, so this prefers any other kind.
async function findRecording(env: Env, country: string, isrc: string): Promise<Track | undefined> {
  try {
    const { data = [] } = await get<TracksReply>(env, "tracks", { "filter[isrc]": isrc, countryCode: country });
    const releases = data.filter(canStream);
    return releases.find((track) => !isHiRes(track)) ?? releases[0];
  } catch (error) {
    console.error(error); // Searching by title can still find it
  }
}

// Finds the TIDAL track ID for a Spotify song, or undefined if TIDAL doesn't have it.
export async function findTrack(
  env: Env,
  country: string,
  { title, artists, seconds, isrc }: Song,
): Promise<string | undefined> {
  const exact = isrc && (await findRecording(env, country, isrc));
  if (exact) return exact.id;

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
  if (isHiRes(best) && bestIsrc && bestIsrc !== isrc) best = (await findRecording(env, country, bestIsrc)) ?? best;
  return best.id;
}
