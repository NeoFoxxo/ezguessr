// What the Worker's /api replies look like. Shared, so the page and the Worker always agree.

export interface Song {
  title: string;
  artists: string[];
  seconds: number;
  isrc?: string; // Spotify's embed page doesn't have these
}

export type Service = "spotify" | "tidal";

export type CutReason = "api_failed" | "embed" | "interrupted" | "too_long";

export interface Playlist {
  service: Service;
  name: string;
  songs: Song[];
  skipped: number; // Entries that aren't playable songs
  // Set when part of the playlist is missing. The total is left out if Spotify doesn't say.
  cut?: { reason: CutReason; loaded: number; total?: number };
}

// TIDAL playlists are sent in parts, as a long one takes more requests than the Worker can make at once.
export interface PlaylistPart {
  name: string;
  songs: Song[];
  skipped: number;
  total: number; // Entries in the whole playlist
  next?: string; // The cursor for the next part, left out at the end
}

// A TIDAL playlist found by searching for its name.
export interface PlaylistMatch {
  id: string;
  name: string;
  songs: number;
  cover?: string; // Address of a small image
}

export interface TrackMatch {
  id: string;
  year?: number; // When it first came out, if TIDAL says
}

// Where to download a song's 30 second preview. The addresses stop working after an hour.
export interface Preview {
  header: string; // Goes before the parts to make a playable file
  parts: { url: string; seconds: number }[]; // In order
}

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
