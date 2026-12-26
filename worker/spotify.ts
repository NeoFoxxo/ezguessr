import type { Playlist } from "../src/types.ts";
import { AppError, request } from "./request.ts";

const EMBED_LIMIT = 100;
const EMBED_DATA = '<script id="__NEXT_DATA__" type="application/json">';

// The parts of Spotify's embed page that are used here.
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

export async function getPlaylist(id: string): Promise<Playlist> {
  const playlist = await fromEmbed(id);
  if (!playlist.songs.length) throw new AppError(playlist.skipped ? "no_songs" : "empty", 422);
  return playlist;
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
async function fromEmbed(id: string): Promise<Playlist> {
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
    cut: isCut ? { reason: "embed", loaded: entries.length, total } : undefined,
  };
}
