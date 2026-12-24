<script lang="ts">
  import { getJson } from "./api.ts";
  import { errorMessage } from "./errors.ts";
  import Game from "./Game.svelte";
  import type { Playlist } from "./types.ts";
  import Warning from "./Warning.svelte";

  // Raise this when the playlist reply changes shape, so nobody gets an old one from a cache.
  const REPLY_VERSION = 2;
  const SHOW_LOADED = 2000; // How long the success message shows before the game starts

  let link = $state("");
  let error = $state("");
  let loading = $state(false);
  let status = $state(""); // How loading is going
  let playlist = $state.raw<Playlist | null>(null);
  let playlistId: string | undefined;
  let accepted = $state(false); // Whether to play despite missing songs

  let incomplete = $derived(!!playlist && isIncomplete(playlist));

  function isIncomplete({ cut, skipped, songs }: Playlist): boolean {
    return !!cut || skipped > 0 || songs.length === 1;
  }

  // Accepts a playlist link, a spotify:playlist: address or just the ID.
  function getPlaylistId(text: string): string | undefined {
    return text.trim().match(/(?:^|playlist[/:])([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1];
  }

  function explainBadLink(text: string): string {
    if (!text.trim()) return "Paste a Spotify playlist link first.";
    if (/spotify\.link|spotify\.app\.link/.test(text))
      return "Short Spotify links don't work here. Open it, then copy the full link from Spotify.";
    const kind = text.match(/spotify.*\b(album|track|artist|episode|show|user)[/:]/)?.[1];
    if (kind) return "That Spotify link isn't for a playlist. Open a playlist and copy its link.";
    return "That isn't a Spotify playlist link.";
  }

  async function load(id: string) {
    loading = true;
    error = "";
    status = "Loading the playlist from Spotify...";
    try {
      const reply = await getJson<Playlist>(`/api/playlist/${id}?v=${REPLY_VERSION}`);
      playlistId = id;
      history.replaceState(null, "", `?playlist=${id}`);
      if (!isIncomplete(reply)) {
        status = `All ${reply.songs.length} songs in the playlist loaded successfully.`;
        await new Promise((resolve) => setTimeout(resolve, SHOW_LOADED));
      }
      playlist = reply;
    } catch (problem) {
      error = errorMessage(problem);
    }
    loading = false;
    status = "";
  }

  function retry() {
    if (playlistId) load(playlistId);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const id = getPlaylistId(link);
    if (id) load(id);
    else error = explainBadLink(link);
  }

  function leave() {
    playlist = null;
    accepted = false;
    link = "";
    history.replaceState(null, "", "/");
  }

  // The playlist is kept in the address, so refreshing or sharing the page works.
  const saved = new URLSearchParams(location.search).get("playlist");
  if (saved) {
    const id = getPlaylistId(saved);
    link = id ? `https://open.spotify.com/playlist/${id}` : saved;
    if (id) load(id);
    else error = explainBadLink(saved);
  }
</script>

<svelte:boundary onerror={(problem) => console.error(problem)}>
  {#if playlist && incomplete && !accepted}
    <Warning {playlist} {loading} {status} {error} {leave} start={() => (accepted = true)} {retry} />
  {:else if playlist}
    <Game {playlist} {leave} />
  {:else}
    <h1>ezguesser</h1>
    <p>Paste a Spotify playlist, hear the start of a random song from it, and guess what it is.</p>
    <form onsubmit={submit}>
      <label for="link">Playlist link</label>
      <div>
        <input id="link" bind:value={link} placeholder="https://open.spotify.com/playlist/..." autocomplete="off" spellcheck="false" />
        <button class="main" disabled={loading}>{loading ? "Loading" : "Start"}</button>
      </div>
      <p role="status">{status}</p>
      <p role="alert">{error}</p>
    </form>
  {/if}

  {#snippet failed()}
    <h1>Something broke</h1>
    <p>Reloading the page should fix it.</p>
    <button class="main reload" onclick={() => location.reload()}>Reload</button>
  {/snippet}
</svelte:boundary>

<style>
  h1 {
    margin: 12vh 0 0.5rem;
    font-size: 2.25rem;
    line-height: 1.2;
  }
  form {
    margin-top: 2rem;
  }
  label {
    display: block;
    margin-bottom: 0.4rem;
  }
  div {
    display: flex;
    gap: 0.6rem;
  }
  .reload {
    margin-top: 1.5rem;
  }
  [role="status"],
  [role="alert"] {
    margin-top: 0.8rem;
  }
  [role="alert"] {
    color: var(--close);
  }
</style>
