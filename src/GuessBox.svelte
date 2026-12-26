<script lang="ts">
  import { plain } from "./text.ts";
  import type { Song } from "./types.ts";

  interface Props {
    songs: Song[];
    disabled: boolean;
    guess: (song: Song) => void;
  }

  interface Option {
    label: string;
    song: Song;
    search: string;
  }

  let { songs, disabled, guess }: Props = $props();

  // Prepared once, so typing only does quick text checks.
  // svelte-ignore state_referenced_locally
  const options = [
    ...new Map(
      songs.map((song): [string, Option] => {
        const label = `${song.title} by ${song.artists.join(", ")}`;
        return [label, { label, song, search: ` ${plain(`${song.title} ${song.artists.join(" ")}`)}` }];
      }),
    ).values(),
  ];

  let text = $state("");
  let picked = $state.raw<Song | null>(null);
  let active = $state(0);
  let open = $state(false);

  // Every typed word has to start a word in the title or artist.
  let matches = $derived.by((): Option[] => {
    if (!open || !text.trim()) return [];
    const words = plain(text).split(" ");
    return options.filter(({ search }) => words.every((word) => search.includes(` ${word}`))).slice(0, 6);
  });

  function oninput() {
    picked = null;
    active = 0;
    open = true;
  }

  function choose(option: Option) {
    text = option.label;
    picked = option.song;
    open = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape") open = false;
    const option = matches[active];
    if (!option) return;
    if (event.key === "ArrowDown") active = (active + 1) % matches.length;
    else if (event.key === "ArrowUp") active = (active + matches.length - 1) % matches.length;
    else if (event.key === "Enter") choose(option);
    else return;
    event.preventDefault();
  }

  export function clear() {
    text = "";
    picked = null;
    open = false;
  }

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!picked) return;
    const song = picked;
    clear();
    guess(song);
  }
</script>

<form {onsubmit}>
  <label for="guess">Your guess</label>
  <div class="field">
    <input
      id="guess"
      bind:value={text}
      {oninput}
      {onkeydown}
      onblur={() => (open = false)}
      {disabled}
      placeholder="Search for a song or artist"
      autocomplete="off"
      spellcheck="false"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={matches.length > 0}
      aria-controls="matches"
      aria-activedescendant={matches.length ? `match-${active}` : undefined}
    />
    <ul id="matches" role="listbox" aria-label="Songs" hidden={!matches.length}>
      {#each matches as option, i (option.label)}
        <!-- Mouse down rather than click, because the list closes when the input loses focus -->
        <li
          id="match-{i}"
          role="option"
          aria-selected={i === active}
          onpointerenter={() => (active = i)}
          onmousedown={(event) => {
            event.preventDefault();
            choose(option);
          }}
        >
          {option.label}
        </li>
      {/each}
    </ul>
  </div>
  <div class="actions">
    <button class="main" disabled={!picked}>Guess</button>
  </div>
</form>

<style>
  form {
    margin-top: 1.5rem;
  }
  label {
    display: block;
    margin-bottom: 0.4rem;
  }
  .field {
    position: relative;
  }
  ul {
    position: absolute;
    z-index: 1;
    right: 0;
    bottom: 100%; /* Opens upwards, so it stays clear of the screen edge and phone keyboards */
    left: 0;
    margin: 0 0 0.3rem;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
    list-style: none;
    max-height: calc(100dvh - 9.5rem); /* Stops the best matches going off the top of a short window */
    overflow: hidden auto;
  }
  li {
    padding: 0.7rem 1rem;
    cursor: pointer;
  }
  [aria-selected="true"] {
    background: var(--line);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.8rem;
  }
</style>
