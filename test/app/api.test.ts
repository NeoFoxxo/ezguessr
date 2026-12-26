import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findTrack, getJson, getTidalPlaylist } from "../../src/api.ts";

const fetchMock = vi.fn<(path: string) => Promise<Response>>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getJson", () => {
  it("returns the reply", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: "1" }));
    expect(await getJson("/api/track")).toEqual({ id: "1" });
  });

  it("explains an error from the Worker", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "not_on_tidal" }, { status: 404 }));
    await expect(getJson("/api/track")).rejects.toMatchObject({
      code: "not_on_tidal",
      message: "TIDAL doesn't have that song.",
    });
  });

  it.each([{ error: "from_the_future" }, { error: "toString" }, null])("has a message for a reply of %j", async (reply) => {
    fetchMock.mockResolvedValue(Response.json(reply, { status: 500 }));
    await expect(getJson("/api/track")).rejects.toMatchObject({ code: "unknown" });
  });

  it("tells why it couldn't connect", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(getJson("/")).rejects.toMatchObject({ code: "unreachable" });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(getJson("/")).rejects.toMatchObject({ code: "offline" });
    fetchMock.mockRejectedValue(Object.assign(new Error(), { name: "TimeoutError" }));
    await expect(getJson("/")).rejects.toMatchObject({ code: "timeout" });
  });
});

it("asks for a song by its details", async () => {
  fetchMock.mockImplementation(async () => Response.json({ id: "1" }));
  await findTrack({ title: "A & B", artists: ["One", "Two"], seconds: 180, isrc: "AUABC1234567" });
  await findTrack({ title: "Song", artists: ["One"], seconds: 180 });
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
    "/api/track?title=A+%26+B&seconds=180&artist=One&artist=Two&isrc=AUABC1234567",
    "/api/track?title=Song&seconds=180&artist=One",
  ]);
});

describe("getTidalPlaylist", () => {
  const part = (title: string, next?: string) =>
    Response.json({ name: "Mix", songs: [{ title, artists: ["Artist"], seconds: 180 }], skipped: 1, total: 4, next });

  it("joins every part and reports its progress", async () => {
    fetchMock.mockResolvedValueOnce(part("One", "a+b")).mockResolvedValueOnce(part("Two"));
    const onProgress = vi.fn();
    expect(await getTidalPlaylist("id", onProgress)).toMatchObject({
      service: "tidal",
      name: "Mix",
      songs: [{ title: "One" }, { title: "Two" }],
      skipped: 2,
      cut: undefined,
    });
    expect(onProgress.mock.calls).toEqual([
      [2, 4],
      [4, 4],
    ]);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("cursor=a%2Bb");
  });

  it("keeps the songs so far if a later part fails", async () => {
    fetchMock.mockResolvedValueOnce(part("One", "next")).mockRejectedValueOnce(new TypeError());
    expect(await getTidalPlaylist("id", () => {})).toMatchObject({
      songs: [{ title: "One" }],
      cut: { reason: "interrupted", loaded: 2, total: 4 },
    });
  });

  it("fails if the first part does", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "not_found" }, { status: 404 }));
    await expect(getTidalPlaylist("id", () => {})).rejects.toMatchObject({ code: "not_found" });
  });

  it.each([
    [0, "empty"],
    [3, "no_songs"],
  ])("fails without songs when %i were skipped", async (skipped, code) => {
    fetchMock.mockResolvedValue(Response.json({ name: "Mix", songs: [], skipped, total: skipped }));
    await expect(getTidalPlaylist("id", () => {})).rejects.toMatchObject({ code });
  });
});
