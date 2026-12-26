// Finds TIDAL playlists by name. Spotify only allows searching if the owner of the app has Premium.

import { getJson } from "./api.ts";
import type { PlaylistMatch } from "./types.ts";

const found = new Map<string, PlaylistMatch[]>(); // Earlier searches, so going back to one is instant

export const isKnown = (query: string) => found.has(query);

export async function searchPlaylists(query: string, signal: AbortSignal): Promise<PlaylistMatch[]> {
  const known = found.get(query);
  if (known) return known;
  const results = await getJson<PlaylistMatch[]>(`/api/search?${new URLSearchParams({ q: query })}`, signal);
  found.set(query, results);
  return results;
}
