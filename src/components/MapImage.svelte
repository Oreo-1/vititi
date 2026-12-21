<script>
  // One of the images a map is made of. When the DM moves, resizes or turns it, it glides on
  // everyone else's screen; the DM's own drag stays instant.
  import { glide, shortTurn } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';
  import { opacityOf } from '../lib/geometry.js';
  import { fileUrl } from '../lib/pb.js';

  // interactive: the DM can grab it (Select tool, unlocked). Otherwise clicks go through it.
  let { img, interactive = false, onpointerdown } = $props();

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
  let p = $derived(pos.current);

  // on its own, so fading an image doesn't change the timing of its moves
  const fade = glide(() => ({ opacity: opacityOf(img) }), () => isDraggingImage(img.id));

  // turned around its centre; mirrored (flip_x / flip_y) along its own sides, before turning
  let transform = $derived.by(() => {
    const cx = p.x + p.width / 2, cy = p.y + p.height / 2;
    const t = [];
    if (p.rotation) t.push(`rotate(${p.rotation} ${cx} ${cy})`);
    if (img.flip_x || img.flip_y) {
      t.push(`translate(${cx} ${cy}) scale(${img.flip_x ? -1 : 1} ${img.flip_y ? -1 : 1}) translate(${-cx} ${-cy})`);
    }
    return t.join(' ') || null;
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<image
  class="vtt-map-image"
  href={fileUrl(img, img.image)}
  x={p.x}
  y={p.y}
  width={p.width}
  height={p.height}
  {transform}
  opacity={fade.current.opacity / 100}
  preserveAspectRatio="none"
  pointer-events={interactive ? 'all' : 'none'}
  style:cursor={interactive ? 'move' : null}
  {onpointerdown}
/>
