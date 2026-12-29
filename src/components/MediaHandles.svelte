<script>
  // Outline, corner resize handles, rotate handle, and lock / delete buttons for the selected
  // map image, GIF or video (DM). Rendered above tokens and fog so they stay reachable.
  import { glide, shortTurn } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';
  import { boxCorners, rotatePoint } from '../lib/geometry.js';
  import { ui } from '../lib/ui.svelte.js';

  let { img, zoom, onhandledown, onlock, onflip, ondelete } = $props();
  // screen px → map units for handle sizes; bigger on touch screens so a finger can hit them
  let px = $derived((ui.coarse ? 1.6 : 1) / zoom);

  // follow the image as it glides, like the image itself
  const pos = glide(
    () => ({
      x: Number(img.x) || 0,
      y: Number(img.y) || 0,
      width: Number(img.width) || 0,
      height: Number(img.height) || 0,
      rotation: Number(img.rotation) || 0,
    }),
    () => isDraggingImage(img.id),
    shortTurn,
  );
  let r = $derived(pos.current);
  let rot = $derived(((r.rotation % 360) + 360) % 360);
  let cx = $derived(r.x + r.width / 2);
  let cy = $derived(r.y + r.height / 2);
  let corners = $derived(boxCorners(r.x, r.y, r.width, r.height, r.rotation));

  // each corner carries the opposite one (ax, ay), which stays put while resizing
  let handles = $derived.by(() => {
    const diag = ['nwse-resize', 'nesw-resize'];
    return corners.map((c, i) => ({
      x: c.x,
      y: c.y,
      ax: corners[(i + 2) % 4].x,
      ay: corners[(i + 2) % 4].y,
      cursor: rot % 90 === 0 ? diag[(i + rot / 90) % 2] : 'move',
    }));
  });

  // rotate handle: on a stalk out from the middle of the top edge, turning with the image
  let spin = $derived({
    base: rotatePoint(cx, r.y, cx, cy, r.rotation),
    knob: rotatePoint(cx, r.y - 28 * px, cx, cy, r.rotation),
  });

  // outside the image's top-right (as drawn), so they can't land on a handle
  let del = $derived({
    x: Math.max(...corners.map((c) => c.x)) + 14 * px,
    y: Math.min(...corners.map((c) => c.y)) - 14 * px,
  });
  let lock = $derived({ x: del.x, y: del.y + 24 * px });
  // mirror buttons under the lock: left-right, then upside down
  let flips = $derived([
    { axis: 'x', x: del.x, y: del.y + 48 * px, icon: '⇋', title: 'Flip left-right', on: !!img.flip_x },
    { axis: 'y', x: del.x, y: del.y + 72 * px, icon: '⇅', title: 'Flip upside down', on: !!img.flip_y },
  ]);

  function press(e, fn) {
    e.stopPropagation();
    fn();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<g class="vtt-image-handles">
  <rect x={r.x} y={r.y} width={r.width} height={r.height} transform={r.rotation ? `rotate(${r.rotation} ${cx} ${cy})` : null}
    fill="none" stroke="#0d6efd" stroke-width={2 / zoom} stroke-dasharray="{6 / zoom} {4 / zoom}" pointer-events="none" />
  <line x1={spin.base.x} y1={spin.base.y} x2={spin.knob.x} y2={spin.knob.y} stroke="#0d6efd" stroke-width={1.5 / zoom} pointer-events="none" />
  <circle
    class="vtt-drawing-handle vtt-image-rotate"
    cx={spin.knob.x}
    cy={spin.knob.y}
    r={7 * px}
    fill="#0d6efd"
    stroke="white"
    stroke-width={1.5 / zoom}
    style:cursor="grab"
    onpointerdown={(e) => onhandledown(e, { rotate: true })}
  >
    <title>Rotate</title>
  </circle>
  {#each handles as h}
    <circle
      class="vtt-drawing-handle"
      cx={h.x}
      cy={h.y}
      r={7 * px}
      fill="white"
      stroke="black"
      stroke-width={1.5 / zoom}
      style:cursor={h.cursor}
      onpointerdown={(e) => onhandledown(e, h)}
    />
  {/each}
  <g transform="translate({del.x} {del.y})" onpointerdown={(e) => press(e, ondelete)} style="cursor:pointer">
    <title>Delete</title>
    <circle r={10 * px} fill="#dc3545" />
    <text text-anchor="middle" dominant-baseline="central" font-size={14 * px} fill="white">×</text>
  </g>
  <g transform="translate({lock.x} {lock.y})" onpointerdown={(e) => press(e, onlock)} style="cursor:pointer">
    <title>Lock in place</title>
    <circle r={10 * px} fill="white" stroke="black" stroke-width={1 / zoom} />
    <text text-anchor="middle" dominant-baseline="central" font-size={11 * px}>🔒</text>
  </g>
  {#each flips as f (f.axis)}
    <g class="vtt-image-flip" transform="translate({f.x} {f.y})" onpointerdown={(e) => press(e, () => onflip(f.axis))} style="cursor:pointer">
      <title>{f.title}{f.on ? ' (flipped)' : ''}</title>
      <circle r={10 * px} fill={f.on ? '#0d6efd' : 'white'} stroke="black" stroke-width={1 / zoom} />
      <text text-anchor="middle" dominant-baseline="central" font-size={13 * px} fill={f.on ? 'white' : 'black'}>{f.icon}</text>
    </g>
  {/each}
</g>
