<script>
  // Outline, corner resize handles, and lock / delete buttons for the selected map image (DM).
  // Rendered above tokens and fog so they stay reachable.
  import { glide } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';

  let { img, zoom, onhandledown, onlock, ondelete } = $props();

  // follow the image as it glides, like the image itself
  const pos = glide(
    () => ({ x: Number(img.x) || 0, y: Number(img.y) || 0, width: Number(img.width) || 0, height: Number(img.height) || 0 }),
    () => isDraggingImage(img.id),
  );
  let r = $derived(pos.current);

  // each corner carries the opposite one (ax, ay), which stays put while resizing
  let handles = $derived.by(() => {
    const c = [
      { x: r.x, y: r.y, cursor: 'nwse-resize' },
      { x: r.x + r.width, y: r.y, cursor: 'nesw-resize' },
      { x: r.x + r.width, y: r.y + r.height, cursor: 'nwse-resize' },
      { x: r.x, y: r.y + r.height, cursor: 'nesw-resize' },
    ];
    return c.map((h, i) => ({ ...h, ax: c[(i + 2) % 4].x, ay: c[(i + 2) % 4].y }));
  });

  // outside the image's top-right corner, so they can't land on a resize handle
  let del = $derived({ x: r.x + r.width + 14 / zoom, y: r.y - 14 / zoom });
  let lock = $derived({ x: del.x, y: del.y + 24 / zoom });

  function press(e, fn) {
    e.stopPropagation();
    fn();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<g class="vtt-image-handles">
  <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="none" stroke="#0d6efd" stroke-width={2 / zoom} stroke-dasharray="{6 / zoom} {4 / zoom}" pointer-events="none" />
  {#each handles as h}
    <circle
      class="vtt-drawing-handle"
      cx={h.x}
      cy={h.y}
      r={7 / zoom}
      fill="white"
      stroke="black"
      stroke-width={1.5 / zoom}
      style:cursor={h.cursor}
      onpointerdown={(e) => onhandledown(e, h)}
    />
  {/each}
  <g transform="translate({del.x} {del.y})" onpointerdown={(e) => press(e, ondelete)} style="cursor:pointer">
    <title>Delete image</title>
    <circle r={10 / zoom} fill="#dc3545" />
    <text text-anchor="middle" dominant-baseline="central" font-size={14 / zoom} fill="white">×</text>
  </g>
  <g transform="translate({lock.x} {lock.y})" onpointerdown={(e) => press(e, onlock)} style="cursor:pointer">
    <title>Lock in place</title>
    <circle r={10 / zoom} fill="white" stroke="black" stroke-width={1 / zoom} />
    <text text-anchor="middle" dominant-baseline="central" font-size={11 / zoom}>🔒</text>
  </g>
</g>
