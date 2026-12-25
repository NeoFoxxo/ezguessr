<script lang="ts">
  import { PRESETS } from "./presets.ts";
  import { readHighScore } from "./stats.svelte.ts";

  let { loading, pick }: { loading: boolean; pick: (id: string) => void } = $props();

  const readHighScores = () =>
    Object.fromEntries(PRESETS.flatMap(({ playlists }) => playlists.map(({ id }) => [id, readHighScore(id)])));
  let highScores = $state.raw(readHighScores());

  // Cards are links, so they can be opened in a new tab. A plain click loads the playlist without reloading the page.
  function click(event: MouseEvent, id: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!loading) pick(id);
  }
</script>

<!-- Only fires for changes made in other tabs, such as a playlist opened in a new one. -->
<svelte:window onstorage={() => (highScores = readHighScores())} />

{#each PRESETS as { category, playlists } (category)}
  <section aria-labelledby="category-{category}">
    <h2 id="category-{category}">{category}</h2>
    <ul>
      {#each playlists as { id, name, cover } (id)}
        <li>
          <a class="card" href="/?playlist={id}" aria-disabled={loading} onclick={(event) => click(event, id)}>
            <img src="https://resources.tidal.com/images/{cover}/320x320.jpg" alt="" width="320" height="320" loading="lazy" />
            <div>
              {name}
              {#if highScores[id]}
                <p>High score <strong>{highScores[id]}</strong></p>
              {/if}
            </div>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/each}

<style>
  section {
    margin-top: 2rem;
  }
  h2 {
    margin-bottom: 0.7rem;
    font-size: 1.25rem;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .card {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
  }
  .card:hover:not([aria-disabled="true"]) {
    background: var(--field);
  }
  .card[aria-disabled="true"] {
    opacity: 0.5;
    cursor: default;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    object-fit: cover;
    background: var(--field);
  }
  .card div {
    min-height: 3.6rem;
    padding: 0.55rem 0.7rem;
    font-size: 1.05rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  p {
    margin-top: 0.2rem;
    font-size: 0.9rem;
    font-weight: 600;
  }
  strong {
    color: var(--close);
  }
  @media (max-width: 30rem) {
    ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
