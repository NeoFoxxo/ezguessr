<script lang="ts">
  import { PRESETS } from "./presets.ts";

  let { loading, pick }: { loading: boolean; pick: (id: string) => void } = $props();

  // Cards are links, so they can be opened in a new tab. A plain click loads the playlist without reloading the page.
  function click(event: MouseEvent, id: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!loading) pick(id);
  }
</script>

{#each PRESETS as { category, playlists } (category)}
  <section aria-labelledby="category-{category}">
    <h2 id="category-{category}">{category}</h2>
    <ul>
      {#each playlists as { id, name, cover } (id)}
        <li>
          <a class="card" href="/?playlist={id}" aria-disabled={loading} onclick={(event) => click(event, id)}>
            <img src="https://resources.tidal.com/images/{cover}/320x320.jpg" alt="" width="320" height="320" loading="lazy" />
            <span>{name}</span>
          </a>
          <a class="tidal" href="https://tidal.com/playlist/{id}" target="_blank" rel="noopener" title="Open on TIDAL" aria-label="Open {name} on TIDAL">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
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
  li {
    position: relative;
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
  /* The space on the right is for the TIDAL link, which can't be inside the card's link. */
  span {
    min-height: 3.6rem;
    padding: 0.55rem 2.4rem 0.55rem 0.7rem;
    font-size: 0.95rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .tidal {
    position: absolute;
    right: 0.2rem;
    bottom: 0.2rem;
    display: grid;
    place-items: center;
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 6px;
    color: var(--soft);
  }
  .tidal:hover {
    color: var(--text);
  }
  @media (max-width: 30rem) {
    ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
