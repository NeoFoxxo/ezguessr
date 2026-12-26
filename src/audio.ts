import { getJson } from "./api.ts";
import type { Preview } from "./types.ts";

const TIMEOUT = 20000;
const FADE = 0.005; // Seconds. Starting or cutting a sound mid-wave would click.

let context: AudioContext | undefined;

// Browsers only allow sound after a click, so call this from one. Every song shares one context, as they're limited.
export async function unlockAudio(): Promise<AudioContext> {
  if (!context) {
    context = new AudioContext();
    // Without this, iPhones on silent mute the game but not other players.
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (audioSession) audioSession.type = "playback";
  }
  if (context.state !== "running") await context.resume();
  return context;
}

async function getBlob(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status} from TIDAL's audio server`);
  return response.blob();
}

// Downloads the start of a song in full, so it can be played from any point at once.
export async function loadSong(id: string, seconds: number, cancel: AbortSignal): Promise<AudioBuffer> {
  const { header, parts } = await getJson<Preview>(`/api/preview/${id}`);
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(TIMEOUT)]);
  const urls = [header];
  let length = 0;
  for (const part of parts) {
    if (length >= seconds) break;
    urls.push(part.url);
    length += part.seconds;
  }
  const file = new Blob(await Promise.all(urls.map((url) => getBlob(url, signal))));
  // An offline context can decode before the page has been clicked.
  return new OfflineAudioContext(2, 1, 44100).decodeAudioData(await file.arrayBuffer());
}

// One stretch of a song, playing from one point to another. Seeking replaces it with a new one.
export class Playback {
  readonly #context: AudioContext;
  readonly #source: AudioBufferSourceNode;
  readonly #volume: GainNode;
  readonly #startedAt: number;
  readonly #from: number;

  constructor(context: AudioContext, song: AudioBuffer, from: number, to: number, ended: () => void) {
    this.#context = context;
    this.#from = from;
    this.#startedAt = context.currentTime;
    this.#volume = new GainNode(context, { gain: from ? 0 : 1 });
    if (from) this.#volume.gain.setTargetAtTime(1, this.#startedAt, FADE);
    this.#source = new AudioBufferSourceNode(context, { buffer: song });
    this.#source.connect(this.#volume).connect(context.destination);
    this.#source.onended = ended;
    this.#source.start(this.#startedAt, from);
    this.endAt(to);
  }

  get position(): number {
    return this.#from + this.#context.currentTime - this.#startedAt;
  }

  // Can be moved while playing.
  endAt(position: number) {
    this.#source.stop(this.#startedAt + Math.max(0, position - this.#from));
  }

  // Stops now, without calling ended.
  cancel() {
    const now = this.#context.currentTime;
    this.#source.onended = null;
    this.#volume.gain.cancelScheduledValues(now);
    this.#volume.gain.setTargetAtTime(0, now, FADE);
    this.#source.stop(now + FADE * 6);
  }
}
