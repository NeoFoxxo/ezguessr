// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadSong } from "../../src/audio.ts";

// Audio here has one sample a second, and each byte downloaded is a sample.
class FakeBuffer {
  readonly numberOfChannels = 1;
  readonly sampleRate = 1;
  readonly length: number;
  samples: Float32Array;

  constructor({ length }: { length: number }) {
    this.length = length;
    this.samples = new Float32Array(length);
  }
  getChannelData() {
    return this.samples;
  }
  copyToChannel(samples: Float32Array) {
    this.samples = samples;
  }
}

class FakeContext {
  async decodeAudioData(data: ArrayBuffer) {
    const bytes = new Uint8Array(data);
    const buffer = new FakeBuffer({ length: bytes.length });
    buffer.samples.set(bytes);
    return buffer;
  }
}

let downloads: string[];

// Each part is two seconds long.
function mockPreview(...parts: [number, number][]) {
  vi.stubGlobal("fetch", async (path: string) => {
    if (path === "/api/preview/1")
      return Response.json({ header: "header", parts: parts.map((_, i) => ({ url: String(i), seconds: 2 })) });
    downloads.push(path);
    return new Response(new Uint8Array(path === "header" ? [] : parts[Number(path)]!));
  });
}

const load = async (seconds: number) => [...(await loadSong("1", seconds, new AbortController().signal)).getChannelData(0)];

beforeEach(() => {
  downloads = [];
  vi.stubGlobal("AudioBuffer", FakeBuffer);
  vi.stubGlobal("OfflineAudioContext", FakeContext);
});
afterEach(() => vi.unstubAllGlobals());

it("only downloads the parts it needs", async () => {
  mockPreview([1, 2], [3, 4], [5, 6]);
  expect(await load(3)).toEqual([1, 2, 3, 4]);
  expect(downloads).toEqual(["header", "0", "1"]);
});

it("cuts off silence at the start, and downloads more to make up for it", async () => {
  mockPreview([0, 0], [0, 4], [5, 6], [7, 8]);
  expect(await load(2)).toEqual([4, 5, 6]);
  expect(downloads).toEqual(["header", "0", "1", "2"]);
});

it("keeps a song that's silent throughout", async () => {
  mockPreview([0, 0], [0, 0]);
  expect(await load(2)).toEqual([0, 0, 0, 0]);
});

it("fails if a part can't be downloaded", async () => {
  vi.stubGlobal("fetch", async (path: string) =>
    path === "/api/preview/1" ? Response.json({ header: "header", parts: [] }) : new Response(null, { status: 403 }),
  );
  await expect(load(2)).rejects.toThrow("HTTP 403");
});
