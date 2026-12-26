import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        extends: "./vite.config.ts",
        plugins: [svelteTesting()],
        test: { name: "app", include: ["test/app/**/*.test.ts"], environment: "jsdom", setupFiles: ["test/app/setup.ts"] },
      },
      // Runs in Cloudflare's own runtime, which can't be combined with a pretend browser.
      {
        plugins: [
          cloudflareTest({
            // Set up here rather than from wrangler.jsonc, as using that would load the real keys from .env too.
            main: "./worker/index.ts",
            remoteBindings: false,
            miniflare: {
              compatibilityDate: "2026-12-01", // Keep the same as wrangler.jsonc
              bindings: {
                TIDAL_COUNTRY: "AU",
                TIDAL_CLIENT_ID: "tidal-id",
                TIDAL_CLIENT_SECRET: "tidal-secret",
                SPOTIFY_CLIENT_ID: "spotify-id",
                SPOTIFY_CLIENT_SECRET: "spotify-secret",
              },
            },
          }),
        ],
        test: { name: "worker", include: ["test/worker/**/*.test.ts"], setupFiles: ["test/worker/setup.ts"] },
      },
    ],
  },
});
