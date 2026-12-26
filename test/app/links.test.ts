import { describe, expect, it } from "vitest";
import { getLink, getPlaylistId, getService, isLink } from "../../src/links.ts";

const SPOTIFY = "37i9dQZF1DXcBWIGoYBM5M";
const TIDAL = "0a1b2c3d-1111-2222-3333-444455556666";

describe("getPlaylistId", () => {
  it.each([
    [SPOTIFY, SPOTIFY],
    [`https://open.spotify.com/playlist/${SPOTIFY}?si=abc`, SPOTIFY],
    [`spotify:playlist:${SPOTIFY}`, SPOTIFY],
    [` https://tidal.com/browse/playlist/${TIDAL} `, TIDAL],
    [TIDAL.toUpperCase(), TIDAL],
  ])("reads %j", (text, id) => {
    expect(getPlaylistId(text)).toBe(id);
  });

  it.each(["", "road trip", `https://open.spotify.com/album/${SPOTIFY}`, `${SPOTIFY}x`, `${TIDAL}-1`])(
    "finds nothing in %j",
    (text) => {
      expect(getPlaylistId(text)).toBeUndefined();
    },
  );
});

it("makes a link that leads back to the same playlist", () => {
  expect(getService(SPOTIFY)).toBe("spotify");
  expect(getService(TIDAL)).toBe("tidal");
  for (const id of [SPOTIFY, TIDAL]) expect(getPlaylistId(getLink(id))).toBe(id);
});

it("tells links that don't work from names", () => {
  expect(isLink("https://example.com")).toBe(true);
  expect(isLink("open.spotify.com/album/1")).toBe(true);
  expect(isLink("spotify hits")).toBe(false);
  expect(isLink("90s: the best")).toBe(false);
});
