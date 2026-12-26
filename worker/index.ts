import type { Context } from "hono";
import { cache } from "hono/cache";
import { Hono } from "hono/tiny";
import type { ErrorReply, PlaylistMatch, TrackMatch } from "../src/types.ts";
import { AppError } from "./request.ts";
import { getPlaylist } from "./spotify.ts";
import { findTrack, getPlaylistPart, getPreview, searchPlaylists } from "./tidal.ts";

const SEARCH_RESULTS = 6;

interface AppEnv {
  Bindings: Env;
}

const app = new Hono<AppEnv>().basePath("/api");

// The song picked depends on what TIDAL has in the player's country.
function getCountry(c: Context<AppEnv>): string {
  const country = c.req.raw.cf?.country;
  return typeof country === "string" && /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : c.env.TIDAL_COUNTRY;
}

app.get("/playlist/:id", cache({ cacheName: "playlists", cacheControl: "public, max-age=86400" }), async (c) => {
  const id = c.req.param("id");
  if (!id || !/^[A-Za-z0-9]{22}$/.test(id)) throw new AppError("bad_link", 400);

  const playlist = await getPlaylist(c.env, id);
  // These problems pass, so don't keep serving the shortened playlist.
  const reason = playlist.cut?.reason;
  if (reason === "api_failed" || reason === "interrupted") c.header("Cache-Control", "no-store");
  return c.json(playlist);
});

app.get(
  "/tidal-playlist/:id",
  cache({
    cacheName: "playlists",
    cacheControl: "public, max-age=86400",
    keyGenerator: (c) => `${getCountry(c)} ${c.req.url}`,
  }),
  async (c) => {
    const id = c.req.param("id");
    const cursor = c.req.query("cursor");
    if (!id || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new AppError("bad_link", 400);
    if (cursor && !/^[\w+/=-]{1,1000}$/.test(cursor)) throw new AppError("bad_link", 400);
    return c.json(await getPlaylistPart(c.env, getCountry(c), id, cursor));
  },
);

app.get(
  "/search",
  cache({
    cacheName: "playlist-searches",
    cacheControl: "public, max-age=3600",
    keyGenerator: (c) => `${getCountry(c)} ${c.req.url}`,
  }),
  async (c) => {
    const query = c.req.query("q")?.trim().slice(0, 100);
    if (!query) return c.json([] satisfies PlaylistMatch[]);
    return c.json(await searchPlaylists(c.env, getCountry(c), query, SEARCH_RESULTS));
  },
);

app.get(
  "/track",
  cache({
    cacheName: "tracks",
    cacheControl: "public, max-age=86400",
    cacheableStatusCodes: [200, 404],
    keyGenerator: (c) => `${getCountry(c)} ${c.req.url}`,
  }),
  async (c) => {
    const title = c.req.query("title")?.slice(0, 200);
    const artists = c.req.queries("artist")?.slice(0, 20);
    const seconds = Number(c.req.query("seconds")) || 0;
    const isrc = c.req.query("isrc")?.match(/^[A-Z0-9]{12}$/i)?.[0];
    if (!title || !artists?.[0]) throw new AppError("bad_song", 400);

    const track = await findTrack(c.env, getCountry(c), { title, artists, seconds, isrc });
    return track ? c.json(track satisfies TrackMatch) : c.json({ error: "not_on_tidal" } satisfies ErrorReply, 404);
  },
);

// Not cached, as the addresses in it expire.
app.get("/preview/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^\d{1,15}$/.test(id)) throw new AppError("bad_song", 400);
  c.header("Cache-Control", "no-store");
  return c.json(await getPreview(c.env, id));
});

app.notFound((c) => c.json({ error: "unknown" } satisfies ErrorReply, 404));
app.onError((error, c) => {
  if (error instanceof AppError) {
    if (error.status >= 500) console.error(error);
    return c.json({ error: error.code } satisfies ErrorReply, error.status);
  }
  console.error(error);
  return c.json({ error: "unknown" } satisfies ErrorReply, 500);
});

export default app;
