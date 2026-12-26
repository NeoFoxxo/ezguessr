import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { call } from "./call.ts";
import { network } from "./network.ts";

const ID = "37i9dQZF1DXcBWIGoYBM5M";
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

describe("Spotify's embed page", () => {
  const entry = { entityType: "track", title: "Song", subtitle: "Tyler, The Creator,\u00a0Guest", duration: 200000 };

  it("reads the songs and counts what can't be played", async () => {
    mockEmbed([entry, { entityType: "episode", duration: 1 }], 150);
    const response = await call(`/playlist/${ID}`);
    expect(await response.json()).toEqual({
      service: "spotify",
      name: "Hits",
      songs: [{ title: "Song", artists: ["Tyler, The Creator", "Guest"], seconds: 200 }],
      skipped: 1,
      cut: { reason: "embed", loaded: 2, total: 150 },
    });
  });

  it("isn't cut when every song is on the page", async () => {
    mockEmbed([entry], 1);
    const playlist = await (await call(`/playlist/${ID}`)).json<{ cut?: unknown }>();
    expect(playlist.cut).toBeUndefined();
  });

  it("reports a playlist with nothing to play", async () => {
    mockEmbed([{ entityType: "episode", duration: 1 }], 1);
    const response = await call(`/playlist/${ID}`);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "no_songs" });
  });

  it("reports a playlist that doesn't exist", async () => {
    mockEmbed([]);
    network.use(http.get(`https://open.spotify.com/embed/playlist/${ID}`, () => new HttpResponse(null, { status: 404 })));
    const response = await call(`/playlist/${ID}`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("reports a page it can't read", async () => {
    mockEmbed([]);
    network.use(http.get(`https://open.spotify.com/embed/playlist/${ID}`, () => HttpResponse.html("<p>New design</p>")));
    const response = await call(`/playlist/${ID}`);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "spotify_changed" });
  });
});
