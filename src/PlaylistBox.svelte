<script lang="ts">
  import { isLink } from "./links.ts";
  import { isKnown, searchPlaylists } from "./search.ts";
  import type { PlaylistMatch } from "./types.ts";

  interface Props {
    text: string;
    loading: boolean;
    pick: (id: string) => void;
  }

  let { text = $bindable(), loading, pick }: Props = $props();

  const TYPING_PAUSE = 250; // How long to wait for more typing, as TIDAL limits how often it can be searched
  const SHORTEST = 2; // Letters needed before searching without being asked to

  let input = $state.raw<HTMLInputElement>();
  let results = $state.raw<PlaylistMatch[]>([]);
  let resultsFor = $state(""); // The search the results are for. The last ones stay up until the next are ready.
  let message = $state(""); // Shown when there are no results
  let active = $state(0);
  let open = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;

  let query = $derived(isLink(text) ? "" : text.trim().replace(/\s+/g, " ").toLowerCase());
  let shown = $derived(open && !loading);
  let options = $derived(shown ? results : []);

  function cancel() {
    clearTimeout(timer);
    request?.abort();
  }

  function oninput() {
    cancel();
    open = query.length >= SHORTEST;
    if (!open) {
      results = [];
      resultsFor = "";
    } else if (isKnown(query)) find();
    else {
      if (!results.length) message = "Searching...";
      timer = setTimeout(find, TYPING_PAUSE);
    }
  }

  async function find() {
    cancel();
    if (resultsFor === query) return;
    const wanted = query;
    const { signal } = (request = new AbortController());
    if (!results.length) message = "Searching...";
    try {
      const matches = await searchPlaylists(wanted, signal);
      if (signal.aborted) return;
      results = matches;
      resultsFor = wanted;
      message = "No TIDAL playlists found.";
    } catch {
      if (signal.aborted) return;
      results = [];
      resultsFor = "";
      message = "Search isn't working right now. Try again in a moment, or paste a playlist link.";
    }
    active = 0;
  }

  // Searches straight away, for when Start is pressed.
  export function search() {
    input?.focus();
    open = true;
    find();
  }

  function choose(option: PlaylistMatch) {
    cancel();
    open = false;
    pick(option.id);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape") open = false;
    const option = options[active];
    if (!option) return;
    if (event.key === "ArrowDown") active = (active + 1) % options.length;
    else if (event.key === "ArrowUp") active = (active + options.length - 1) % options.length;
    // Results for something typed earlier aren't picked. The form searches for the new text instead.
    else if (event.key === "Enter" && resultsFor === query) choose(option);
    else return;
    event.preventDefault();
  }

  $effect(() => cancel);
</script>

<div class="field">
  <input
    id="playlist"
    bind:this={input}
    bind:value={text}
    {oninput}
    {onkeydown}
    onfocus={() => (open = !!query && resultsFor === query)}
    onblur={() => (open = false)}
    placeholder="Search TIDAL or paste a link"
    autocomplete="off"
    spellcheck="false"
    role="combobox"
    aria-autocomplete="list"
    aria-expanded={options.length > 0}
    aria-controls="playlists"
    aria-activedescendant={options.length ? `playlist-${active}` : undefined}
  />
  <div class="results" hidden={!shown}>
    <ul id="playlists" role="listbox" aria-label="TIDAL playlists" hidden={!options.length}>
      {#each options as option, i (option.id)}
        <!-- Mouse down rather than click, because the list closes when the input loses focus -->
        <li
          id="playlist-{i}"
          role="option"
          aria-selected={i === active}
          onpointerenter={() => (active = i)}
          onmousedown={(event) => {
            event.preventDefault();
            if (event.button === 0) choose(option);
          }}
        >
          {#if option.cover}
            <img src={option.cover} alt="" width="40" height="40" decoding="async" />
          {:else}
            <span class="cover"></span>
          {/if}
          <div class="details">
            <div class="name">{option.name}</div>
            <div class="songs">{option.songs} {option.songs === 1 ? "song" : "songs"}</div>
          </div>
        </li>
      {/each}
    </ul>
    <p role="status">{shown && !options.length ? message : ""}</p>
  </div>
</div>

<style>
  .field {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .results {
    position: absolute;
    z-index: 1;
    top: 100%;
    right: 0;
    left: 0;
    margin-top: 0.3rem;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.45rem 0.6rem;
    cursor: pointer;
  }
  [aria-selected="true"] {
    background: var(--line);
  }
  img,
  .cover {
    flex: none;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 4px;
    object-fit: cover;
    background: var(--line);
  }
  .details {
    flex: 1;
    min-width: 0; /* Lets long names be cut short */
    line-height: 1.3;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .songs {
    font-size: 0.9rem;
    color: var(--soft);
  }
  p:not(:empty) {
    padding: 0.7rem 1rem;
    color: var(--soft);
  }
</style>
