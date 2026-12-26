import { expect, it } from "vitest";
import { judgeGuess } from "../../src/match.ts";
import type { Song } from "../../src/types.ts";

const song = (title: string, ...artists: string[]): Song => ({ title, artists, seconds: 180 });
const ANSWER = song("Crazy in Love (feat. JAY-Z)", "Beyoncé", "JAY-Z");

it.each([
  ["the song itself", ANSWER, "right"],
  ["another release", song("Crazy In Love - Remastered", "Beyonce"), "right"],
  ["one that shares only the second artist", song("Crazy in Love", "Someone", "Jay-Z"), "right"],
  ["a cover", song("Crazy in Love", "Someone"), "wrong"],
  ["another song by the artist", song("Halo", "Beyoncé"), "close"],
  ["an unrelated song", song("Hello", "Adele"), "wrong"],
  ["a skip", null, "skipped"],
])("judges %s", (_, picked, verdict) => {
  expect(judgeGuess(picked, ANSWER)).toBe(verdict);
});
