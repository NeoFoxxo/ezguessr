import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { call } from "./call.ts";
import { network } from "./network.ts";

const API = "https://openapi.tidal.com/v2";
const ID = "0a1b2c3d-1111-2222-3333-444455556666";

// Replies to one address with JSON, and returns the search parameters of each request.
function mock(path: string, reply: (params: URLSearchParams) => object | undefined): URLSearchParams[] {
  const requests: URLSearchParams[] = [];
  network.use(
    http.get(`${API}/${path}`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      const data = reply(params);
      return data ? HttpResponse.json(data) : new HttpResponse(null, { status: 404 });
    }),
  );
  return requests;
}

const artist = (id: string, name: string) => ({ type: "artists", id, attributes: { name } });
const track = (id: string, title: string, artistId: string, attributes = {}) => ({
  type: "tracks",
  id,
  attributes: { title, duration: "PT3M", availability: ["STREAM"], ...attributes },
  relationships: { artists: { data: [{ id: artistId }] } },
});

describe("/api/track", () => {
  const byIsrc = "/track?title=Song&artist=Artist&seconds=180&isrc=AUABC1234567";
  const byTitle = "/track?title=Song&artist=Artist&seconds=180";

  it("finds the exact recording, preferring one that isn't hi-res, with its first year", async () => {
    mock("tracks", () => ({
      data: [
        track("1", "Song", "a", { availability: [] }),
        track("2", "Song", "a", { mediaTags: ["HIRES_LOSSLESS"] }),
        track("3", "Song", "a"),
      ],
      included: [
        { type: "albums", id: "x", attributes: { releaseDate: "2011-01-01" } },
        { type: "albums", id: "y", attributes: { releaseDate: "1998-05-01" } },
      ],
    }));
    expect(await (await call(byIsrc)).json()).toEqual({ id: "3", year: 1998 });
  });

  it("searches by title when the recording isn't there, taking the closest in length", async () => {
    mock("tracks", () => ({ data: [] }));
    mock("searchResults", () => ({
      included: [
        artist("a", "ARTIST"),
        artist("b", "Someone Else"),
        track("1", "Song", "b"),
        track("2", "Other Song", "a"),
        track("3", "Song", "a", { availability: [] }),
        track("4", "Song (Extended)", "a", { duration: "PT6M10S" }),
        track("5", "Song - Remastered", "a", { duration: "PT3M2S" }),
      ],
    }));
    expect(await (await call(byIsrc)).json()).toEqual({ id: "5" });
  });

  it("reports a song TIDAL doesn't have", async () => {
    mock("searchResults", () => ({ included: [] }));
    const response = await call(byTitle);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_on_tidal" });
  });

  it("refuses a song without an artist", async () => {
    const response = await call("/track?title=Song");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "bad_song" });
  });

  it("looks in the player's country, and caches each country separately", async () => {
    const requests = mock("searchResults", () => ({ included: [artist("a", "Artist"), track("1", "Song", "a")] }));
    await call(byTitle, { country: "NZ" });
    await call(byTitle, { country: "NZ" });
    await call(byTitle, { country: "XX" }); // Unknown, so the default is used
    expect(requests.map((params) => params.get("countryCode"))).toEqual(["NZ", "AU"]);
  });
});

