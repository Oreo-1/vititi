<script>
  // A token. Each has a layer of its own, its picture (HTML: SVG can't show videos, or crop) under an
  // SVG with the rest, so that overlapping tokens cover each other whole.
  import { fileUrl } from '../lib/pb.js';
  import { cellSize } from '../lib/geometry.js';
  import { isDraggingToken } from '../lib/game.svelte.js';
  import { glide } from '../lib/glide.svelte.js';
  import { isVideo } from '../lib/media.js';
  import { cropOf, cropPosition, cropTransform, cropCircle } from '../lib/crop.js';
  import { imageSource } from '../lib/gif.svelte.js';
  import SilentVideo from './SilentVideo.svelte';

  // order: higher ones are drawn over lower ones
  let { t, map, zoom, order = 0, selected = false, movable = false, onpointerdown } = $props();

  // others' moves glide between updates; our own drags stay instant
  const pos = glide(() => ({ x: t.x, y: t.y }), () => isDraggingToken(t.id));

  let r = $derived(((Number(t.size) || 1) * cellSize(map)) / 2);
  let url = $derived(t.image ? fileUrl(t, t.image) : '');
  let fs = $derived(12 / zoom);

  let loop = $derived(!t.play_once);
  let video = $derived(isVideo(t.image));
  const image = imageSource(() => t.image, () => url, () => loop);
  // sized by scaling: browsers round an element's own position and size to whole map px
  const BOX = 100;
  let crop = $derived(cropOf(t));
  let mediaStyle = $derived(
    `width:${BOX}px;height:${BOX}px;object-position:${cropPosition(crop)};clip-path:${cropCircle(crop)};` +
    `transform:translate(${pos.current.x - r}px, ${pos.current.y - r}px) scale(${(2 * r) / BOX}) ${cropTransform(crop)}`
  );
</script>

<div class="vtt-token-layer" class:token-hidden={t.hidden} class:token-deceased={t.deceased} style:z-index={order}>
{#if video}
  <SilentVideo class="vtt-token-body vtt-token-media" src={url} style={mediaStyle} {loop} />
{:else if url}
  <img class="vtt-token-body vtt-token-media" src={image.current || null} alt="" draggable="false" style={mediaStyle} />
{/if}
<svg>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<g
  class="vtt-token"
  transform="translate({pos.current.x} {pos.current.y})"
  {onpointerdown}
  style:cursor={movable ? 'grab' : 'default'}
>
  {#if url}
    <circle {r} fill="none" pointer-events="all" />
  {:else}
    <g class="vtt-token-body">
      <circle {r} fill="#6c757d" />
      <text text-anchor="middle" dominant-baseline="central" font-size={r} fill="white">{(t.name || '?')[0]}</text>
    </g>
  {/if}
  <circle {r} fill="none" stroke={selected ? '#0d6efd' : 'rgba(0,0,0,0.6)'} stroke-width={(selected ? 3 : 1.5) / zoom} />
  {#if t.deceased}
    <!-- skull badge at the top-right of the token (45°), not greyed out -->
    <g class="vtt-token-skull" transform="translate({r * 0.71} {-r * 0.71})">
      <circle r={r * 0.32} fill="rgba(0,0,0,0.75)" stroke="white" stroke-width={1 / zoom} />
      <text text-anchor="middle" dominant-baseline="central" font-size={r * 0.38}>💀</text>
    </g>
  {/if}
  {#if t.name}
    <text y={r + fs * 1.2} text-anchor="middle" font-size={fs} fill="white" stroke="black" stroke-width={3 / zoom} paint-order="stroke">{t.name}</text>
  {/if}
</g>
</svg>
</div>
