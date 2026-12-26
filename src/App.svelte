<script lang="ts">
  import { getSpotifyPlaylist, getTidalPlaylist } from "./api.ts";
  import { errorMessage } from "./errors.ts";
  import Game from "./Game.svelte";
  import { getLink, getPlaylistId, getService, isLink } from "./links.ts";
  import PlaylistBox from "./PlaylistBox.svelte";
  import Presets from "./Presets.svelte";
  import type { Playlist } from "./types.ts";
  import Warning from "./Warning.svelte";

  const SHOW_LOADED = 500; // How long the success message shows before the game starts

  let text = $state(""); // A playlist link, or a name to search for
  let box = $state.raw<PlaylistBox>();
  let error = $state("");
  let loading = $state(false);
  let status = $state(""); // How loading is going
  let playlist = $state.raw<Playlist | null>(null);
  let playlistId = $state("");
  let accepted = $state(false); // Whether to play despite missing songs

  let incomplete = $derived(!!playlist && isIncomplete(playlist));

  function isIncomplete({ cut, skipped, songs }: Playlist): boolean {
    return !!cut || skipped > 0 || songs.length === 1;
  }

  function explainBadLink(text: string): string {
    if (!text.trim()) return "Search for a TIDAL playlist or paste a link first.";
    if (/spotify\.link|spotify\.app\.link/.test(text))
      return "Short Spotify links don't work here. Open it, then copy the full link from Spotify.";
    const kind = text.match(/spotify.*\b(album|track|artist|episode|show|user)[/:]/)?.[1];
    if (kind) return "That Spotify link isn't for a playlist. Open a playlist and copy its link.";
    if (/tidal\.com.*\b(album|track|artist|video|mix)\//.test(text))
      return "That TIDAL link isn't for a playlist. Open a playlist and copy its link.";
    return "That isn't a Spotify or TIDAL playlist link.";
  }

  async function load(id: string) {
    loading = true;
    error = "";
    const isTidal = getService(id) === "tidal";
    status = `Loading the playlist from ${isTidal ? "TIDAL" : "Spotify"}...`;
    try {
      const reply = isTidal
        ? await getTidalPlaylist(id, (loaded, total) => {
            status = `Loading the playlist from TIDAL... ${loaded} of ${total} songs.`;
          })
        : await getSpotifyPlaylist(id);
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
    const id = getPlaylistId(text);
    if (id) load(id);
    else if (!text.trim() || isLink(text)) error = explainBadLink(text);
    else {
      error = "";
      box?.search();
    }
  }

  // Progress and errors show under the form, which can be off screen when a card is picked.
  function pick(id: string) {
    text = getLink(id);
    scrollTo({ top: 0 });
    load(id);
  }

  function leave() {
    playlist = null;
    accepted = false;
    text = "";
    history.replaceState(null, "", "/");
  }

  // The playlist is kept in the address, so refreshing or sharing the page works.
  const saved = new URLSearchParams(location.search).get("playlist");
  if (saved) {
    const id = getPlaylistId(saved);
    text = id ? getLink(id) : saved;
    if (id) load(id);
    else error = explainBadLink(saved);
  }
</script>

<svelte:boundary onerror={(problem) => console.error(problem)}>
  {#if playlist && incomplete && !accepted}
    <Warning {playlist} {loading} {status} {error} {leave} start={() => (accepted = true)} {retry} />
  {:else if playlist}
    <Game {playlist} {playlistId} {leave} />
  {:else}
    <h1>ezguesser</h1>
    <p>Pick a playlist below, search TIDAL or paste a Spotify or TIDAL link, hear the start of a random song from it, and guess what it is.</p>
    <form onsubmit={submit}>
      <label for="playlist">Playlist</label>
      <div>
        <PlaylistBox bind:this={box} bind:text {loading} {pick} />
        <button class="main" disabled={loading}>{loading ? "Loading" : "Start"}</button>
      </div>
      <p role="status">{status}</p>
      <p role="alert">{error}</p>
    </form>
    <Presets {loading} {pick} />
  {/if}

  {#snippet failed()}
    <h1>Something broke</h1>
    <p>Reloading the page should fix it.</p>
    <button class="main reload" onclick={() => location.reload()}>Reload</button>
  {/snippet}
</svelte:boundary>

<style>
  h1 {
    margin: 5vh 0 0.5rem;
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
