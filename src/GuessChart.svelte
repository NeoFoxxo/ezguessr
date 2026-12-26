<script lang="ts">
  import { COLOURS } from "./colours.ts";

  interface Props {
    points: { seconds: number; count: number }[];
  }

  let { points }: Props = $props();
  const id = $props.id();

  const HEIGHT = 220;
  const TOP = 12;
  const BOTTOM = HEIGHT - 30; // Leaves room for the seconds
  const SIDE = 20; // Between the plot's edges and the first and last points

  let width = $state(0);
  let active = $state<number | null>(null); // The point nearest the pointer

  // Whole numbers that are easy to read: 1, 2, 5, 10, 20, 50 and so on, with up to five steps.
  let step = $derived.by(() => {
    const rough = Math.max(...points.map(({ count }) => count)) / 5;
    const power = 10 ** Math.max(0, Math.floor(Math.log10(rough)));
    return ([1, 2, 5].find((size) => size * power >= rough) ?? 10) * power;
  });
  let steps = $derived(Math.max(1, Math.ceil(Math.max(...points.map(({ count }) => count)) / step)));
  let ticks = $derived(Array.from({ length: steps + 1 }, (_, i) => i * step));
  let left = $derived(String(steps * step).length * 9 + 10);

  let gap = $derived((width - left - SIDE * 2) / Math.max(1, points.length - 1));
  const x = (i: number) => left + SIDE + i * gap;
  const y = (count: number) => BOTTOM - (count / (steps * step)) * (BOTTOM - TOP);

  let current = $derived(active === null ? undefined : points[active]);

  function point(event: PointerEvent & { currentTarget: Element }) {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    active = Math.min(points.length - 1, Math.max(0, Math.round((offset - left - SIDE) / gap)));
  }
</script>

<div class="chart" bind:clientWidth={width}>
  {#if width}
    <svg
      {width}
      height={HEIGHT}
      role="img"
      aria-label="Line graph of correct guesses made at each clip length: {points
        .map(({ seconds, count }) => `${seconds}s, ${count}`)
        .join('; ')}"
      onpointermove={point}
      onpointerdown={point}
      onpointerleave={() => (active = null)}
    >
      <!-- Measured in pixels, as a flat line has no height for the gradient to scale to -->
      <linearGradient id="{id}-line" gradientUnits="userSpaceOnUse" x1={x(0)} x2={x(points.length - 1)} y1="0" y2="0">
        {#each points as { seconds }, i (seconds)}
          <stop offset={i / Math.max(1, points.length - 1)} stop-color={COLOURS[seconds]} />
        {/each}
      </linearGradient>
      {#each ticks as tick (tick)}
        <line class="grid" x1={left} x2={width} y1={y(tick)} y2={y(tick)} />
        <text x={left - 8} y={y(tick)} dy="0.35em" text-anchor="end">{tick}</text>
      {/each}
      {#if active !== null}
        <line class="crosshair" x1={x(active)} x2={x(active)} y1={TOP} y2={BOTTOM} />
      {/if}
      <polyline stroke="url(#{id}-line)" points={points.map(({ count }, i) => `${x(i)},${y(count)}`).join(" ")} />
      {#each points as { seconds, count }, i (seconds)}
        <circle cx={x(i)} cy={y(count)} r={i === active ? 7 : 5} fill={COLOURS[seconds]} />
        <text x={x(i)} y={HEIGHT - 6} text-anchor="middle">{seconds}s</text>
      {/each}
    </svg>
    {#if current && active !== null}
      <div
        class="tooltip"
        style:left="{Math.min(width - 85, Math.max(85, x(active)))}px"
        style:top="{y(current.count) < 70 ? y(current.count) + 14 : y(current.count) - 48}px"
      >
        <strong>{current.count}</strong>
        {current.count === 1 ? "correct guess" : "correct guesses"} at {current.seconds}s
      </div>
    {/if}
  {/if}
</div>

<style>
  .chart {
    position: relative;
    height: 220px;
  }
  svg {
    display: block;
    touch-action: pan-y;
  }
  text {
    fill: var(--soft);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }
  .grid {
    stroke: var(--field);
  }
  .crosshair {
    stroke: var(--line);
  }
  polyline {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  circle {
    stroke: var(--page);
    stroke-width: 2;
  }
  .tooltip {
    position: absolute;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
    color: var(--soft);
    font-size: 0.875rem;
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(-50%);
  }
  .tooltip strong {
    color: var(--text);
  }
</style>
