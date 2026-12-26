import { beforeEach, describe, expect, it, vi } from "vitest";
import { readHighScore, Stats } from "../../src/stats.svelte.ts";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("streak and high score", () => {
  it("grows with each win, and only the streak is lost with a loss", () => {
    const stats = new Stats("a");
    stats.recordRound(true);
    stats.recordRound(true);
    expect(stats).toMatchObject({ streak: 2, highScore: 2 });
    stats.recordRound(false);
    expect(stats).toMatchObject({ streak: 0, highScore: 2 });
  });

  it("is kept after a refresh, separately for each playlist", () => {
    new Stats("a").recordRound(true);
    expect(new Stats("a")).toMatchObject({ streak: 1, highScore: 1 });
    expect(new Stats("b")).toMatchObject({ streak: 0, highScore: 0 });
    expect(readHighScore("a")).toBe(1);
  });

  it("only keeps the high score in a new session", () => {
    new Stats("a").recordRound(true);
    sessionStorage.clear();
    expect(new Stats("a")).toMatchObject({ streak: 0, highScore: 1 });
  });

  it("doesn't replace a better high score from another tab", () => {
    const stats = new Stats("a");
    localStorage.setItem("ezguesser:high-score:a", "9");
    stats.recordRound(true);
    expect(stats.highScore).toBe(9);
    expect(readHighScore("a")).toBe(9);
  });
});

describe("correct guesses", () => {
  it("are counted by the seconds heard", () => {
    const stats = new Stats("a");
    stats.recordCorrectGuess(1);
    stats.recordCorrectGuess(1);
    stats.recordCorrectGuess(0.1);
    expect(stats.correctGuesses).toEqual({ 0.1: 1, 1: 2 });
    expect(new Stats("a").correctGuesses).toEqual({ 0.1: 1, 1: 2 });
  });

  it("add to those from another tab", () => {
    const first = new Stats("a");
    const second = new Stats("a");
    first.recordCorrectGuess(1);
    second.recordCorrectGuess(1);
    second.recordCorrectGuess(4);
    expect(new Stats("a").correctGuesses).toEqual({ 1: 2, 4: 1 });
  });
});

it.each(["not json", "-1", "1.5", '"5"', "null"])("ignores a saved high score of %s", (saved) => {
  localStorage.setItem("ezguesser:high-score:a", saved);
  expect(new Stats("a").highScore).toBe(0);
});

it("ignores saved guesses that aren't counts", () => {
  localStorage.setItem("ezguesser:correct-guesses:a", '{"1": 3, "2": -1, "4": "x"}');
  expect(new Stats("a").correctGuesses).toEqual({ 1: 3 });
});

it("still counts when the browser blocks storage", () => {
  const block = () => {
    throw new Error("blocked");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(block);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(block);
  const stats = new Stats("a");
  stats.recordRound(true);
  stats.recordCorrectGuess(2);
  expect(stats).toMatchObject({ streak: 1, highScore: 1, correctGuesses: { 2: 1 } });
});
