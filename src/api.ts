import type { ErrorReply, WorkerErrorCode } from "./types.ts";

const TIMEOUT = 40000; // Very long playlists take a while

type ErrorCode = WorkerErrorCode | "offline" | "unreachable" | "timeout";

const MESSAGES: Record<ErrorCode, string> = {
  // Playlists
  bad_link: "That isn't a Spotify playlist link.",
  not_found: "Can't find that playlist. Check the link, and that the playlist is public.",
  empty: "That playlist is empty.",
  no_songs: "That playlist has no songs that can be played, only things like podcasts or local files.",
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

// Fetches from the Worker, where T is what that address replies with. Anything that goes wrong is thrown as an ApiError with a message to show.
export async function getJson<T>(path: string): Promise<T> {
  let response: Response | undefined;
  let data: unknown;
  try {
    response = await fetch(path, { signal: AbortSignal.timeout(TIMEOUT) });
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
