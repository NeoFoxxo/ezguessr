import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import worker from "../../worker/index.ts";

interface Options {
  country?: string; // Where Cloudflare says the player is
  env?: Partial<Env>;
}

// Sends a request to the Worker, and waits for it to finish saving to the cache.
export async function call(path: string, options: Options = {}): Promise<Response> {
  const cf = options.country ? { country: options.country } : undefined;
  const request = new Request(`https://example.com/api${path}`, { cf } as RequestInit);
  const context = createExecutionContext();
  const response = await worker.fetch(request, { ...env, ...options.env }, context);
  await waitOnExecutionContext(context);
  return response;
}
