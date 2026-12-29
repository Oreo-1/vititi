<script>
  // A small, still preview of an image, GIF or video (map assets or a token).
  import { fileUrl } from '../lib/pb.js';
  import { isVideo } from '../lib/media.js';

  let { img, size } = $props();
  let transform = $derived(img.flip_x || img.flip_y ? `scale(${img.flip_x ? -1 : 1}, ${img.flip_y ? -1 : 1})` : null);
</script>

{#if isVideo(img.image)}
  <!-- PocketBase makes no thumbnails of videos: show a frame from the start (#t) -->
  <video class="d-block flex-shrink-0" src="{fileUrl(img, img.image)}#t=0.1" preload="metadata" muted playsinline width={size} height={size}
    style="object-fit:cover;pointer-events:none" style:transform></video>
{:else}
  <img class="flex-shrink-0" draggable="false" src={fileUrl(img, img.image, '100x100')} alt="" width={size} height={size} style="object-fit:cover" style:transform />
{/if}
