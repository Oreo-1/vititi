<script>
  // One of the images, GIFs or videos a map is made of. When the DM moves, resizes or turns it, it
  // glides on everyone else's screen; the DM's own drag stays instant. Drawn as HTML under the SVG,
  // as SVG can't show videos; Table.svelte puts an invisible box over it for the DM to grab.
  import { glide, shortTurn } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';
  import { opacityOf } from '../lib/geometry.js';
  import { fileUrl } from '../lib/pb.js';
  import { isVideo } from '../lib/media.js';
  import { imageSource } from '../lib/gif.svelte.js';
  import SilentVideo from './SilentVideo.svelte';

  let { img } = $props();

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
  let style = $derived(
    `left:${p.x}px;top:${p.y}px;width:${p.width}px;height:${p.height}px;opacity:${fade.current.opacity / 100};` +
    `transform:rotate(${p.rotation}deg) scale(${img.flip_x ? -1 : 1}, ${img.flip_y ? -1 : 1})`
  );

  let url = $derived(fileUrl(img, img.image));
  let loop = $derived(!img.play_once);

  const image = imageSource(() => img.image, () => url, () => loop);
</script>

{#if isVideo(img.image)}
  <SilentVideo class="vtt-map-image" src={url} {style} {loop} />
{:else}
  <img class="vtt-map-image" src={image.current || null} {style} alt="" draggable="false" />
{/if}
