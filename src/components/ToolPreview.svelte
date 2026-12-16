<script>
  // What a tool shows while you drag: the ruler, the area being drawn, the fog rectangle or the
  // selection box. `preview` is set by the tools in src/lib/tools/.
  import { rectFromPoints } from '../lib/geometry.js';
  import { ui } from '../lib/ui.svelte.js';
  import Drawing from './Drawing.svelte';
  import Ruler from './Ruler.svelte';

  let { preview, map, zoom } = $props();
  let r = $derived(rectFromPoints(preview.x1, preview.y1, preview.x2, preview.y2));
</script>

{#if preview.kind === 'measure'}
  <Ruler a={{ x: preview.x1, y: preview.y1 }} b={{ x: preview.x2, y: preview.y2 }} {map} {zoom} rule={ui.measureRule} />
{:else if preview.kind === 'aoe'}
  <Drawing d={preview} {map} {zoom} />
{:else if preview.kind === 'fog'}
  <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={preview.mode === 'hide' ? 'black' : 'white'} stroke-width={2 / zoom} stroke-dasharray="{6 / zoom} {4 / zoom}" pointer-events="none" />
{:else if preview.kind === 'marquee'}
  <rect class="vtt-marquee" x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(255,255,255,0.15)" stroke="white" stroke-width={1 / zoom} pointer-events="none" />
{/if}
