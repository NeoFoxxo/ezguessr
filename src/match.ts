// Decides which songs count as the same, for both guesses and the songs played lately.

import { plain, plainTitle } from "./text.ts";
import type { Song } from "./types.ts";

export type Verdict = "right" | "close" | "wrong" | "skipped";

// One for each artist. Two songs are the same if they share any, so other releases count but covers don't.
export function getKeys({ title, artists }: Song): string[] {
  return artists.map((artist) => `${plainTitle(title)}\n${plain(artist)}`);
}

// Null is a skip. A guess is close if only an artist is right.
export function judgeGuess(picked: Song | null, song: Song): Verdict {
  if (!picked) return "skipped";
  const keys = getKeys(song);
  if (getKeys(picked).some((key) => keys.includes(key))) return "right";
  const artists = song.artists.map(plain);
  return picked.artists.some((artist) => artists.includes(plain(artist))) ? "close" : "wrong";
}
