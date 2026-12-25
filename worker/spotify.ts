import type { CutReason, Playlist } from "../src/types.ts";
import { AppError, createClient, request } from "./request.ts";

const PAGE_SIZE = 100;
const MAX_PAGES = 40; // Cloudflare's free plan allows 50 requests each time the Worker runs
const PAGES_AT_ONCE = 5;
const EMBED_LIMIT = 100;
const ITEM_FIELDS = "total,items(is_local,item(type,name,duration_ms,artists(name),external_ids(isrc)))";
const EMBED_DATA = '<script id="__NEXT_DATA__" type="application/json">';

// The parts of Spotify's replies that are used here.
interface PlaylistDetails {
  name?: string;
}

interface PlaylistPage {
  total: number;
  items: (PlaylistEntry | null)[];
}

interface PlaylistEntry {
  is_local?: boolean;
  item?: Track | Episode | null;
}

interface Track {
  type: "track";
  name?: string;
  duration_ms: number;
  artists?: { name: string }[];
  external_ids?: { isrc?: string };
}

interface Episode {
  type: "episode";
}

interface EmbedData {
  props: { pageProps: EmbedPage };
}

interface EmbedPage {
  status?: number;
  state?: { data?: { entity?: { name?: string; trackList?: EmbedTrack[] } } };
}

interface EmbedTrack {
  entityType: string;
  title?: string;
  subtitle?: string;
  duration: number;
}

const callApi = createClient("spotify", "https://accounts.spotify.com/api/token");

export async function getPlaylist(env: Env, id: string): Promise<Playlist> {
  let playlist: Playlist | undefined;
  let apiFailed = false;
  if (env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET) {
    try {
      playlist = await fromApi(env, id);
    } catch (error) {
      console.error(error);
      apiFailed = true;
    }
  }
  // The API doesn't share playlists made by Spotify itself, such as Today's Top Hits.
  playlist ??= await fromEmbed(id, apiFailed);

  if (!playlist.songs.length) throw new AppError(playlist.skipped ? "no_songs" : "empty", 422);
  return playlist;
}

async function fromApi(env: Env, id: string): Promise<Playlist | undefined> {
  const keys = { id: env.SPOTIFY_CLIENT_ID, secret: env.SPOTIFY_CLIENT_SECRET };
  const get = <T>(path: string, params: Record<string, string>) =>
    callApi<T>(keys, `https://api.spotify.com/v1/playlists/${id}${path}?${new URLSearchParams(params)}`, { missingOk: true });
  const getPage = (number: number) =>
    get<PlaylistPage>("/items", {
      limit: String(PAGE_SIZE),
      offset: String(number * PAGE_SIZE),
      fields: ITEM_FIELDS,
    });

  const [details, first] = await Promise.all([
    get<PlaylistDetails>("", { fields: "name" }).catch(() => undefined), // Playable without its name
    getPage(0),
  ]);
  if (!first) return;
  if (!Array.isArray(first.items) || !Number.isInteger(first.total)) throw new AppError("spotify_changed", 502);

  // If a page fails, keep the songs from the others.
  const entries = [...first.items];
  const pageCount = Math.ceil(first.total / PAGE_SIZE);
  const lastPage = Math.min(pageCount, MAX_PAGES);
  let failed = false;
  for (let next = 1; next < lastPage && !failed; next += PAGES_AT_ONCE) {
    const count = Math.min(PAGES_AT_ONCE, lastPage - next);
    const pages = await Promise.allSettled(Array.from({ length: count }, (_, i) => getPage(next + i)));
    for (const page of pages) {
      const items = page.status === "fulfilled" ? page.value?.items : undefined;
      if (Array.isArray(items)) entries.push(...items);
      else {
        failed = true;
        console.error(page.status === "rejected" ? page.reason : "Spotify left out a page");
      }
    }
  }

  const songs = entries.flatMap((entry) => {
    const item = entry?.item;
    if (entry?.is_local || item?.type !== "track" || !item.name || !item.artists?.[0]?.name) return [];
    return {
      title: item.name,
      artists: item.artists.map((artist) => artist.name).filter(Boolean),
      seconds: Math.round(item.duration_ms / 1000) || 0,
      isrc: item.external_ids?.isrc,
    };
  });

  const reason: CutReason | undefined = failed ? "interrupted" : pageCount > MAX_PAGES ? "too_long" : undefined;
  return {
    service: "spotify",
    name: details?.name || "Spotify playlist",
    songs,
    skipped: entries.length - songs.length,
    cut: reason && { reason, loaded: entries.length, total: first.total },
  };
}

// Reads the playlist's size from its normal page. It's near the top, so the rest isn't downloaded.
// Returns undefined if that doesn't work, as the playlist can be played without it.
async function getSongCount(id: string): Promise<number | undefined> {
  try {
    const response = await fetch(`https://open.spotify.com/playlist/${id}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok || !response.body) return;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let html = "";
    while (html.length < 200_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += value;
      const count = html.match(/"music:song_count" content="(\d+)"/)?.[1];
      if (count) {
        reader.cancel().catch(() => {});
        return Number(count);
      }
    }
    reader.cancel().catch(() => {});
  } catch (error) {
    console.error(error);
  }
}

// Reads the public embed page, which has at most the first 100 songs.
async function fromEmbed(id: string, apiFailed: boolean): Promise<Playlist> {
  const [html, total] = await Promise.all([
    request("spotify", `https://open.spotify.com/embed/playlist/${id}`, { as: "text", missingOk: true }),
    getSongCount(id),
  ]);
  if (html === undefined) throw new AppError("not_found", 404);

  let page: EmbedPage;
  try {
    const start = html.indexOf(EMBED_DATA) + EMBED_DATA.length;
    const data = JSON.parse(html.slice(start, html.indexOf("</script>", start))) as EmbedData;
    page = data.props.pageProps;
  } catch {
    throw new AppError("spotify_changed", 502, "couldn't read the embed page");
  }
  if (page.status === 404) throw new AppError("not_found", 404);

  const playlist = page.state?.data?.entity;
  if (!Array.isArray(playlist?.trackList)) throw new AppError("spotify_changed", 502, "no songs on the embed page");

  const entries = playlist.trackList;
  const songs = entries.flatMap(({ entityType, title, subtitle, duration }) => {
    if (entityType !== "track" || !title || !subtitle) return [];
    return {
      title,
      // Artists are split by a comma and a non-breaking space, unlike the comma in "Tyler, The Creator".
      artists: subtitle.split(",\u00a0"),
      seconds: Math.round(duration / 1000) || 0,
    };
  });

  const isCut = total === undefined ? entries.length >= EMBED_LIMIT : total > entries.length;
  return {
    service: "spotify",
    name: playlist.name || "Spotify playlist",
    songs,
    skipped: entries.length - songs.length,
    cut: isCut ? { reason: apiFailed ? "api_failed" : "embed", loaded: entries.length, total } : undefined,
  };
}
