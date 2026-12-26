<script lang="ts">
  import { ApiError, getJson } from "./api.ts";
  import { COLOURS } from "./colours.ts";
  import { errorMessage, PickError } from "./errors.ts";
  import GuessBox from "./GuessBox.svelte";
  import { recordPlayed, withoutPlayed } from "./played.ts";
  import Player from "./Player.svelte";
  import StatsDialog from "./StatsDialog.svelte";
  import { local, read, Stats, write } from "./stats.svelte.ts";
  import { plain, plainTitle } from "./text.ts";
  import type { Playlist, Song, TrackMatch } from "./types.ts";

  interface Props {
    playlist: Playlist;
    playlistId: string;
    leave: () => void;
  }

  interface PickedSong extends Song, TrackMatch {
    source: Song; // The playlist's own copy
  }

  interface Guess {
    text: string;
    kind: "right" | "close" | "wrong" | "skipped";
  }

  interface Problem {
    message: string;
    button: string; // Empty if the playlist can't be played
  }

  let { playlist, playlistId, leave }: Props = $props();

  const CLIPS = [1, 2, 4, 7, 11, 16]; // Seconds unlocked at each guess, same as Heardle
  const SHORT_CLIP = 0.1; // Optional extra guess before the others
  const SHORT_CLIP_KEY = "ezguesser:short-clip";
  const MOST_MISSES = 10; // Songs in a row TIDAL can be missing before asking whether to go on

  // The playlist never changes while this component exists.
  // svelte-ignore state_referenced_locally
  let songs = playlist.songs;
  // svelte-ignore state_referenced_locally
  const stats = new Stats(playlistId);
  let unplayed: Song[] = [];
  let upcoming: Promise<PickedSong> | undefined;

  let shortClip = $state(read(local, SHORT_CLIP_KEY) === true);
  let clips = $state.raw(getClips()); // Fixed once a round's first guess is made
  let song = $state.raw<PickedSong | null>(null);
  let guesses = $state.raw<Guess[]>([]);
  let outcome = $state<"" | "won" | "lost">(""); // Empty until the round is over
  let problem = $state.raw<Problem | null>(null);
  let showStats = $state(false);
  let guessBox = $state.raw<GuessBox>();
  let list = $state.raw<HTMLOListElement>();
  let listHeight = $state(0);

  let statsClips = $derived(shortClip || stats.guesses[SHORT_CLIP] ? [SHORT_CLIP, ...CLIPS] : CLIPS);

  function getClips(): number[] {
    return shortClip ? [SHORT_CLIP, ...CLIPS] : CLIPS;
  }

  function saveShortClip() {
    write(local, SHORT_CLIP_KEY, shortClip);
    if (!guesses.length) clips = getClips();
  }

  // Picks a random song TIDAL has. Every song comes up once before any repeats, and songs played in the last hour,
  // even in another playlist, only come up when there's nothing else left.
  async function pickSong(): Promise<PickedSong> {
    let misses = 0;
    while (songs.length) {
      if (misses++ === MOST_MISSES)
        throw new PickError("A lot of these songs aren't on TIDAL. There may still be some that are.", "Continue anyway");
      if (!unplayed.length) unplayed = songs.filter((other) => other !== song?.source || songs.length === 1);
      const choices = [unplayed, songs].map(withoutPlayed).find((list) => list.length) ?? unplayed;
      const source = choices[Math.floor(Math.random() * choices.length)];
      if (!source) break;
      unplayed = unplayed.filter((other) => other !== source);

      const params = new URLSearchParams({ title: source.title, seconds: String(source.seconds) });
      for (const artist of source.artists) params.append("artist", artist);
      if (source.isrc) params.set("isrc", source.isrc);
      try {
        return { source, ...source, ...(await getJson<TrackMatch>(`/api/track?${params}`)) };
      } catch (error) {
        const unplayable = error instanceof ApiError && (error.code === "not_on_tidal" || error.code === "bad_song");
        if (!unplayable) {
          unplayed.push(source);
          throw error;
        }
        songs = songs.filter((other) => other !== source);
      }
    }
    throw new PickError("TIDAL doesn't have any songs from this playlist.", "");
  }

  async function nextSong() {
    const pick = upcoming ?? pickSong();
    upcoming = undefined;
    problem = null;
    outcome = "";
    guesses = [];
    clips = getClips();
    song = null;
    try {
      song = await pick;
    } catch (error) {
      problem = { message: errorMessage(error), button: error instanceof PickError ? error.button : "Try again" };
      return;
    }
    recordPlayed(song.source); // Before the next pick, so that can't be the same song
    // Look up the following song now, so it's ready straight away. If that fails, it's looked up again later.
    const following = pickSong();
    upcoming = following;
    following.catch(() => {
      if (upcoming === following) upcoming = undefined;
    });
  }

  function skipGuess() {
    guessBox?.clear();
    guess(null);
  }

  // Null is a skip.
  function guess(picked: Song | null) {
    if (!song) return;
    const artists = song.artists.map(plain);
    const sameArtist = !!picked?.artists.some((artist) => artists.includes(plain(artist)));
    const right = !!picked && sameArtist && plainTitle(picked.title) === plainTitle(song.title);
    const seconds = clips[guesses.length];
    if (picked && seconds) stats.recordGuess(seconds); // Skips aren't guesses
    guesses = [
      ...guesses,
      {
        text: picked ? `${picked.title} by ${picked.artists.join(", ")}` : "Skipped",
        kind: right ? "right" : sameArtist ? "close" : picked ? "wrong" : "skipped",
      },
    ];
    if (right) outcome = "won";
    else if (guesses.length === clips.length) outcome = "lost";
    if (outcome) stats.recordRound(right);
  }

  // Keeps the current guess, or the last one made, in view when there isn't room for them all. Only the list scrolls, never the page.
  $effect(() => {
    const row = list?.children[outcome ? guesses.length - 1 : guesses.length];
    if (!list || !listHeight || !(row instanceof HTMLElement)) return;
    const bottom = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (bottom > list.scrollTop + listHeight) list.scrollTop = bottom - listHeight;
  });

  const NOTES: Record<Guess["kind"], string> = { right: "Correct", close: "Right artist", wrong: "Wrong", skipped: "" };

  nextSong();
