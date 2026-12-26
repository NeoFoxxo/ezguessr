<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { loadSong, Playback, unlockAudio } from "./audio.ts";
  import { COLOURS } from "./colours.ts";

  interface Props {
    id: string | undefined; // Undefined while a song is being picked
    clips: readonly number[]; // Shortest first
    step: number;
    finished: boolean;
    skipGuess: () => void;
    skipSong: () => void;
  }

  let { id, clips, step, finished, skipGuess, skipSong }: Props = $props();

  let wanted = $state(false); // Whether the player has pressed Play
  let failed = $state(false);
  let playback = $state.raw<Playback>();
  let position = $state(0); // Seconds into the song
  let dragged = $state<number | null>(null); // Where the seek bar is being dragged to
  let song: Promise<AudioBuffer> | undefined;
  let frame = 0;
  const closed = new AbortController();

  let total = $derived(Math.max(...clips));
  let clip = $derived(clips[step] ?? total);
  let shown = $derived(Math.min(dragged ?? position, clip));

  // Each clip's colour covers the seconds it adds to the one before
  let blocks = $derived(
    clips.map((end, i) => `${COLOURS[end]} ${percent(clips[i - 1] ?? 0)}% ${percent(end)}%`).join(", "),
  );

  function percent(seconds: number): number {
    return (seconds / total) * 100;
  }

  function load(songId: string): Promise<AudioBuffer> {
    if (song) return song;
    const loading = loadSong(songId, total, closed.signal);
    song = loading;
    loading.catch(() => (song = undefined)); // Pressing Play tries again
    return loading;
  }

  async function play() {
    if (!id) return;
    failed = false;
    wanted = true;
    try {
      const [context, buffer] = await Promise.all([unlockAudio(), load(id)]);
      if (wanted) start(context, buffer);
    } catch (error) {
      if (closed.signal.aborted) return;
      console.error(error);
      failed = wanted;
      wanted = false;
    }
  }

  function start(context: AudioContext, buffer: AudioBuffer) {
    playback?.cancel();
    playback = new Playback(context, buffer, position, clip, () => {
      pause();
      position = 0;
    });
    cancelAnimationFrame(frame);
    follow();
  }

  function follow() {
    if (!playback) return;
    position = Math.min(playback.position, clip);
    frame = requestAnimationFrame(follow);
  }

  function pause() {
    wanted = false;
    if (!playback) return;
    cancelAnimationFrame(frame);
    position = Math.min(playback.position, clip);
    playback.cancel();
    playback = undefined;
  }

  // Moves to where the bar was let go. A playing song carries on from there, and a paused one stays paused.
  function seek() {
    if (dragged === null) return;
    const playing = !!playback;
    playback?.cancel();
    playback = undefined;
    position = Math.min(dragged, clip);
    dragged = null;
    if (playing) play();
  }

  // Each song gets its own Player, so the ID never changes. Loading now means Play starts at once.
  // svelte-ignore state_referenced_locally
  if (id) load(id);

  // Skipping or guessing wrong mid-clip lets the song carry on to the end of the longer clip.
  $effect.pre(() => {
    const end = clip;
    const over = finished;
    untrack(() => {
      if (over) pause();
      else playback?.endAt(end);
    });
  });
  onDestroy(() => {
    closed.abort();
    pause();
  });
</script>

<!-- Letting go outside the bar still counts -->
<svelte:window onpointerup={seek} />

{#if finished}
  <iframe src="https://embed.tidal.com/tracks/{id}" title="TIDAL player" allow="autoplay; encrypted-media"></iframe>
{:else}
  <div class="seek">
    <div class="bar" style:--blocks="linear-gradient(to right, {blocks})">
      <div class="unlocked" style:clip-path="inset(0 {100 - percent(clip)}% 0 0)"></div>
      <div class="played" style:clip-path="inset(0 {100 - percent(shown)}% 0 0)"></div>
      {#each clips.slice(0, -1) as mark}
        <i style:left="{percent(mark)}%"></i>
      {/each}
    </div>
    <!-- Invisible, and only as long as the unlocked part, so the rest can't be reached -->
    <input
      type="range"
      aria-label="Position in the song"
      aria-valuetext="{shown.toFixed(1)} of {clip} seconds"
      style:width="{percent(clip)}%"
      min="0"
      max={clip}
      step="any"
      value={shown}
      disabled={!id}
      oninput={(event) => (dragged = event.currentTarget.valueAsNumber)}
      onchange={seek}
    />
  </div>

  <div class="split">
    <button class="main" disabled={!id} onclick={wanted ? pause : play}>
      {!id || (wanted && !playback) ? "Loading" : wanted ? "Pause" : "Play"}
    </button>
    <button disabled={!id} onclick={skipGuess}>Skip</button>
  </div>

  {#if failed}
    <p role="alert">TIDAL didn't play this song. Press Play to try again, or skip to another one. If it keeps happening, an ad blocker may be stopping TIDAL.</p>
    <p><button onclick={skipSong}>Try a different song</button></p>
  {/if}
{/if}

<style>
  iframe {
    display: block;
    width: 100%;
    height: 120px;
    margin-bottom: 1rem;
    border: 0;
  }
  .seek {
    position: relative;
    margin-bottom: 1rem;
  }
  .bar {
    position: relative;
    height: 1rem;
    overflow: hidden;
    border-radius: 4px;
    background: var(--field);
  }
  .seek:has(:focus-visible) .bar {
    outline: 2px solid var(--text);
    outline-offset: 2px;
  }
  /* Taller than the bar, so it's easier to touch */
  input {
    position: absolute;
    top: -0.5rem;
    left: 0;
    height: 2rem;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    appearance: none;
    cursor: pointer;
    touch-action: none;
  }
  /* The narrowest handle, so the song goes exactly where the bar is pressed */
  input::-webkit-slider-thumb {
    width: 1px;
    height: 2rem;
    appearance: none;
  }
  input::-moz-range-thumb {
    width: 1px;
    height: 2rem;
    border: 0;
  }
  .bar div {
    position: absolute;
    inset: 0;
    background: var(--blocks);
  }
  /* Muted until it's played. Locked blocks stay grey. */
  .unlocked {
    opacity: 0.45;
  }
  i {
    position: absolute;
    top: 0;
    width: 2px;
    height: 100%;
    background: var(--page);
  }
  .split {
    display: flex;
  }
  .split button {
    flex: 1 1 0;
  }
  .split button:first-child {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }
  .split button:last-child {
    border-left: 0;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }
  .split button:focus-visible {
    z-index: 1; /* Keeps the outline above the other half */
  }
  p {
    margin-top: 1rem;
  }
</style>
