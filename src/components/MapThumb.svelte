<script>
  // A map seen from far away: all its images, GIFs and videos in place (as stills, without tokens).
  import { mapImagesOf } from '../lib/game.svelte.js';
  import { opacityOf, rotationOf } from '../lib/geometry.js';
  import { fileUrl } from '../lib/pb.js';
  import { isVideo } from '../lib/media.js';

  let { map, size } = $props(); // size: the longest side, px
  let images = $derived(mapImagesOf(map.id));
  let W = $derived(map.width || 1000);
  let H = $derived(map.height || 1000);
  let k = $derived(size / Math.max(W, H));

  const place = (img) =>
    `position:absolute;max-width:none;left:${img.x * k}px;top:${img.y * k}px;width:${img.width * k}px;height:${img.height * k}px;opacity:${opacityOf(img) / 100};` +
    `transform:rotate(${rotationOf(img)}deg) scale(${img.flip_x ? -1 : 1}, ${img.flip_y ? -1 : 1})`;
</script>

<div class="vtt-map-thumb flex-shrink-0 d-flex align-items-center justify-content-center" style="width:{size}px;height:{size}px;pointer-events:none">
  <div class="position-relative overflow-hidden" style="width:{W * k}px;height:{H * k}px;background:{images.length ? '#222' : '#777'}">
    {#each images as img (img.id)}
      {#if isVideo(img.image)}
        <!-- a frame from the start (#t): PocketBase makes no thumbnails of videos -->
        <video src="{fileUrl(img, img.image)}#t=0.1" preload="metadata" muted playsinline style="{place(img)};object-fit:fill"></video>
      {:else}
        <img src={fileUrl(img, img.image, '100x100f')} alt="" style={place(img)} />
      {/if}
    {/each}
  </div>
</div>
