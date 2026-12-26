import type { Service } from "./types.ts";

// Accepts a playlist link, a spotify:playlist: address or just the ID.
export function getPlaylistId(text: string): string | undefined {
  const trimmed = text.trim();
  const spotify = trimmed.match(/(?:^|playlist[/:])([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1];
  const tidal = trimmed.match(/(?:^|playlist\/)([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?![\w-])/i)?.[1];
  return spotify ?? tidal?.toLowerCase();
}

// Only TIDAL's IDs have dashes.
export const getService = (id: string): Service => (id.includes("-") ? "tidal" : "spotify");

export function getLink(id: string): string {
  return `https://${getService(id) === "tidal" ? "tidal.com" : "open.spotify.com"}/playlist/${id}`;
}

// Whether some text is meant as a link, even one that doesn't work, rather than a playlist's name.
export function isLink(text: string): boolean {
  return !!getPlaylistId(text) || /:\/\/|^\s*(?:www\.|spotify:\w)|\b(?:spotify|tidal)\.(?:com|link|app)\b/i.test(text);
}
