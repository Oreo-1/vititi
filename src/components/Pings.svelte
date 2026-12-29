<script>
  // Map pings: a pulse with the sender's name, or an arrow at the edge of the screen when the
  // spot is out of view. Drawn over the table in screen px, so the size doesn't follow the zoom.
  import { fade } from 'svelte/transition';
  import { game, pingKey, pingName } from '../lib/game.svelte.js';
  import { edgePoint } from '../lib/geometry.js';

  let { mapId, cam, width, height } = $props();
  const MARGIN = 24; // arrow's distance from the edge
  const FADE_MS = 400; // how long a ping takes to fade out
</script>

{#snippet label(text, x, y, anchor)}
  <text {x} {y} text-anchor={anchor} dominant-baseline="central" font-size="14" fill="white" stroke="black" stroke-width="3" paint-order="stroke">{text}</text>
{/snippet}

<svg class="vtt-pings position-absolute top-0 start-0" style="pointer-events:none;z-index:2">
  {#each game.pings.filter((p) => p.map === mapId) as p (pingKey(p))}
    {@const x = cam.x + p.x * cam.zoom}
    {@const y = cam.y + p.y * cam.zoom}
    {@const edge = edgePoint(x, y, width, height, MARGIN)}
    <g out:fade={{ duration: FADE_MS }}>
      {#if edge}
        {@const rad = (edge.angle * Math.PI) / 180}
        <g class="vtt-ping-arrow" transform="translate({edge.x} {edge.y})">
          <path d="M 16 0 L -10 -12 L -4 0 L -10 12 Z" transform="rotate({edge.angle})" fill={p.color} stroke="white" stroke-width="2" stroke-linejoin="round" />
          <!-- the name on the inner side, growing away from the nearest side edge -->
          {@render label(pingName(p), -26 * Math.cos(rad), -26 * Math.sin(rad), edge.x < width / 3 ? 'start' : edge.x > (width * 2) / 3 ? 'end' : 'middle')}
        </g>
      {:else}
        <g class="vtt-ping" transform="translate({x} {y})">
          <circle class="vtt-ping-ring" r="36" fill="none" stroke="white" stroke-width="7" />
          <circle class="vtt-ping-ring" r="36" fill="none" stroke={p.color} stroke-width="4" />
          <circle r="6" fill={p.color} stroke="white" stroke-width="2" />
          {@render label(pingName(p), 0, 50, 'middle')}
        </g>
      {/if}
    </g>
  {/each}
</svg>
