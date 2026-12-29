<script>
  // A small, still preview of an image, GIF or video (map assets or a token, cropped as on the map).
  import { fileUrl } from '../lib/pb.js';
  import { isVideo } from '../lib/media.js';
  import { cropOf, cropPosition, cropTransform } from '../lib/crop.js';

  let { img, size } = $props();
  let crop = $derived(cropOf(img));
  let flip = $derived(img.flip_x || img.flip_y ? `scale(${img.flip_x ? -1 : 1}, ${img.flip_y ? -1 : 1})` : null);
  let style = $derived(`object-fit:cover;object-position:${cropPosition(crop)};transform-origin:0 0;transform:${cropTransform(crop)}`);
</script>

<span class="d-block flex-shrink-0 overflow-hidden" style:width="{size}px" style:height="{size}px" style:transform={flip}>
  {#if isVideo(img.image)}
    <!-- PocketBase makes no thumbnails of videos: show a frame from the start (#t) -->
    <video class="d-block pe-none" src="{fileUrl(img, img.image)}#t=0.1" preload="metadata" muted playsinline width={size} height={size} {style}></video>
  {:else}
    <!-- 100x100 is already cut to the middle, so a cropped token needs the whole picture -->
    <img class="d-block" draggable="false" src={fileUrl(img, img.image, img.crop ? '400x400f' : '100x100')} alt="" width={size} height={size} {style} />
  {/if}
</span>
