import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { call } from "./call.ts";
import { network } from "./network.ts";

const ID = "37i9dQZF1DXcBWIGoYBM5M";
const API = `https://api.spotify.com/v1/playlists/${ID}`;
const NO_KEYS = { SPOTIFY_CLIENT_ID: "", SPOTIFY_CLIENT_SECRET: "" };

const track = (name: string) => ({
  item: { type: "track", name, duration_ms: 180400, artists: [{ name: "Artist" }], external_ids: { isrc: "AUABC1234567" } },
});

function mockApi(total: number, getItems: (offset: number) => unknown[] | undefined) {
  network.use(
    http.get(API, () => HttpResponse.json({ name: "Mix" })),
    http.get(`${API}/items`, ({ request }) => {
      const items = getItems(Number(new URL(request.url).searchParams.get("offset")));
      return items ? HttpResponse.json({ total, items }) : new HttpResponse(null, { status: 500 });
    }),
  );
}

function mockEmbed(trackList: unknown[], total?: number) {
  const data = { props: { pageProps: { state: { data: { entity: { name: "Hits", trackList } } } } } };
  network.use(
    http.get(`https://open.spotify.com/embed/playlist/${ID}`, () =>
      HttpResponse.html(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`),
    ),
    http.get(`https://open.spotify.com/playlist/${ID}`, () =>
      HttpResponse.html(total === undefined ? "" : `<meta name="music:song_count" content="${total}">`),
    ),
  );
}

describe("Spotify's API", () => {
  it("reads the songs and counts what can't be played", async () => {
    mockApi(4, () => [track("One"), { item: { type: "episode" } }, { is_local: true, ...track("Local") }, null]);
    const response = await call(`/playlist/${ID}`);
    expect(await response.json()).toEqual({
      service: "spotify",
      name: "Mix",
      songs: [{ title: "One", artists: ["Artist"], seconds: 180, isrc: "AUABC1234567" }],
      skipped: 3,
    });
  });

  it("puts the pages of a long playlist in order", async () => {
    mockApi(250, (offset) => [track(`From ${offset}`)]);
    const playlist = await (await call(`/playlist/${ID}`)).json<{ songs: { title: string }[] }>();
    expect(playlist.songs.map(({ title }) => title)).toEqual(["From 0", "From 100", "From 200"]);
  });

  it("keeps the songs it has if a page fails, without caching them", async () => {
    mockApi(200, (offset) => (offset ? undefined : [track("One")]));
    const response = await call(`/playlist/${ID}`);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      songs: [{ title: "One" }],
      cut: { reason: "interrupted", loaded: 1, total: 200 },
    });
  });

  it("reports a playlist with nothing to play", async () => {
    mockApi(1, () => [{ item: { type: "episode" } }]);
    const response = await call(`/playlist/${ID}`);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "no_songs" });
  });
});

describe("Spotify's embed page", () => {
  const entry = { entityType: "track", title: "Song", subtitle: "Tyler, The Creator,\u00a0Guest", duration: 200000 };

  it("is used without keys", async () => {
    mockEmbed([entry, { entityType: "episode", duration: 1 }], 150);
    const response = await call(`/playlist/${ID}`, { env: NO_KEYS });
    expect(await response.json()).toEqual({
      service: "spotify",
      name: "Hits",
      songs: [{ title: "Song", artists: ["Tyler, The Creator", "Guest"], seconds: 200 }],
      skipped: 1,
      cut: { reason: "embed", loaded: 2, total: 150 },
    });
  });

  it("is used for playlists the API doesn't share", async () => {
    network.use(
      http.get(API, () => new HttpResponse(null, { status: 404 })),
      http.get(`${API}/items`, () => new HttpResponse(null, { status: 404 })),
    );
    mockEmbed([entry], 1);
    const playlist = await (await call(`/playlist/${ID}`)).json<{ name: string; cut?: unknown }>();
    expect(playlist.name).toBe("Hits");
    expect(playlist.cut).toBeUndefined();
  });

  it("reports a playlist that doesn't exist", async () => {
    mockEmbed([]);
    network.use(http.get(`https://open.spotify.com/embed/playlist/${ID}`, () => new HttpResponse(null, { status: 404 })));
    const response = await call(`/playlist/${ID}`, { env: NO_KEYS });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("reports a page it can't read", async () => {
    mockEmbed([]);
    network.use(http.get(`https://open.spotify.com/embed/playlist/${ID}`, () => HttpResponse.html("<p>New design</p>")));
    const response = await call(`/playlist/${ID}`, { env: NO_KEYS });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "spotify_changed" });
  });
});
