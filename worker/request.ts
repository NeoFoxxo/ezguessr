import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Service, WorkerErrorCode } from "../src/types.ts";

const TIMEOUT = 8000;
const QUICK_TIMEOUT = 2500;
// TIDAL asks for 4 seconds after about 10 quick requests, which long playlists always reach.
const LONGEST_WAIT: Record<Service, number> = { spotify: 2000, tidal: 5000 };

// An error the page can explain. The code picks the message shown, from src/api.ts.
export class AppError extends Error {
  readonly code: WorkerErrorCode;
  readonly status: ContentfulStatusCode;

  constructor(code: WorkerErrorCode, status: ContentfulStatusCode, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.status = status;
  }
}

interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: URLSearchParams;
  missingOk?: boolean;
  quick?: boolean; // Gives up early and never retries, for replies that are no use late
}

export interface JsonOptions extends RequestOptions {
  as?: "json";
}

interface TextOptions extends RequestOptions {
  as: "text";
}

interface Keys {
  id: string;
  secret: string;
}

interface TokenReply {
  access_token: string;
  expires_in: number;
}

const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

// Fetches from "spotify" or "tidal" and reads the body. Brief problems are retried, and
// anything that still fails becomes an AppError. With missingOk, a 404 returns undefined.
// T is the expected reply. Nothing checks it against the real one, so callers check the parts that matter.
export async function request<T>(service: Service, url: string, options?: JsonOptions & { missingOk?: false }): Promise<T>;
export async function request<T>(service: Service, url: string, options: JsonOptions): Promise<T | undefined>;
export async function request(service: Service, url: string, options: TextOptions): Promise<string | undefined>;
export async function request(
  service: Service,
  url: string,
  { as = "json", missingOk = false, quick = false, ...init }: JsonOptions | TextOptions = {},
): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined;
    let problem: unknown;
    let refusal = "";
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(quick ? QUICK_TIMEOUT : TIMEOUT) });
      if (response.ok) {
        const text = await response.text();
        if (as === "text") return text;
        try {
          return JSON.parse(text);
        } catch {
          throw new AppError(`${service}_changed`, 502, "the reply wasn't JSON");
        }
      }
      // The reply to a refused request often says why, so it's kept for the log.
      if (response.status === 401 || response.status === 403) refusal = (await response.text()).trim().slice(0, 500);
      else await response.body?.cancel();
    } catch (error) {
      if (error instanceof AppError) throw error;
      problem = error;
    }

    const status = response?.ok ? 0 : (response?.status ?? 0);
    if (status === 404 && missingOk) return;
    if (status === 401 || status === 403) {
      throw new AppError(`${service}_setup`, 502, `HTTP ${status}${refusal && ` ${refusal}`}`);
    }

    if (status === 429) {
      const asked = Number(response?.headers.get("Retry-After")) * 1000;
      if (quick || attempt === 4 || asked > LONGEST_WAIT[service]) throw new AppError(`${service}_busy`, 503);
      await wait(Math.max(asked || 0, 500 * attempt + Math.random() * 500));
    } else if ((status === 0 || status >= 500) && attempt === 1 && !quick) {
      await wait(300);
    } else {
      throw new AppError(`${service}_down`, 502, problem ? String(problem) : `HTTP ${status}`);
    }
  }
}

// Returns a function that makes requests with an app access token, which is kept
// for as long as this Worker instance lives.
export function createClient(service: Service, tokenUrl: string) {
  let token = "";
  let expires = 0;

  async function getToken({ id, secret }: Keys): Promise<string> {
    if (Date.now() < expires) return token;
    if (!id || !secret) throw new AppError(`${service}_setup`, 502, "the client ID or secret is missing");
    try {
      const data = await request<TokenReply>(service, tokenUrl, {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}` },
        body: new URLSearchParams({ grant_type: "client_credentials" }),
      });
      token = data.access_token;
      expires = Date.now() + (data.expires_in - 60) * 1000;
      return token;
    } catch (error) {
      // Wrong keys get a 400 here
      if (error instanceof AppError && error.message.includes("HTTP 400"))
        throw new AppError(`${service}_setup`, 502, "login refused");
      throw error;
    }
  }

  async function call<T>(keys: Keys, url: string, options?: JsonOptions & { missingOk?: false }): Promise<T>;
  async function call<T>(keys: Keys, url: string, options: JsonOptions): Promise<T | undefined>;
  async function call<T>(keys: Keys, url: string, { headers, ...options }: JsonOptions = {}): Promise<T | undefined> {
    const accessToken = await getToken(keys);
    try {
      return await request<T>(service, url, { ...options, headers: { ...headers, Authorization: `Bearer ${accessToken}` } });
    } catch (error) {
      if (error instanceof AppError && error.code === `${service}_setup`) expires = 0; // Get a new token next time
      throw error;
    }
  }

  return call;
}
