import type { ErrorReply, Playlist, PlaylistPart, Song, TrackMatch, WorkerErrorCode } from "./types.ts";

// Raise this when a playlist reply changes shape, so nobody gets an old one from a cache.
const REPLY_VERSION = 4;
const TIMEOUT = 40000; // Very long playlists take a while

type ErrorCode = WorkerErrorCode | "offline" | "unreachable" | "timeout";

const MESSAGES: Record<ErrorCode, string> = {
  // Playlists
  bad_link: "That isn't a Spotify or TIDAL playlist link.",
  not_found: "Can't find that playlist. Check the link, and that the playlist is public.",
  empty: "That playlist is empty.",
  no_songs: "That playlist has no songs that can be played, only things like podcasts, videos or local files.",
  spotify_busy: "Spotify is getting too many requests right now. Wait a minute and try again.",
  spotify_down: "Spotify isn't responding. Try again in a moment.",
  spotify_changed: "Spotify sent back something unexpected, so the playlist can't be read right now.",
  spotify_setup: "Spotify refused the request, so the playlist can't be read right now.",
  // Songs
  not_on_tidal: "TIDAL doesn't have that song.",
  bad_song: "That song is missing its title or artist.",
  tidal_busy: "TIDAL is getting too many requests right now. Wait a minute and try again.",
  tidal_down: "TIDAL isn't responding. Try again in a moment.",
  tidal_changed: "TIDAL sent back something unexpected. Try again in a moment.",
  tidal_setup: "TIDAL refused the request. The site's TIDAL keys may be missing or wrong.",
  // This page
  offline: "You're offline. Reconnect and try again.",
  unreachable: "Couldn't connect. Check your internet and try again.",
  timeout: "That took too long. Try again.",
  unknown: "Something went wrong. Try again.",
};

// A page left open can be older than the Worker, so the Worker may send codes this page doesn't have.
function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && Object.hasOwn(MESSAGES, code);
}

export class ApiError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(MESSAGES[code]);
    this.code = code;
  }
}

// Fetches from the Worker, where T is what that address replies with. The signal can cancel it. Anything that goes wrong is thrown as an ApiError with a message to show.
export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response | undefined;
  let data: unknown;
  try {
    const timeout = AbortSignal.timeout(TIMEOUT);
    response = await fetch(path, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    data = await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new ApiError("timeout");
    if (!navigator.onLine) throw new ApiError("offline");
    throw new ApiError(response ? "unknown" : "unreachable");
  }
  if (!response.ok) {
    const code = (data as Partial<ErrorReply> | null)?.error;
    throw new ApiError(isErrorCode(code) ? code : "unknown");
  }
  return data as T;
}

// Finds a song on TIDAL.
export function findTrack({ title, artists, seconds, isrc }: Song): Promise<TrackMatch> {
  const params = new URLSearchParams({ title, seconds: String(seconds) });
  for (const artist of artists) params.append("artist", artist);
  if (isrc) params.set("isrc", isrc);
  return getJson<TrackMatch>(`/api/track?${params}`);
}

export function getSpotifyPlaylist(id: string): Promise<Playlist> {
  return getJson<Playlist>(`/api/playlist/${id}?v=${REPLY_VERSION}`);
}

// Loads every part of a TIDAL playlist, however long it is. If a later part fails, the songs so far are kept.
export async function getTidalPlaylist(id: string, onProgress: (loaded: number, total: number) => void): Promise<Playlist> {
  const songs: Song[] = [];
  let name = "";
  let skipped = 0;
  let total = 0;
  let cursor: string | undefined;
  let cut: Playlist["cut"];
  do {
    const params = new URLSearchParams({ v: String(REPLY_VERSION) });
    if (cursor) params.set("cursor", cursor);
    try {
      const part = await getJson<PlaylistPart>(`/api/tidal-playlist/${id}?${params}`);
      songs.push(...part.songs);
      skipped += part.skipped;
      ({ name, total, next: cursor } = part);
      onProgress(songs.length + skipped, total);
    } catch (error) {
      if (!songs.length) throw error;
      cut = { reason: "interrupted", loaded: songs.length + skipped, total };
      break;
    }
  } while (cursor);

  if (!songs.length) throw new ApiError(skipped ? "no_songs" : "empty");
  return { service: "tidal", name, songs, skipped, cut };
}
