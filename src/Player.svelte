<script lang="ts">
  import { onDestroy, untrack } from "svelte";

  interface Props {
    id: string | undefined; // Undefined while a song is being picked
    clips: readonly number[]; // Shortest first
    step: number;
    finished: boolean;
    skipGuess: () => void;
    skipSong: () => void;
  }

  type Phase = "loading" | "idle" | "priming" | "buffering" | "ready" | "resuming" | "playing"; // In order
  type Timer = ReturnType<typeof setTimeout>;

  let { id, clips, step, finished, skipGuess, skipSong }: Props = $props();

  // TIDAL's player only understands "play" and "pause", and only reports when it starts playing.
  // That report comes before the sound has downloaded, so each song is started and paused straight away
  // to load it silently. Pressing Play then resumes it at once, which keeps short clips accurate.
  const TIDAL = "https://embed.tidal.com";
  const SETTLE = 250; // It ignores requests until shortly after its page loads
  const RETRY = 7000; // Requests are a toggle, so repeating one too soon would cancel a slow start
  const BUFFER = 800; // Time to download the start of a new song
  const REBUFFER = 150; // The same, once the browser has it cached
  const START_LAG = 240; // Silence between the report and the sound
  const GIVE_UP = 20000;

  let frame = $state.raw<HTMLIFrameElement>();
  let loads = $state(0); // Goes up to replace the frame, which is the only way to rewind it
  let phase = $state<Phase>("loading");
  let wanted = $state(false); // Whether the player has pressed Play
  let failed = $state(false);
  let cached = false;
  let startedAt = 0;
  let phaseTimer: Timer | undefined;
  let giveUpTimer: Timer | undefined;

  let total = $derived(Math.max(...clips));
  let clip = $derived(clips[step] ?? total);

  function send(commandName: "play" | "pause") {
    frame?.contentWindow?.postMessage({ commandName }, TIDAL);
  }

  function enter(next: Phase, delay?: number, then?: () => void) {
    clearTimeout(phaseTimer);
    phase = next;
    if (then) phaseTimer = setTimeout(then, delay);
  }

  function loaded() {
    enter("loading", SETTLE, () => {
      enter("idle");
      // Browsers block sound until the page has been clicked, so after a refresh this waits for Play.
      if (wanted || (!finished && navigator.userActivation?.hasBeenActive)) prime();
    });
  }

  function prime() {
    send("play");
    enter("priming", RETRY, prime);
  }

  function resume() {
    send("play");
    enter("resuming");
  }

  function onmessage(event: MessageEvent<unknown>) {
    if (event.source !== frame?.contentWindow || event.origin !== TIDAL) return;
    if (!String(event.data).includes("activatePlayerId")) return;

    if (phase === "priming") {
      send("pause");
      enter("buffering", cached ? REBUFFER : BUFFER, () => {
        cached = true;
        if (wanted) resume();
        else enter("ready");
      });
    } else if (phase === "resuming") {
      clearTimeout(giveUpTimer);
      startedAt = performance.now();
      enter("playing", clip * 1000 + START_LAG, stop);
    }
  }

  function play() {
    failed = false;
    wanted = true;
    giveUpTimer = setTimeout(() => {
      wanted = false;
      failed = true;
      rewind();
    }, GIVE_UP);
    if (phase === "ready") resume();
    else if (phase === "idle") prime();
  }

  function stop() {
    clearTimeout(giveUpTimer);
    wanted = false;
    if (phase === "playing" || phase === "resuming") rewind();
  }

  function rewind() {
    send("pause");
    enter("loading");
    loads++;
  }

  // Skipping or guessing wrong mid-clip lets the song carry on to the end of the longer clip.
  $effect.pre(() => {
    const length = clip * 1000 + START_LAG;
    const over = finished;
    untrack(() => {
      if (over) stop();
      else if (phase === "playing") enter("playing", length - (performance.now() - startedAt), stop);
    });
  });
  onDestroy(() => {
    clearTimeout(phaseTimer);
    clearTimeout(giveUpTimer);
  });
</script>

<svelte:window {onmessage} />

<!-- Invisible rather than display: none while guessing, so browsers keep it running -->
<div class={["frame", { finished }]} inert={!finished}>
  {#if id}
    {#key loads}
      <iframe bind:this={frame} onload={loaded} src="{TIDAL}/tracks/{id}" title="TIDAL player" allow="autoplay; encrypted-media"></iframe>
    {/key}
  {/if}
</div>

{#if !finished}
  <div class="bar" style:--clip="{clip}s" aria-hidden="true">
    <div class="unlocked" style:width="{(clip / total) * 100}%">
      <div class={["played", { playing: phase === "playing" }]}></div>
    </div>
    {#each clips.slice(0, -1) as mark}
      <i style:left="{(mark / total) * 100}%"></i>
    {/each}
  </div>

  <div class="split">
    <button class="main" disabled={!id} onclick={wanted ? stop : play}>
      {!id || (wanted && phase !== "playing") ? "Loading" : wanted ? "Stop" : "Play"}
    </button>
    <button disabled={!id} onclick={skipGuess}>Skip</button>
  </div>

  {#if failed}
    <p role="alert">TIDAL didn't play this song. Press Play to try again, or skip to another one. If it keeps happening, an ad blocker may be stopping TIDAL.</p>
    <p><button onclick={skipSong}>Try a different song</button></p>
  {/if}
{/if}

<style>
  .frame {
    position: fixed;
    top: 0;
    left: 0;
    width: 320px;
    opacity: 0;
    pointer-events: none;
  }
  .frame.finished {
    position: static;
    width: auto;
    margin-bottom: 1rem;
    opacity: 1;
    pointer-events: auto;
  }
  iframe {
    display: block;
    width: 100%;
    height: 120px;
    border: 0;
  }
  .bar {
    position: relative;
    height: 1rem;
    margin-bottom: 1rem;
    overflow: hidden;
    border-radius: 4px;
    background: var(--field);
  }
  .unlocked {
    height: 100%;
    background: var(--line);
  }
  .played {
    height: 100%;
    background: var(--text);
    transform: scaleX(0);
    transform-origin: left;
  }
  .playing {
    animation: play var(--clip) linear forwards;
  }
  @keyframes play {
    to {
      transform: scaleX(1);
    }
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
