// What the Worker's /api replies look like. Shared, so the page and the Worker always agree.

export interface Song {
  title: string;
  artists: string[];
  seconds: number;
  isrc?: string; // Spotify's embed page doesn't have these
}

export type CutReason = "api_failed" | "embed" | "interrupted" | "too_long";

export interface Playlist {
  name: string;
  songs: Song[];
  skipped: number; // Entries that aren't playable songs
  // Set when part of the playlist is missing. The total is left out if Spotify doesn't say.
  cut?: { reason: CutReason; loaded: number; total?: number };
}

export interface TrackMatch {
  id: string;
}

export type Service = "spotify" | "tidal";

export type WorkerErrorCode =
  | `${Service}_${"busy" | "down" | "changed" | "setup"}`
  | "bad_link"
  | "not_found"
  | "empty"
  | "no_songs"
  | "bad_song"
  | "not_on_tidal"
  | "unknown";

export interface ErrorReply {
  error: WorkerErrorCode;
}
