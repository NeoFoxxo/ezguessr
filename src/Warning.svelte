<script lang="ts">
  import type { Playlist } from "./types.ts";

  interface Props {
    playlist: Playlist;
    loading: boolean;
    status: string;
    error: string;
    start: () => void;
    retry: () => void;
    leave: () => void;
  }

  let { playlist, loading, status, error, start, retry, leave }: Props = $props();

  // These may fix themselves, so it's worth trying again.
  let temporary = $derived(playlist.cut?.reason === "api_failed" || playlist.cut?.reason === "interrupted");

  const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

  let problems = $derived.by(() => {
    const { cut, skipped, songs } = playlist;
    const list: string[] = [];
    const amount = cut?.total
      ? `${cut.loaded} of ${cut.total} songs`
      : `the first ${cut?.loaded} songs, and any after that won't come up`;
    if (cut?.reason === "embed")
      list.push(`Spotify only shared ${amount}.`);
    if (cut?.reason === "api_failed")
      list.push(`Spotify's playlist service had a problem, so it only shared ${amount}.`);
    if (cut?.reason === "interrupted")
      list.push(`${playlist.service === "tidal" ? "TIDAL" : "Spotify"} stopped responding partway through, so only ${cut.loaded} of ${cut.total} songs loaded.`);
    if (cut?.reason === "too_long")
      list.push(`This playlist is very long, so only the first ${cut.loaded} of ${cut.total} songs are included.`);
    if (skipped)
      list.push(
        `${skipped} ${plural(skipped, "entry", "entries")} can't be played and ${plural(skipped, "was", "were")} left out, such as podcasts, videos, local files or removed songs.`,
      );
    if (songs.length === 1) list.push("There's only one song to guess, so it will be the same every time.");
    return list;
  });
</script>

<h1>{playlist.name}</h1>
<p>You can still play this playlist, but it has a problem:</p>
<ul>
  {#each problems as problem}
    <li>{problem}</li>
  {/each}
</ul>
{#if error}
  <p class="error" role="alert">{error}</p>
{/if}
<div>
  <button class="main" onclick={start} disabled={loading}>Continue anyway</button>
  {#if temporary}
    <button onclick={retry} disabled={loading}>{loading ? "Loading" : "Try again"}</button>
  {/if}
  <button onclick={leave} disabled={loading}>Change playlist</button>
</div>
<p class="status" role="status">{status}</p>

<style>
  h1 {
    margin: 12vh 0 0.5rem;
    font-size: 2rem;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  ul {
    margin: 1.2rem 0 1.8rem;
    padding-left: 1.2rem;
  }
  li {
    margin-bottom: 0.6rem;
  }
  .error {
    margin-bottom: 1.2rem;
    color: var(--close);
  }
  .status {
    margin-top: 0.8rem;
  }
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
</style>
