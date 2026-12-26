import { ApiError } from "./api.ts";
import { PickError } from "./errors.ts";
import { withoutPlayed } from "./played.ts";
import type { Song, TrackMatch } from "./types.ts";

const MOST_MISSES = 10; // Songs in a row TIDAL can be missing before asking whether to go on

export interface PickedSong extends Song, TrackMatch {
  source: Song; // The playlist's own copy
}

// Picks random songs TIDAL has. Every song comes up once before any repeats, and songs played in the last hour,
// even in another playlist, only come up when there's nothing else left.
export class SongPicker {
  #songs: Song[]; // Without those TIDAL turned out not to have
  #unplayed: Song[] = [];
  readonly #findTrack: (song: Song) => Promise<TrackMatch>;
  readonly #random: () => number;

  constructor(songs: Song[], findTrack: (song: Song) => Promise<TrackMatch>, random: () => number = Math.random) {
    this.#songs = songs;
    this.#findTrack = findTrack;
    this.#random = random;
  }

  // The current song is the playlist's copy of the one playing, so it doesn't come up twice in a row.
  async pick(current?: Song): Promise<PickedSong> {
    let misses = 0;
    while (this.#songs.length) {
      if (misses++ === MOST_MISSES)
        throw new PickError("A lot of these songs aren't on TIDAL. There may still be some that are.", "Continue anyway");
      if (!this.#unplayed.length)
        this.#unplayed = this.#songs.filter((song) => song !== current || this.#songs.length === 1);
      const choices = [this.#unplayed, this.#songs].map(withoutPlayed).find((list) => list.length) ?? this.#unplayed;
      const source = choices[Math.floor(this.#random() * choices.length)];
      if (!source) break;
      this.#unplayed = this.#unplayed.filter((song) => song !== source);

      try {
        return { source, ...source, ...(await this.#findTrack(source)) };
      } catch (error) {
        const unplayable = error instanceof ApiError && (error.code === "not_on_tidal" || error.code === "bad_song");
        if (!unplayable) {
          this.#unplayed.push(source);
          throw error;
        }
        this.#songs = this.#songs.filter((song) => song !== source);
      }
    }
    throw new PickError("TIDAL doesn't have any songs from this playlist.", "");
  }
}
