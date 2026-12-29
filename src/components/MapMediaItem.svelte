<script>
  // One of the images, GIFs or videos a map is made of. When the DM moves, resizes or turns it, it
  // glides on everyone else's screen; the DM's own drag stays instant. Drawn as HTML under the SVG,
  // as SVG can't show videos; Table.svelte puts an invisible box over it for the DM to grab.
  import { glide, shortTurn } from '../lib/glide.svelte.js';
  import { isDraggingImage } from '../lib/game.svelte.js';
  import { opacityOf } from '../lib/geometry.js';
  import { fileUrl } from '../lib/pb.js';
  import { isVideo, isGif, gifWithLoop } from '../lib/media.js';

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

  // ---- GIFs: played from a copy that repeats, or doesn't ----
  let gif = $derived(isGif(img.image));
  let gifBytes = $derived(gif ? download(url) : null);
  let gifUrl = $state('');

  async function download(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  $effect(() => {
    if (!gifBytes) return;
    const repeat = loop, original = url;
    let copy = '', gone = false;
    gifBytes.then(
      (bytes) => { if (!gone) gifUrl = copy = URL.createObjectURL(gifWithLoop(bytes, repeat)); },
      () => { if (!gone) gifUrl = original; }, // let the browser try it as it is
    );
    return () => {
      gone = true;
      if (copy) URL.revokeObjectURL(copy);
    };
  });

  // ---- videos: always silent, or browsers won't start them by themselves ----
  let video = $state();

  // Starts it if it should be playing: browsers pause videos in the background and can refuse to
  // start one until the page is touched. One that has played its one time stays on its last frame.
  function play() {
    if (video?.paused && !video.ended) video.play().catch(() => {});
  }
  $effect(() => {
    loop; // switched back on after it ended: go again
    play();
  });
</script>

<svelte:document onvisibilitychange={play} onpointerdown={play} />

{#if isVideo(img.image)}
  <video class="vtt-map-image" src={url} {style} {loop} autoplay muted playsinline disablepictureinpicture bind:this={video}></video>
{:else}
  <img class="vtt-map-image" src={(gif ? gifUrl : url) || null} {style} alt="" draggable="false" />
{/if}