describe("/api/tidal-playlist", () => {
  const page = (number: number, next?: string) => ({
    data: [
      { type: "tracks", id: `${number}` },
      { type: "videos", id: "v" },
    ],
    included: [artist("a", "Artist"), track(`${number}`, `Song ${number}`, "a", { duration: "PT1H2M3S" })],
    links: { meta: { nextCursor: next } },
  });

  it("follows the pages and counts what can't be played", async () => {
    mock(`playlists/${ID}`, () => ({ data: { attributes: { name: "Mix", numberOfItems: 4 } } }));
    mock(`playlists/${ID}/relationships/items`, (params) => (params.get("page[cursor]") ? page(2) : page(1, "more")));
    expect(await (await call(`/tidal-playlist/${ID}`)).json()).toEqual({
      name: "Mix",
      songs: [
        { title: "Song 1", artists: ["Artist"], seconds: 3723 },
        { title: "Song 2", artists: ["Artist"], seconds: 3723 },
      ],
      skipped: 2,
      total: 4,
    });
  });

  it("stops after five pages, and says where to carry on from", async () => {
    mock(`playlists/${ID}`, () => ({ data: { attributes: { name: "Mix", numberOfItems: 100 } } }));
    const requests = mock(`playlists/${ID}/relationships/items`, (params) => {
      const number = Number(params.get("page[cursor]"));
      return page(number, String(number + 1));
    });
    expect(await (await call(`/tidal-playlist/${ID}?cursor=10`)).json()).toMatchObject({ next: "15" });
    expect(requests).toHaveLength(5);
  });

  it("sends what loaded if a later page fails, to carry on from that page", async () => {
    mock(`playlists/${ID}`, () => ({ data: { attributes: { name: "Mix", numberOfItems: 4 } } }));
    mock(`playlists/${ID}/relationships/items`, (params) => (params.get("page[cursor]") ? undefined : page(1, "more")));
    expect(await (await call(`/tidal-playlist/${ID}`)).json()).toMatchObject({ songs: [{ title: "Song 1" }], next: "more" });
  });

  it("reports a playlist that doesn't exist", async () => {
    mock(`playlists/${ID}`, () => undefined);
    const response = await call(`/tidal-playlist/${ID}`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });
});

describe("/api/preview", () => {
  const encode = (text: string) => `data:application/vnd.apple.mpegurl;base64,${btoa(text)}`;

  it("reads the audio addresses from the manifest", async () => {
    const audio = [
      '#EXT-X-MAP:URI="https://audio.test/header"',
      "#EXTINF:3.99,",
      "https://audio.test/1",
      "#EXTINF:2,",
      "https://audio.test/2",
    ].join("\n");
    mock("trackManifests/123", () => ({ data: { attributes: { uri: encode(`#EXTM3U\n${encode(audio)}`) } } }));
    const response = await call("/preview/123");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      header: "https://audio.test/header",
      parts: [
        { url: "https://audio.test/1", seconds: 3.99 },
        { url: "https://audio.test/2", seconds: 2 },
      ],
    });
  });

  it("reports a manifest without audio", async () => {
    mock("trackManifests/123", () => ({ data: { attributes: { uri: encode("nothing") } } }));
    expect(await (await call("/preview/123")).json()).toEqual({ error: "tidal_changed" });
  });

  it("treats a track apps can't play as missing", async () => {
    network.use(
      http.get(`${API}/trackManifests/123`, () => HttpResponse.text("CLIENT_NOT_ENTITLED", { status: 403 })),
    );
    const response = await call("/preview/123");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_on_tidal" });
  });
});

describe("/api/search", () => {
  const playlist = (id: string, songs: number) => ({
    type: "playlists",
    id,
    attributes: { name: `Playlist ${id}`, numberOfTrackItems: songs },
    relationships: { coverArt: { data: [{ id: `cover-${id}` }] } },
  });

  it("lists playlists by relevance with the smallest cover, leaving out empty ones", async () => {
    mock("searchResults", () => ({
      data: [{ relationships: { playlists: { data: [{ id: "b" }, { id: "empty" }, { id: "a" }] } } }],
      included: [
        playlist("a", 10),
        playlist("b", 20),
        playlist("empty", 0),
        {
          type: "artworks",
          id: "cover-b",
          attributes: {
            files: [
              { href: "https://images.test/big", meta: { width: 640 } },
              { href: "https://images.test/small", meta: { width: 160 } },
            ],
          },
        },
      ],
    }));
    expect(await (await call("/search?q=mix")).json()).toEqual([
      { id: "b", name: "Playlist b", songs: 20, cover: "https://images.test/small" },
      { id: "a", name: "Playlist a", songs: 10 },
    ]);
  });

  it("finds nothing for an empty search, without asking TIDAL", async () => {
    expect(await (await call("/search?q=%20")).json()).toEqual([]);
  });
});

it.each(["/playlist/short", "/tidal-playlist/short", `/tidal-playlist/${ID}?cursor=!`])("refuses %s", async (path) => {
  const response = await call(path);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "bad_link" });
});

it("replies to an unknown address with an error", async () => {
  const response = await call("/nothing");
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "unknown" });
});
