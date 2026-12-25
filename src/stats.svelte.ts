// Every playlist has its own stats. The streak lasts for the tab's session, including refreshes.
// The rest is kept between visits.

type Guesses = Record<string, number>; // Seconds unlocked to the number of guesses made then

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

// Browsers can block storage, and players can edit it. The game carries on without it either way.
export function read(storage: () => Storage, key: string): unknown {
  try {
    return JSON.parse(storage().getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function write(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Still counted until the page closes
  }
}

export const local = () => localStorage;
const session = () => sessionStorage;

function readCount(storage: () => Storage, key: string): number {
  const value = read(storage, key);
  return isCount(value) ? value : 0;
}

function readGuesses(key: string): Guesses {
  const value = read(local, key);
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => isCount(entry[1])));
}

const highScoreKey = (playlistId: string) => `ezguesser:high-score:${playlistId}`;

export const readHighScore = (playlistId: string) => readCount(local, highScoreKey(playlistId));

export class Stats {
  #streakKey: string;
  #highScoreKey: string;
  #guessesKey: string;

  streak = $state(0); // Songs in a row
  highScore = $state(0);
  guesses = $state.raw<Guesses>({});

  constructor(playlistId: string) {
    this.#streakKey = `ezguesser:streak:${playlistId}`;
    this.#highScoreKey = highScoreKey(playlistId);
    this.#guessesKey = `ezguesser:guesses:${playlistId}`;
    this.streak = readCount(session, this.#streakKey);
    this.highScore = Math.max(this.streak, readCount(local, this.#highScoreKey));
    this.guesses = readGuesses(this.#guessesKey);
  }

  // Another tab may have saved since this one loaded, so its numbers are picked up before adding to them.
  recordGuess(seconds: number) {
    const saved = readGuesses(this.#guessesKey);
    const count = Math.max(saved[seconds] ?? 0, this.guesses[seconds] ?? 0) + 1;
    this.guesses = { ...this.guesses, ...saved, [seconds]: count };
    write(local, this.#guessesKey, this.guesses);
  }

  recordRound(won: boolean) {
    this.streak = won ? this.streak + 1 : 0;
    this.highScore = Math.max(this.highScore, this.streak, readCount(local, this.#highScoreKey));
    write(session, this.#streakKey, this.streak);
    write(local, this.#highScoreKey, this.highScore);
  }
}
