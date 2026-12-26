import { reset } from "cloudflare:test";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import { network } from "./network.ts";

let unexpected: string[] = [];

beforeAll(() => network.enable());

beforeEach(() => {
  unexpected = [];
  vi.spyOn(console, "error").mockImplementation(() => {}); // The Worker logs the failures these tests cause
  // Handlers added later come first, so this only gets what a test didn't plan for. Nothing reaches the internet.
  network.use(
    http.all("*", ({ request }) => {
      unexpected.push(`${request.method} ${request.url}`);
      return HttpResponse.error();
    }),
  );
  network.use(
    http.post("https://auth.tidal.com/v1/oauth2/token", () => HttpResponse.json({ access_token: "tidal", expires_in: 3600 })),
    http.post("https://accounts.spotify.com/api/token", () =>
      HttpResponse.json({ access_token: "spotify", expires_in: 3600 }),
    ),
  );
});

afterEach(async () => {
  network.resetHandlers();
  vi.restoreAllMocks();
  await reset(); // Empties the cache
  expect(unexpected).toEqual([]);
});

afterAll(() => network.disable());
