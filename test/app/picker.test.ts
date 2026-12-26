import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../src/api.ts";
import { SongPicker } from "../../src/picker.ts";
import type { Song, TrackMatch } from "../../src/types.ts";

const song = (title: string): Song => ({ title, artists: ["Artist"], seconds: 180 });
const [A, B, C] = [song("A"), song("B"), song("C")];
const first = () => 0;
const last = () => 0.999;

const findTrack = vi.fn<(song: Song) => Promise<TrackMatch>>();
const lookedUp = () => findTrack.mock.calls.map(([{ title }]) => title);

beforeEach(() => {
  localStorage.clear();
  findTrack.mockReset().mockImplementation(async ({ title }) => ({ id: `id-${title}`, year: 2000 }));
});

it("gives the song with its track, and the playlist's own copy", async () => {
  const picked = await new SongPicker([A, B], findTrack, last).pick();
  expect(picked).toEqual({ ...B, id: "id-B", year: 2000, source: B });
  expect(picked.source).toBe(B);
});

it("picks every song before repeating any, and never the same one twice in a row", async () => {
  const picker = new SongPicker([A, B, C], findTrack, last);
  let current: Song | undefined;
  for (let i = 0; i < 5; i++) current = (await picker.pick(current)).source;
  expect(lookedUp()).toEqual(["C", "B", "A", "C", "B"]);
});

it("doesn't start again with the song that's playing", async () => {
  const picker = new SongPicker([A, B], findTrack, first);
  await picker.pick();
  await picker.pick(A);
  await picker.pick(A); // Everything has come up, so the list starts again
  expect(lookedUp()).toEqual(["A", "B", "B"]);
});

it("repeats the only song there is", async () => {
  const picker = new SongPicker([A], findTrack);
  await picker.pick();
  expect((await picker.pick(A)).source).toBe(A);
});

it("never looks up a missing song again", async () => {
  findTrack.mockImplementation(async ({ title }) => {
    if (title === "A") throw new ApiError("not_on_tidal");
    if (title === "B") throw new ApiError("bad_song");
    return { id: title };
  });
  const picker = new SongPicker([A, B, C], findTrack, first);
  await picker.pick();
  await picker.pick(C);
  expect(lookedUp()).toEqual(["A", "B", "C", "C"]);
});

it("keeps a song whose lookup failed for another reason", async () => {
  findTrack.mockRejectedValueOnce(new ApiError("tidal_busy"));
  const picker = new SongPicker([A, B], findTrack, first);
  await expect(picker.pick()).rejects.toMatchObject({ code: "tidal_busy" });
  expect((await picker.pick()).source).toBe(B);
  expect((await picker.pick(B)).source).toBe(A);
});

it("stops after ten missing songs in a row, and can go on from there", async () => {
  findTrack.mockRejectedValue(new ApiError("not_on_tidal"));
  const picker = new SongPicker(Array.from({ length: 12 }, (_, i) => song(`${i}`)), findTrack);
  await expect(picker.pick()).rejects.toMatchObject({ button: "Continue anyway" });
  expect(findTrack).toHaveBeenCalledTimes(10);
  await expect(picker.pick()).rejects.toMatchObject({ button: "" }); // None left
  expect(findTrack).toHaveBeenCalledTimes(12);
});

it("only picks songs played lately when there's nothing else", async () => {
  const [recent, other] = [song("Recent"), song("Other")];
  localStorage.setItem("ezguesser:played", JSON.stringify({ "recent\nartist": Date.now() }));
  expect((await new SongPicker([recent, other], findTrack, first).pick()).source).toBe(other);
  expect((await new SongPicker([recent], findTrack, first).pick()).source).toBe(recent);
});
