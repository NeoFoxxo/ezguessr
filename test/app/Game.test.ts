import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSong } from "../../src/audio.ts";
import Game from "../../src/Game.svelte";
import { Stats } from "../../src/stats.svelte.ts";
import type { Song } from "../../src/types.ts";

vi.mock("../../src/audio.ts", () => ({
  loadSong: vi.fn(async () => ({})),
  unlockAudio: vi.fn(async () => ({})),
  Playback: class {
    position = 0;
    endAt() {}
    cancel() {}
  },
}));

const HOUR = 60 * 60 * 1000;
const song = (title: string, artist: string): Song => ({ title, artists: [artist], seconds: 180 });
const HELLO = song("Hello", "Adele");
const SKYFALL = song("Skyfall", "Adele");
const HALO = song("Halo", "Beyoncé");
const SONGS = [HELLO, SKYFALL, HALO];

const missing = () => Response.json({ error: "not_on_tidal" }, { status: 404 });

let now = Date.parse("2026-01-01T12:00:00Z");
let lookedUp: string[]; // Titles in the order they were picked
let findTrack: (title: string) => Response;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // Songs played by one test would be avoided by the next, so each is later than the last.
  now += 2 * HOUR;
  vi.useFakeTimers({ now, toFake: ["Date"] });
  vi.spyOn(Math, "random").mockReturnValue(0); // Always picks the first song available
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  lookedUp = [];
  findTrack = (title) => Response.json({ id: title, year: 2015 });
  vi.stubGlobal("fetch", async (path: string) => {
    const title = new URL(path, location.href).searchParams.get("title")!;
    lookedUp.push(title);
    return findTrack(title);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const ready = () => waitFor(() => expect(button("Skip").disabled).toBe(false));
const rows = () =>
  within(screen.getByRole("list", { name: "Your guesses" }))
    .getAllByRole("listitem")
    .map((row) => row.textContent.replace(/\s+/g, " ").trim());

function start(songs = SONGS) {
  const leave = vi.fn();
  render(Game, { playlist: { service: "tidal", name: "Mix", songs, skipped: 0 }, playlistId: "id", leave });
  return leave;
}

async function guess({ title, artists }: Song) {
  await fireEvent.input(screen.getByRole("combobox"), { target: { value: `${title} ${artists.join(" ")}` } });
  await fireEvent.mouseDown(screen.getByRole("option", { name: `${title} by ${artists.join(", ")}` }));
  await click("Guess");
}

async function skip(times: number) {
  for (let i = 0; i < times; i++) await click("Skip");
}

describe("a round", () => {
  it("is won by the right song, and counted under the seconds heard", async () => {
    start();
    await ready();
    await skip(2);
    await guess(HELLO);
    const answer = screen.getByRole("status").textContent;
    expect(answer).toContain("You got it");
    expect(answer).toContain("Hello by Adele");
    expect(answer).toContain("2015");
    expect(rows()[2]).toContain("Correct");
    expect(new Stats("id")).toMatchObject({ streak: 1, highScore: 1, correctGuesses: { 4: 1 } });
  });

  it("shows how close each guess was", async () => {
    start();
    await ready();
    await skip(1);
    await guess(HALO);
    await guess(SKYFALL);
    expect(rows()).toEqual(["1s Skipped", "2s Halo by Beyoncé Wrong", "4s Skyfall by Adele Right artist", "7s", "11s", "16s"]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("accepts another release of the same song", async () => {
    const remaster = song("Hello - 2020 Remaster", "Adele");
    start([HELLO, remaster]);
    await ready();
    await guess(remaster);
    expect(screen.getByRole("status").textContent).toContain("You got it");
  });

  it("doesn't accept a cover by someone else", async () => {
    const cover = song("Hello", "Someone Else");
    start([HELLO, cover]);
    await ready();
    await guess(cover);
    expect(rows()[0]).toBe("1s Hello by Someone Else Wrong");
  });

  it("is lost after the last guess, which ends the streak", async () => {
    new Stats("id").recordRound(true);
    start();
    await ready();
    await skip(5);
    expect(screen.queryByRole("status")).toBeNull();
    await skip(1);
    expect(screen.getByRole("status").textContent).toContain("Out of guesses");
    expect(new Stats("id")).toMatchObject({ streak: 0, highScore: 1, correctGuesses: {} });
  });

  it("starts afresh with the next song", async () => {
    start();
    await ready();
    await guess(HELLO);
    await click("Next song");
    await ready();
    expect(rows()).toEqual(["1s", "2s", "4s", "7s", "11s", "16s"]);
    await guess(SKYFALL);
    expect(new Stats("id").streak).toBe(2);
  });
});

describe("picking songs", () => {
  it("plays every song before repeating any", async () => {
    start();
    for (const answer of [HELLO, SKYFALL, HALO]) {
      await ready();
      await guess(answer);
      expect(screen.getByRole("status").textContent).toContain("You got it");
      await click("Next song");
    }
    await ready();
    expect(lookedUp.slice(0, 3)).toEqual(["Hello", "Skyfall", "Halo"]);
  });

  it("avoids songs played in the last hour", async () => {
    localStorage.setItem("ezguesser:played", JSON.stringify({ "hello\nadele": now }));
    start();
    await ready();
    await guess(SKYFALL);
    expect(screen.getByRole("status").textContent).toContain("You got it");
  });

  it("remembers each song it plays, for next time", async () => {
    start();
    await ready();
    expect(JSON.parse(localStorage.getItem("ezguesser:played")!)).toEqual({ "hello\nadele": now });
  });

  it("passes over songs TIDAL doesn't have", async () => {
    findTrack = (title) => (title === "Hello" ? missing() : Response.json({ id: title }));
    start();
    await ready();
    await guess(SKYFALL);
    expect(screen.getByRole("status").textContent).toContain("You got it");
  });

  it("offers another playlist if TIDAL has none of the songs", async () => {
    findTrack = missing;
    const leave = start();
    expect((await screen.findByRole("alert")).textContent).toContain("TIDAL doesn't have any songs");
    await fireEvent.click(screen.getAllByRole("button", { name: "Change playlist" }).at(-1)!);
    expect(leave).toHaveBeenCalledOnce();
  });

  it("asks before going on after ten missing songs", async () => {
    findTrack = (title) => (title === "Last" ? Response.json({ id: title }) : missing());
    start([...Array.from({ length: 10 }, (_, i) => song(`Missing ${i}`, "Someone")), song("Last", "Someone")]);
    expect((await screen.findByRole("alert")).textContent).toContain("A lot of these songs aren't on TIDAL");
    expect(lookedUp).toHaveLength(10);
    await click("Continue anyway");
    await ready();
    expect(lookedUp[10]).toBe("Last");
  });

  it("can try again after an error", async () => {
    findTrack = () => Response.json({ error: "tidal_busy" }, { status: 503 });
    start([HELLO]);
    expect((await screen.findByRole("alert")).textContent).toContain("too many requests");
    findTrack = (title) => Response.json({ id: title });
    await click("Try again");
    await ready();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the 0.1 second clip", () => {
  const checkbox = () => screen.getByRole("checkbox");

  it("is added straight away before the first guess, and remembered", async () => {
    start();
    await ready();
    await fireEvent.click(checkbox());
    expect(rows()).toEqual(["0.1s", "1s", "2s", "4s", "7s", "11s", "16s"]);
    expect(localStorage.getItem("ezguesser:short-clip")).toBe("true");
    await guess(HELLO);
    expect(new Stats("id").correctGuesses).toEqual({ 0.1: 1 });
  });

  it("waits for the next song once a guess is made", async () => {
    start();
    await ready();
    await skip(1);
    await fireEvent.click(checkbox());
    expect(rows()).toHaveLength(6);
    expect(screen.getByText(/changes next song/)).toBeTruthy();
    await guess(HELLO);
    await click("Next song");
    await ready();
    expect(rows()).toHaveLength(7);
  });
});

it("offers a different song when one won't play", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(loadSong).mockRejectedValueOnce(new Error("blocked")).mockRejectedValueOnce(new Error("blocked"));
  start();
  await ready();
  await click("Play");
  expect((await screen.findByRole("alert")).textContent).toContain("TIDAL didn't play this song");
  await click("Try a different song");
  await ready();
  await guess(SKYFALL);
  expect(screen.getByRole("status").textContent).toContain("You got it");
});
