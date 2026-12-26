import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Song } from "../../src/types.ts";

const MINUTE = 60 * 1000;
const song = (title: string, ...artists: string[]): Song => ({ title, artists, seconds: 180 });

// A new copy of the module remembers nothing itself, like another tab.
async function openTab() {
  vi.resetModules();
  return import("../../src/played.ts");
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("leaves out a song for an hour", async () => {
  const { recordPlayed, withoutPlayed } = await openTab();
  const songs = [song("One", "Artist"), song("Two", "Artist")];
  recordPlayed(songs[0]!);
  vi.advanceTimersByTime(59 * MINUTE);
  expect(withoutPlayed(songs)).toEqual([songs[1]]);
  vi.advanceTimersByTime(MINUTE);
  expect(withoutPlayed(songs)).toEqual(songs);
});

it("leaves out other releases that share an artist, but not covers", async () => {
  const { recordPlayed, withoutPlayed } = await openTab();
  const cover = song("One", "Someone Else");
  recordPlayed(song("One", "Artist", "Guest"));
  expect(withoutPlayed([song("One - 2009 Remaster", "Guest"), cover])).toEqual([cover]);
});

it("shares what was played with other tabs", async () => {
  const first = await openTab();
  const second = await openTab();
  first.recordPlayed(song("One", "Artist"));
  expect(second.withoutPlayed([song("One", "Artist")])).toEqual([]);
});

it("ignores saved times that are broken or in the future", async () => {
  localStorage.setItem("ezguesser:played", JSON.stringify({ "one\nartist": "x", "two\nartist": Date.now() + MINUTE }));
  const { withoutPlayed } = await openTab();
  const songs = [song("One", "Artist"), song("Two", "Artist")];
  expect(withoutPlayed(songs)).toEqual(songs);
});

it("still remembers when the browser blocks storage", async () => {
  const { recordPlayed, withoutPlayed } = await openTab();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  recordPlayed(song("One", "Artist"));
  expect(withoutPlayed([song("One", "Artist")])).toEqual([]);
});
