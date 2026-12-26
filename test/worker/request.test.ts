import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createClient, request } from "../../worker/request.ts";
import { network } from "./network.ts";

const URL = "https://service.test/thing";
const TOKEN_URL = "https://service.test/token";
const KEYS = { id: "id", secret: "secret" };

// Replies with each response in turn, then keeps repeating the last. Returns the headers of each request it gets.
function reply(...responses: (() => Response)[]): Headers[] {
  const requests: Headers[] = [];
  network.use(
    http.get(URL, ({ request }) => {
      requests.push(request.headers);
      return responses[Math.min(requests.length, responses.length) - 1]!();
    }),
  );
  return requests;
}

const status = (code: number, headers?: Record<string, string>) => () => new HttpResponse(null, { status: code, headers });
const ok = () => HttpResponse.json({ fine: true });

describe("request", () => {
  it("retries once when the service is down", async () => {
    const requests = reply(status(500), ok);
    expect(await request("tidal", URL)).toEqual({ fine: true });
    expect(requests).toHaveLength(2);
  });

  it("gives up when the service stays down", async () => {
    const requests = reply(status(500));
    await expect(request("tidal", URL)).rejects.toMatchObject({ code: "tidal_down", status: 502 });
    expect(requests).toHaveLength(2);
  });

  it("waits and tries again when told to slow down", async () => {
    const requests = reply(status(429), ok);
    expect(await request("tidal", URL)).toEqual({ fine: true });
    expect(requests).toHaveLength(2);
  });

  it("doesn't wait longer than the player would", async () => {
    const requests = reply(status(429, { "Retry-After": "60" }));
    await expect(request("spotify", URL)).rejects.toMatchObject({ code: "spotify_busy", status: 503 });
    expect(requests).toHaveLength(1);
  });

  it("never retries a quick request", async () => {
    const requests = reply(status(500));
    await expect(request("tidal", URL, { quick: true })).rejects.toMatchObject({ code: "tidal_down" });
    expect(requests).toHaveLength(1);
  });

  it("only accepts a missing page when asked to", async () => {
    reply(status(404));
    expect(await request("tidal", URL, { missingOk: true })).toBeUndefined();
    await expect(request("tidal", URL)).rejects.toMatchObject({ code: "tidal_down" });
  });

  it("reports a reply that isn't JSON", async () => {
    reply(() => HttpResponse.text("<html>"));
    await expect(request("tidal", URL)).rejects.toMatchObject({ code: "tidal_changed" });
  });
});

describe("createClient", () => {
  function giveTokens(expiresIn: number) {
    let count = 0;
    network.use(http.post(TOKEN_URL, () => HttpResponse.json({ access_token: `token-${++count}`, expires_in: expiresIn })));
    return () => count;
  }

  it("reuses its token", async () => {
    const tokens = giveTokens(3600);
    const requests = reply(ok);
    const client = createClient("tidal", TOKEN_URL);
    await client(KEYS, URL);
    await client(KEYS, URL);
    expect(tokens()).toBe(1);
    expect(requests.map((headers) => headers.get("Authorization"))).toEqual(["Bearer token-1", "Bearer token-1"]);
  });

  it("gets a new token after one is refused", async () => {
    const tokens = giveTokens(3600);
    reply(status(401), ok);
    const client = createClient("tidal", TOKEN_URL);
    await expect(client(KEYS, URL)).rejects.toMatchObject({ code: "tidal_setup" });
    expect(await client(KEYS, URL)).toEqual({ fine: true });
    expect(tokens()).toBe(2);
  });

  it("reports missing keys", async () => {
    const client = createClient("spotify", TOKEN_URL);
    await expect(client({ id: "", secret: "" }, URL)).rejects.toMatchObject({ code: "spotify_setup" });
  });

  it("reports wrong keys", async () => {
    network.use(http.post(TOKEN_URL, status(400)));
    const client = createClient("spotify", TOKEN_URL);
    await expect(client(KEYS, URL)).rejects.toMatchObject({ code: "spotify_setup" });
  });
});