</script>

<nav>
  <a href="/">ezguesser</a>
  <div>
    <span>Streak <strong>{stats.streak}</strong></span>
    <span>High score <strong>{stats.highScore}</strong></span>
    <button onclick={() => (showStats = true)}>View stats</button>
  </div>
</nav>

{#if showStats}
  <StatsDialog name={playlist.name} {stats} clips={statsClips} close={() => (showStats = false)} />
{/if}

<div class="game">
  <header>
    <h1>{playlist.name}</h1>
    <button onclick={leave}>Change playlist</button>
  </header>

  <label>
    <input type="checkbox" bind:checked={shortClip} onchange={saveShortClip} />
    Start at {SHORT_CLIP}s{shortClip === clips.includes(SHORT_CLIP) ? "" : " (changes next song)"}
  </label>

  <div class="guesses" style:--count={clips.length}>
    <ol aria-label="Your guesses" bind:this={list} bind:clientHeight={listHeight}>
      {#each clips.map((seconds, i) => ({ seconds, past: guesses[i] })) as { seconds, past }, i}
        <li class={[past?.kind, { current: !outcome && i === guesses.length }]}>
          <span class="time"><i style:background={COLOURS[seconds]}></i>{seconds}s</span>
          {#if past}
            <span class="guess">{past.text}</span>
            <strong>{NOTES[past.kind]}</strong>
          {/if}
        </li>
      {/each}
    </ol>
  </div>

  <div class="round">
    {#if problem}
      <p role="alert">{problem.message}</p>
      {#if problem.button}
        <button class="main" onclick={nextSong}>{problem.button}</button>
      {:else}
        <button class="main" onclick={leave}>Change playlist</button>
      {/if}
    {:else}
      {#if outcome && song}
        <div class="answer" role="status">
          <h2>{outcome === "won" ? "You got it" : "Out of guesses"}</h2>
          <p>{song.title} by {song.artists.join(", ")}{#if song.year}{" "}<span>· {song.year}</span>{/if}</p>
        </div>
      {/if}

      {#key song}
        <Player id={song?.id} {clips} step={guesses.length} finished={!!outcome} {skipGuess} skipSong={nextSong} />
      {/key}

      {#if outcome}
        <!-- svelte-ignore a11y_autofocus -->
        <button class="main" onclick={nextSong} autofocus>Next song</button>
      {:else}
        {#key song}
          <GuessBox bind:this={guessBox} songs={playlist.songs} disabled={!song} {guess} />
        {/key}
      {/if}
    {/if}
  </div>
</div>

<style>
  /* No taller than the window, so everything but the title bar fits once that's scrolled past. Only the guesses shrink. */
  .game {
    display: flex;
    flex-direction: column;
    max-height: 100dvh;
    margin-bottom: -3rem; /* Cancels the page's padding, so scrolling to the end puts the playlist's name at the top */
    padding: 0.5rem 0;
  }
  .game > * {
    flex: none;
  }
  /* The shadow carries the bar's colour to both edges of the window without making the page scroll sideways. */
  nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    column-gap: 1rem;
    margin: -1.5rem 0 1rem;
    background: var(--field);
    box-shadow: 0 0 0 100vmax var(--field);
    clip-path: inset(0 -100vmax);
  }
  nav a {
    display: inline-block;
    padding: 0.7rem 0;
    font-weight: 600;
    color: inherit;
    text-decoration: none;
  }
  nav div {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.4rem 0;
    font-size: 1rem;
    color: var(--soft);
  }
  nav strong {
    color: var(--text);
  }
  nav button {
    padding: 0.3rem 0.7rem;
    color: var(--text);
  }
  nav button:hover:not(:disabled) {
    background: var(--line);
  }
  nav a:hover {
    text-decoration: underline;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  header button {
    flex: none;
  }
  h1 {
    font-size: 1.5rem;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  h2 {
    font-size: 1.5rem;
  }
  label {
    display: flex;
    align-self: start;
    align-items: center;
    gap: 0.6rem;
    margin-top: 1rem;
    color: var(--soft);
    cursor: pointer;
  }
  input {
    flex: none;
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
    accent-color: var(--text);
    cursor: pointer;
  }
  /* Room for every guess if the window has it, and at least one if not. */
  .game > .guesses {
    --row: 3rem;
    --gap: 0.4rem;
    flex: 0 1 calc(var(--count) * (var(--row) + var(--gap)) - var(--gap));
    min-height: var(--row);
    margin: 1.5rem 0;
    container-type: size;
  }
  /* Rounded down to whole guesses, so none are cut off. */
  ol {
    position: relative;
    max-height: calc(round(down, 100cqh + var(--gap) + 1px, var(--row) + var(--gap)) - var(--gap));
    margin: 0;
    padding: 0;
    overflow-y: auto;
    scroll-snap-type: y mandatory;
    list-style: none;
  }
  /* Styled so that macOS shows it all the time, not just while scrolling. The clear border is a gap beside the guesses. */
  ol::-webkit-scrollbar {
    width: 1rem;
  }
  ol::-webkit-scrollbar-thumb {
    border-left: 0.5rem solid transparent;
    border-radius: 0 4px 4px 0;
    background: var(--line) padding-box;
  }
  li {
    display: flex;
    align-items: center;
    gap: 1rem;
    height: var(--row);
    padding: 0 0.9rem;
    margin-bottom: var(--gap);
    border: 1px solid var(--field);
    border-radius: 6px;
    scroll-snap-align: start;
  }
  li:last-child {
    margin-bottom: 0;
  }
  li.current {
    border-color: var(--soft);
  }
  .time {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.6rem;
    width: 3.5rem; /* Fits the longest, so the guesses line up */
    font-size: 1rem;
    font-variant-numeric: tabular-nums;
    color: var(--soft);
  }
  .time i {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 3px;
  }
  .guess {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li strong {
    flex: none;
    font-weight: 600;
  }
  .skipped,
  .wrong {
    background: var(--field);
    color: var(--soft);
  }
  .right {
    border-color: var(--right);
    color: var(--right);
  }
  .close {
    border-color: var(--close);
    color: var(--close);
  }
  .answer {
    margin-bottom: 1rem;
  }
  .answer span {
    color: var(--soft);
    white-space: nowrap; /* Keeps the dot with the year */
  }
  [role="alert"] {
    margin-bottom: 1rem;
  }
</style>
