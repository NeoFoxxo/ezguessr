<script lang="ts">
  import GuessChart from "./GuessChart.svelte";
  import type { Stats } from "./stats.svelte.ts";

  interface Props {
    name: string; // The playlist's
    stats: Stats;
    clips: readonly number[];
    close: () => void;
  }

  let { name, stats, clips, close }: Props = $props();

  let dialog = $state.raw<HTMLDialogElement>();
  let points = $derived(clips.map((seconds) => ({ seconds, count: stats.correctGuesses[seconds] ?? 0 })));

  $effect(() => dialog?.showModal());
</script>

<dialog bind:this={dialog} onclose={close} aria-labelledby="stats-title">
  <header>
    <h2 id="stats-title">Your stats</h2>
    <button onclick={() => dialog?.close()}>Close</button>
  </header>
  <p>{name}</p>

  <dl>
    <div>
      <dt>Current streak</dt>
      <dd>{stats.streak}</dd>
    </div>
    <div>
      <dt>High score</dt>
      <dd>{stats.highScore}</dd>
    </div>
  </dl>

  <h3>Correct guesses by seconds heard</h3>
  {#if points.some(({ count }) => count)}
    <GuessChart {points} />
    <details>
      <summary>Show as a table</summary>
      <table>
        <thead>
          <tr><th scope="col">Seconds heard</th><th scope="col">Correct guesses</th></tr>
        </thead>
        <tbody>
          {#each points as { seconds, count } (seconds)}
            <tr><td>{seconds}</td><td>{count}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  {:else}
    <p>Guess a song correctly and it will show up here.</p>
  {/if}
</dialog>

<style>
  dialog {
    width: min(36rem, calc(100vw - 2rem));
    padding: 1.25rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--page);
    color: var(--text);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.6);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  h2 {
    font-size: 1.5rem;
  }
  h3 {
    margin: 0 0 0.6rem;
    font-size: 1.125rem;
  }
  dl {
    display: flex;
    gap: 3rem;
    margin: 1.25rem 0 1.5rem;
  }
  p {
    overflow-wrap: anywhere;
  }
  dt,
  p,
  summary {
    color: var(--soft);
  }
  dd {
    margin: 0;
    font-size: 2.25rem;
    font-weight: 600;
    line-height: 1.2;
  }
  details {
    margin-top: 0.8rem;
  }
  summary {
    cursor: pointer;
  }
  table {
    width: 100%;
    margin-top: 0.6rem;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.3rem 0;
    border-bottom: 1px solid var(--field);
    text-align: left;
  }
  th:last-child,
  td:last-child {
    text-align: right;
  }
</style>
