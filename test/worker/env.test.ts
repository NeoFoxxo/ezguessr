import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

it("uses made-up keys, never the ones in .env", () => {
  expect(env).toMatchObject({
    TIDAL_CLIENT_ID: "tidal-id",
    TIDAL_CLIENT_SECRET: "tidal-secret",
    SPOTIFY_CLIENT_ID: "spotify-id",
    SPOTIFY_CLIENT_SECRET: "spotify-secret",
  });
});
