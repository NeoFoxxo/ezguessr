import { getJson } from "./api.ts";
import type { Preview } from "./types.ts";

const TIMEOUT = 20000;
const FADE = 0.005; // Seconds. Starting or cutting a sound mid-wave would click.
const SILENCE = 0.001; // Out of 1. Silent intros often hold noise too faint to hear, so they aren't exactly 0.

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

// Finds the first sample that can be heard, however quiet. It's the song's length if there isn't one.
function findSound(song: AudioBuffer): number {
  let first = song.length;
  for (let channel = 0; channel < song.numberOfChannels; channel++) {
    const found = song.getChannelData(channel).findIndex((sample) => Math.abs(sample) > SILENCE);
    if (found >= 0) first = Math.min(first, found);
  }
  return first;
}

function cutStart(song: AudioBuffer, first: number): AudioBuffer {
  if (!first || first === song.length) return song;
  const { numberOfChannels, sampleRate } = song;
  const cut = new AudioBuffer({ length: song.length - first, numberOfChannels, sampleRate });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    cut.copyToChannel(song.getChannelData(channel).subarray(first), channel);
  }
  return cut;
}

// Downloads the start of a song in full, so it can be played from any point at once. Silence before the first sound is
// cut off, so it doesn't use up the clips.
export async function loadSong(id: string, seconds: number, cancel: AbortSignal): Promise<AudioBuffer> {
  const { header, parts } = await getJson<Preview>(`/api/preview/${id}`);
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(TIMEOUT)]);
  const blobs: Blob[] = [];
  let urls = [header];
  let used = 0;
  let length = 0;
  let needed = seconds;
  while (true) {
    for (const part of parts.slice(used)) {
      if (length >= needed) break;
      urls.push(part.url);
      length += part.seconds;
      used++;
    }
    blobs.push(...(await Promise.all(urls.map((url) => getBlob(url, signal)))));
    // An offline context can decode before the page has been clicked.
    const song = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await new Blob(blobs).arrayBuffer());
    const first = findSound(song);
    // A long silence takes more of the preview to make up for it.
    needed = first / song.sampleRate + seconds;
    if (length >= needed || used === parts.length) return cutStart(song, first);
    urls = [];
  }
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
