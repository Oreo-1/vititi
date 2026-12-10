<script>
  // One of the images a map is made of. When the DM moves or resizes it, it glides on
  // everyone else's screen; the DM's own drag stays instant.
  import { glide } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';
  import { fileUrl } from '../lib/pb.js';

  // interactive: the DM can grab it (Select tool, unlocked). Otherwise clicks go through it.
  let { img, interactive = false, onpointerdown } = $props();

  const pos = glide(
    () => ({ x: Number(img.x) || 0, y: Number(img.y) || 0, width: Number(img.width) || 0, height: Number(img.height) || 0 }),
    () => isDraggingImage(img.id),
  );
  let p = $derived(pos.current);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<image
  class="vtt-map-image"
  href={fileUrl(img, img.image)}
  x={p.x}
  y={p.y}
  width={p.width}
  height={p.height}
  preserveAspectRatio="none"
  pointer-events={interactive ? 'all' : 'none'}
  style:cursor={interactive ? 'move' : null}
  {onpointerdown}
/>
