<script>
  // The Crop window: which part of its picture a token shows. The picture moves and
  // zooms under a circle that stays put: what's in the circle is what's shown on the map.
  import { updateToken } from '../lib/game.svelte.js';
  import { errorText } from '../lib/auth.svelte.js';
  import { fileUrl } from '../lib/pb.js';
  import { isVideo } from '../lib/media.js';
  import { cropOf, cropSquare, cropAround, cropPosition, cropTransform, MAX_CROP_ZOOM } from '../lib/crop.js';

  let { token, onclose } = $props();
  let dialog = $state();

  // svelte-ignore state_referenced_locally
  let crop = $state.raw(cropOf(token));
  let w = $state(0); // the picture's size in px, 0 until it has loaded
  let h = $state(0);
  let busy = $state(false);
  let error = $state('');

  let url = $derived(fileUrl(token, token.image));
  let square = $derived(cropSquare(crop, w, h));
  let cx = $derived(square.x + square.size / 2); // the part in the middle of the circle, in px of the picture
  let cy = $derived(square.y + square.size / 2);
  let mediaStyle = $derived(`object-fit:cover;object-position:${cropPosition(crop)};transform-origin:0 0;transform:${cropTransform(crop)}`);

  function loaded(width, height) {
    w = width || 100; // an SVG can have no size of its own
    h = height || 100;
  }
  const failed = () => (error = "This browser can't show the picture.");

  function zoomTo(zoom) {
    if (w) crop = cropAround(cx, cy, Math.min(Math.max(zoom, 1), MAX_CROP_ZOOM), w, h);
  }

  // ---- dragging the picture ----
  let grab = null; // where the drag started: the pointer, and what was in the middle
  function down(e) {
    if (!w || !e.isPrimary || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab = { x: e.clientX, y: e.clientY, cx, cy };
  }
  function move(e) {
    if (!grab || !e.isPrimary) return;
    const k = square.size / e.currentTarget.clientWidth; // px of the picture per px on screen
    crop = cropAround(grab.cx - (e.clientX - grab.x) * k, grab.cy - (e.clientY - grab.y) * k, crop.zoom, w, h);
  }
  const up = (e) => { if (e.isPrimary) grab = null; };

  function wheel(e) {
    e.preventDefault();
    zoomTo(crop.zoom * Math.exp(-Math.sign(e.deltaY) * 0.1));
  }

  async function save(e) {
    e.preventDefault();
    if (busy || !w) return;
    busy = true;
    error = '';
    try {
      const round = (v) => Math.round(v * 10000) / 10000;
      const c = { x: round(crop.x), y: round(crop.y), zoom: round(crop.zoom) };
      const plain = c.x === 0.5 && c.y === 0.5 && c.zoom === 1;
      await updateToken(token.id, { crop: plain ? null : c });
      dialog?.close();
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<!-- Keys stay in here, away from the map's shortcuts. tabindex: a click on empty space in the window
     would otherwise move the focus out of it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<dialog class="border-0 p-0 bg-transparent" style="width:26rem;outline:none" aria-labelledby="crop-title" tabindex="-1"
  bind:this={dialog} {@attach (el) => { el.showModal(); el.querySelector('#crop-zoom').focus(); }} {onclose} onkeydown={(e) => e.stopPropagation()}>
  <form class="card" onsubmit={save}>
    <div class="card-header d-flex align-items-center">
      <h2 class="h6 mb-0 flex-grow-1" id="crop-title">Crop picture</h2>
      <button type="button" class="btn-close" aria-label="Close" onclick={() => dialog.close()}></button>
    </div>
    <div class="card-body">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div id="crop-area" class="position-relative overflow-hidden mx-auto mb-2 bg-secondary-subtle" style="width:min(100%, 50vh);aspect-ratio:1;touch-action:none;cursor:move"
        onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} {@attach (el) => { el.addEventListener('wheel', wheel, { passive: false }); }}>
        {#if isVideo(token.image)}
          <video class="d-block w-100 h-100" style={mediaStyle} src={url} autoplay loop muted playsinline disablepictureinpicture
            onloadedmetadata={(e) => loaded(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} onerror={failed}></video>
        {:else}
          <img class="d-block w-100 h-100" style={mediaStyle} src={url} alt="" draggable="false"
            onload={(e) => loaded(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onerror={failed} />
        {/if}
        <!-- the guide: everything outside the circle is darkened -->
        <svg id="crop-guide" class="position-absolute top-0 start-0 w-100 h-100 pe-none" viewBox="0 0 100 100">
          <path fill="rgba(0,0,0,0.6)" fill-rule="evenodd" d="M0 0H100V100H0ZM0 50a50 50 0 1 0 100 0a50 50 0 1 0 -100 0Z" />
          <circle cx="50" cy="50" r="49.7" fill="none" stroke="white" stroke-width="2" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
      <label class="form-label small mb-0" for="crop-zoom">Zoom</label>
      <input id="crop-zoom" type="range" class="form-range" min="1" max={MAX_CROP_ZOOM} step="0.01"
        value={crop.zoom} oninput={(e) => zoomTo(Number(e.currentTarget.value))} />
      <div class="form-text mt-0 mb-3">Drag the picture until the part to show is in the circle.</div>
      {#if error}<div class="alert alert-danger py-1 px-2 small" role="alert">{error}</div>{/if}
      <button class="btn btn-sm btn-primary" disabled={busy || !w}>Save</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" onclick={() => dialog.close()}>Cancel</button>
      <button type="button" class="btn btn-sm btn-outline-secondary float-end" disabled={!w} onclick={() => (crop = cropOf({}))}>Reset</button>
    </div>
  </form>
</dialog>
