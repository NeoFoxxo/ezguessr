// Remembers the songs played in the last hour, in any playlist or tab, so they don't come up again too soon.

import { local, read, write } from "./stats.svelte.ts";
import { plain, plainTitle } from "./text.ts";
import type { Song } from "./types.ts";

const KEY = "ezguesser:played";
const HOUR = 60 * 60 * 1000;

let played = new Map<string, number>(); // Song keys to when they were played. Used alone if storage is blocked.

// One for each artist. Two songs are the same if they share any, which is how guesses are matched too.
function getKeys({ title, artists }: Song): string[] {
  return artists.map((artist) => `${plainTitle(title)}\n${plain(artist)}`);
}

// Picks up what other tabs have saved, and forgets anything over an hour old.
function refresh() {
  const saved = Object.entries(read(local, KEY) ?? {});
  const now = Date.now();
  played = new Map(
    [...played, ...saved].filter(
      (entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] <= now && now - entry[1] < HOUR,
    ),
  );
}

export function recordPlayed(song: Song) {
  refresh();
  for (const key of getKeys(song)) played.set(key, Date.now());
  write(local, KEY, Object.fromEntries(played));
}

export function withoutPlayed(songs: Song[]): Song[] {
  refresh();
  return songs.filter((song) => !getKeys(song).some((key) => played.has(key)));
}
