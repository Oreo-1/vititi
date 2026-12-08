<script>
  // Fog = black rect masked by a list of reveal/hide rectangles (applied in order).
  // The mask is blurred so the edges don't look blocky.
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { fogSmoothing } from '../lib/geometry.js';

  let { map, fog, dm } = $props();
  let id = $derived('fog-' + map.id);
  let W = $derived(map.width || 1000);
  let H = $derived(map.height || 1000);
  let smooth = $derived(fogSmoothing(map, fog));

  // ---- When fog is revealed or hidden (on any screen), the new fog fades in over the old.
  // The fade happens inside the mask, which blends linearly, so the fog never dips or
  // flashes on the way. Not on a map switch, a grid change, or the echo of our own change.
  const FOG_FADE_MS = 300;
  let fadeFrom = $state(null); // the rects before the latest change, while the new ones fade in
  let fadeKey = $state(0);
  let last = null;

  $effect.pre(() => {
    const now = { mapId: map.id, ops: JSON.stringify(fog.ops), rects: smooth.rects };
    untrack(() => {
      if (last && now.mapId === last.mapId && now.ops !== last.ops) {
        fadeFrom = last.rects;
        fadeKey++;
      } else if (now.mapId !== last?.mapId) fadeFrom = null;
      last = now;
    });
  });
</script>

{#snippet layer(rects)}
  <rect x={-smooth.pad} y={-smooth.pad} width={W + 2 * smooth.pad} height={H + 2 * smooth.pad} fill="white" />
  {#each rects as op}
    <rect x={op.x} y={op.y} width={op.w} height={op.h} fill={op.type === 'reveal' ? 'black' : 'white'} />
  {/each}
{/snippet}

<defs>
  <!-- A blurred edge is 50% fog right on the rectangle's border. Doubling the mask makes that
       100%, so along straight edges the fade stays inside revealed areas and hides what's still
       hidden. The only thing given up is a small rounding of the fog's outward-pointing corners. -->
  <filter id="{id}-smooth" filterUnits="userSpaceOnUse" x={-smooth.pad} y={-smooth.pad} width={W + 2 * smooth.pad} height={H + 2 * smooth.pad} color-interpolation-filters="sRGB">
    <feGaussianBlur stdDeviation={smooth.blur} />
    <feComponentTransfer>
      <feFuncR type="linear" slope="2" />
      <feFuncG type="linear" slope="2" />
      <feFuncB type="linear" slope="2" />
    </feComponentTransfer>
  </filter>
  <mask {id} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
    <g filter="url(#{id}-smooth)">
      {#if fadeFrom}
        <g>{@render layer(fadeFrom)}</g>
      {/if}
      <!-- a new copy on each change, which fades in (Svelte skips the fade on first render) -->
      {#key fadeKey}
        <g class="vtt-fog-fade" in:fade={{ duration: FOG_FADE_MS }} onintroend={() => (fadeFrom = null)}>{@render layer(smooth.rects)}</g>
      {/key}
    </g>
  </mask>
</defs>
<!-- DM sees the fog semi-transparent; players see it fully opaque -->
<rect class="vtt-fog" x="0" y="0" width={W} height={H} fill="black" fill-opacity={dm ? 0.5 : 1} mask="url(#{id})" pointer-events="none" />
