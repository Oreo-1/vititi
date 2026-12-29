<script>
  // The interactive viewport: camera, layers, keyboard, and dispatching presses to the pointer
  // tools in src/lib/tools/ (one module per tool).
  import { untrack, tick } from 'svelte';
  import { game, currentMap, fogOf, canMoveToken, canEditDrawing, deleteDrawing, createToken, mapImagesOf, canEditMapImages } from '../lib/game.svelte.js';
  import { isDM, errorText } from '../lib/auth.svelte.js';
  import { ui, clearSelection, isSelected, TOUCH_SLOP } from '../lib/ui.svelte.js';
  import * as G from '../lib/geometry.js';
  import * as tools from '../lib/tools/index.js';
  import Grid from './Grid.svelte';
  import Fog from './Fog.svelte';
  import Token from './Token.svelte';
  import Drawing from './Drawing.svelte';
  import DrawingHandles from './DrawingHandles.svelte';
  import MapMediaItem from './MapMediaItem.svelte';
  import MediaHandles from './MediaHandles.svelte';
  import ToolPreview from './ToolPreview.svelte';
  import Pings from './Pings.svelte';
  import InitiativeTracker from './InitiativeTracker.svelte';
  // swap these files to change the icons
  import fitMapIcon from '../assets/icons/fit-map.svg';
  import sidebarShowIcon from '../assets/icons/sidebar-show.svg';
  import sidebarHideIcon from '../assets/icons/sidebar-hide.svg';
  import fullscreenEnterIcon from '../assets/icons/fullscreen-enter.svg';
  import fullscreenExitIcon from '../assets/icons/fullscreen-exit.svg';

  let el;
  let cw = $state(0);
  let ch = $state(0);
  let cam = $state({ x: 0, y: 0, zoom: 1 });

  let map = $derived(currentMap());
  let dm = $derived(isDM());
  let fog = $derived(fogOf(map));
  let W = $derived(map?.width || 1000);
  let H = $derived(map?.height || 1000);
  // Hidden tokens are simply not rendered for players (equivalent to display:none).
  let visibleTokens = $derived(game.tokens.filter((t) => dm || !t.hidden));

  // Stacking: a token's place in this list is its z-index: tokens lie in the order they were last
  // selected on their own, the latest on top. (Not by reordering the elements: that can stop a video.) Selecting a single token brings it to the front, and
  // it stays there after it's deselected, until another one is selected. Selecting several
  // (box, Shift+click) changes nothing, and neither does Shift+clicking a group down to one token.
  // Tokens never selected keep their usual order underneath. Local to this browser.
  let raised = $state([]);
  let prevSel = []; // selection last time, to tell a fresh pick from what's left of a group
  $effect(() => {
    const sel = [...ui.selection.tokens];
    const fresh = sel.length === 1 && !prevSel.includes(sel[0]);
    prevSel = sel;
    if (fresh) untrack(() => { raised = [...raised.filter((id) => id !== sel[0]), sel[0]]; });
  });
  // resize/rotate handles only when that one drawing is all that's selected
  let selectedDrawing = $derived(
    ui.selection.drawings.length === 1 && !ui.selection.tokens.length
      ? game.drawings.find((d) => d.id === ui.selection.drawings[0])
      : null
  );

  // the images the map is made of, bottom to top; the DM moves and resizes unlocked ones
  let images = $derived(map ? mapImagesOf(map.id) : []);
  let editImages = $derived(canEditMapImages() && ui.tool === 'select');
  let selectedImage = $derived(
    ui.selection.images.length === 1 ? images.find((i) => i.id === ui.selection.images[0] && !i.locked) : null
  );

  let action = null; // the drag in progress: { move, end, cancel } from a tool, or a pan (non-reactive)
  let actionId = null; // the pointer driving it; other fingers don't move or end it
  let preview = $state(null); // what the tool shows while dragging (ToolPreview)
  let spaceDown = $state(false);
  let panning = $state(false);
  let hover = null; // where the mouse is over the table (client px), for the P key

  // what the tools see of the table (see ToolContext in src/lib/tools/shared.js)
  const ctx = {
    get map() { return map; },
    get dm() { return dm; },
    get fog() { return fog; },
    get visibleTokens() { return visibleTokens; },
    get images() { return images; },
    get selectedImage() { return selectedImage; },
    get spaceDown() { return spaceDown; },
    get preview() { return preview; },
    set preview(v) { preview = v; },
    toWorld,
  };

  // ---------- camera ----------
  let fittedFor = '';
  $effect(() => {
    if (map && cw && ch && fittedFor !== map.id) {
      fittedFor = map.id;
      clearSelection(); // ids from the previous map
      fit();
    }
  });

  function fit() {
    if (!map) return;
    const z = Math.min(cw / W, ch / H) * 0.95 || 1;
    cam = { zoom: z, x: (cw - W * z) / 2, y: (ch - H * z) / 2 };
  }

  // Going in or out of fullscreen resizes the table: re-centre the map on the new size. Read
  // the size straight away (forcing layout) rather than waiting for the clientWidth binding.
  async function toggleFullscreen() {
    ui.fullscreen = !ui.fullscreen;
    await tick();
    if (!el) return;
    cw = el.clientWidth;
    ch = el.clientHeight;
    fit();
  }

  function toWorld(e) {
    const r = el.getBoundingClientRect();
    return { x: (e.clientX - r.left - cam.x) / cam.zoom, y: (e.clientY - r.top - cam.y) / cam.zoom };
  }

  const clampZoom = (z) => Math.min(10, Math.max(0.05, z));

  function onWheel(e) {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const z = clampZoom(cam.zoom * Math.exp(-e.deltaY * 0.0015));
    const k = z / cam.zoom;
    cam = { zoom: z, x: sx - (sx - cam.x) * k, y: sy - (sy - cam.y) * k };
  }

  // wheel must be non-passive so we can preventDefault page scroll
  $effect(() => {
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  function pan(e) {
    const sx = e.clientX, sy = e.clientY, cx = cam.x, cy = cam.y;
    panning = true;
    return {
      move(e) {
        cam.x = cx + e.clientX - sx;
        cam.y = cy + e.clientY - sy;
      },
    };
  }

  // Touch, Select tool: one finger on empty map pans; a tap (no real move) deselects, like a click.
  function touchPan(e) {
    const p = pan(e);
    let moved = false;
    return {
      move(ev) {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < TOUCH_SLOP) return;
        moved = true;
        p.move(ev);
      },
      end() {
        if (!moved) clearSelection();
      },
    };
  }

  // ---------- touch: two fingers pinch-zoom and pan ----------
  // Every finger on the table is tracked here, in the capture phase, before a token or handle
  // under it sees the press. A second finger puts back whatever the first was dragging (like
  // Esc) and starts a pinch; when a finger lifts, the one left does nothing until it lifts too.
  const touches = new Map(); // pointerId -> { x, y } (client px)
  let pinch = null; // { ids, m0, d0, cam0 } while two fingers are down

  function twoFingers(ids) {
    const [a, b] = ids.map((id) => touches.get(id));
    return { m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  function onTouchDown(e) {
    if (e.pointerType !== 'touch' || !map) return;

    if (e.isPrimary) {
      touches.clear();
      pinch = null;
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size < 2) return;
    e.stopPropagation(); // the token / handle under the second finger gets nothing
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (touches.size > 2 || pinch) return;
    cancelAction();
    const ids = [...touches.keys()];
    const { m, d } = twoFingers(ids);
    pinch = { ids, m0: m, d0: d, cam0: { ...cam } };
  }

  function pinchMove() {
    const { m, d } = twoFingers(pinch.ids);
    const { m0, d0, cam0 } = pinch;
    const r = el.getBoundingClientRect();
    const z = clampZoom(cam0.zoom * (d / d0));
    // the map point that was under the fingers' midpoint stays under it
    const wx = (m0.x - r.left - cam0.x) / cam0.zoom, wy = (m0.y - r.top - cam0.y) / cam0.zoom;
    cam = { zoom: z, x: m.x - r.left - wx * z, y: m.y - r.top - wy * z };
  }

  $effect(() => {
    el.addEventListener('pointerdown', onTouchDown, { capture: true });
    return () => el.removeEventListener('pointerdown', onTouchDown, { capture: true });
  });

  // ---------- pointer: hand presses to the tools ----------

  // Start the drag a tool returned (if any), keeping the pointer until it's released.
  function begin(e, act) {
    if (!act) return;
    el.setPointerCapture(e.pointerId);
    action = act;
    actionId = e.pointerId;
  }

  function onPointerDown(e) {
    if (!map) return;
    el.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || spaceDown) return begin(e, pan(e));
    if (e.button !== 0) return;
    if (e.pointerType === 'touch' && ui.tool === 'select') return begin(e, touchPan(e));
    begin(e, tools.pointerTools[ui.tool]?.down(ctx, e));
  }

  function onPointerMove(e) {
    if (e.pointerType !== 'touch') hover = { clientX: e.clientX, clientY: e.clientY };
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      if (pinch.ids.includes(e.pointerId)) pinchMove();
      return;
    }
    if (e.pointerId === actionId) action?.move?.(e);
  }

  function onPointerUp(e) {
    touches.delete(e.pointerId);
    if (pinch?.ids.includes(e.pointerId)) pinch = null; // the other finger stays idle
    if (e.pointerId !== actionId) return;
    const a = action;
    action = null;
    actionId = null;
    panning = false;
    a?.end?.(); // reads the preview first (anything async happens after)
    preview = null;
  }

  // Put back whatever is being dragged (Esc, or a second finger landing).
  function cancelAction() {
    preview = null;
    action?.cancel?.();
    action = null;
    actionId = null;
    panning = false;
  }

  // ---------- keyboard ----------
  function isTyping(e) {
    if (e.target?.type === 'range') return false; // a slider takes no text: Esc and Delete still work
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;
  }

  // P pings at the mouse. A radio button or checkbox takes no text either, and picking a tool in
  // the toolbar leaves one focused. (Not in isTyping: Space must still tick a checkbox.)
  function isPingKey(e) {
    if (e.key.toLowerCase() !== 'p' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false;
    return !isTyping(e) || ['radio', 'checkbox'].includes(e.target.type);
  }

  function onKeyDown(e) {
    if (isPingKey(e)) {
      if (map && hover) tools.pingAt(toWorld(hover));
      return;
    }
    if (isTyping(e)) return;
    if (e.code === 'Space') {
      spaceDown = true;
      e.preventDefault();
    } else if (e.key === 'Escape') {
      // Esc puts back whatever was being dragged, and deselects
      cancelAction();
      clearSelection();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!action) tools.deleteSelected(ctx); // not in the middle of a drag
    }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') spaceDown = false;
  }

  // ---------- drag & drop images, GIFs and videos onto the table => new tokens (DM) ----------
  function onDragOver(e) {
    if (dm && map) e.preventDefault();
  }
  async function onDrop(e) {
    if (!dm || !map) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    let p = toWorld(e);
    for (const file of files) {
      const s = ui.snap ? G.snapToken(map, p.x, p.y, 1) : p;
      try {
        await createToken({ name: file.name.replace(/\.[^.]+$/, ''), file, x: s.x, y: s.y, mapId: map.id });
      } catch (err) {
        alert(errorText(err, { image: 'File' }));
        continue;
      }
      p = { x: p.x + G.cellSize(map), y: p.y };
    }
  }

  let cursor = $derived(
    panning ? 'grabbing' : spaceDown ? 'grab' : ui.tool === 'select' ? 'default' : 'crosshair'
  );
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} />

<div
  class="vtt-table"
  bind:this={el}
  bind:clientWidth={cw}
  bind:clientHeight={ch}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
  onpointerleave={() => (hover = null)}
  oncontextmenu={(e) => e.preventDefault()}
  ondragover={onDragOver}
  ondrop={onDrop}
  role="application"
  style:cursor
>
  {#if !map}
    <div class="position-absolute top-50 start-50 translate-middle text-white text-center">
      {#if game.error}
        Couldn't connect to PocketBase.
      {:else if !game.ready}
        <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Loading the table…
      {:else}
        {dm ? 'Create a map in the sidebar to begin.' : 'Waiting for the DM to choose a map…'}
      {/if}
    </div>
  {:else}
    <!-- the map's images, GIFs and videos, bottom to top; everything else is drawn over them -->
    <div class="vtt-map-media" style:transform="translate({cam.x}px, {cam.y}px) scale({cam.zoom})">
      {#each images as img (img.id)}<MapMediaItem {img} />{/each}
    </div>
    <svg>
      <defs>
        <clipPath id="token-clip" clipPathUnits="objectBoundingBox">
          <circle cx="0.5" cy="0.5" r="0.5" />
        </clipPath>
      </defs>
      <g transform="translate({cam.x} {cam.y}) scale({cam.zoom})">
        <!-- 1. boxes to grab the unlocked images by (DM); without images, a plain backdrop so the map can be seen -->
        {#if !images.length}
          <rect class="vtt-map-empty" x="0" y="0" width={map.width} height={map.height} fill="#777" pointer-events="none" />
        {/if}
        {#if editImages}
          {#each images.filter((i) => !i.locked) as img (img.id)}
            {@const r = { x: Number(img.x) || 0, y: Number(img.y) || 0, w: Number(img.width) || 0, h: Number(img.height) || 0 }}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <rect class="vtt-map-image-grab" x={r.x} y={r.y} width={r.w} height={r.h} fill="none" pointer-events="all" style="cursor:move"
              transform="rotate({G.rotationOf(img)} {r.x + r.w / 2} {r.y + r.h / 2})"
              onpointerdown={(e) => begin(e, tools.imageDown(ctx, e, img))} />
          {/each}
        {/if}

        <!-- 2. grid -->
        {#if map.grid_visible}
          <Grid {map} zoom={cam.zoom} />
        {/if}

        <!-- 3. persistent AoE shapes -->
        {#each game.drawings as d (d.id)}
          <Drawing
            {d}
            {map}
            zoom={cam.zoom}
            selected={isSelected('drawings', d.id)}
            movable={ui.tool === 'select' && canEditDrawing(d)}
            onpointerdown={(e) => begin(e, tools.drawingDown(ctx, e, d))}
          />
        {/each}
      </g>
    </svg>

    <!-- 4. tokens, in layers of their own (see Token.svelte) -->
    <div class="vtt-tokens" style:transform="translate({cam.x}px, {cam.y}px) scale({cam.zoom})">
      {#each visibleTokens as t (t.id)}
        <Token
          {t}
          {map}
          zoom={cam.zoom}
          order={raised.indexOf(t.id) + 1}
          selected={isSelected('tokens', t.id)}
          movable={canMoveToken(t)}
          onpointerdown={(e) => begin(e, tools.tokenDown(ctx, e, t))}
        />
      {/each}
    </div>

    <svg class="vtt-over-tokens">
      <g transform="translate({cam.x} {cam.y}) scale({cam.zoom})">
        <!-- 5. fog of war -->
        {#if fog.enabled}
          <Fog {map} {fog} {dm} />
        {/if}

        <!-- 6. handles for the selected AoE shape -->
        {#if selectedDrawing && ui.tool === 'select' && canEditDrawing(selectedDrawing)}
          <!-- fresh per drawing, so its glide keeps in step with the drawing's own -->
          {#key selectedDrawing.id}
            <DrawingHandles
              d={selectedDrawing}
              zoom={cam.zoom}
              onhandledown={(e, h) => begin(e, tools.handleDown(ctx, e, selectedDrawing, h))}
              ondelete={() => { const id = selectedDrawing.id; clearSelection(); deleteDrawing(id); }}
            />
          {/key}
        {/if}

        <!-- 7. handles for the selected map image (DM) -->
        {#if selectedImage && editImages}
          {#key selectedImage.id}
            <MediaHandles
              img={selectedImage}
              zoom={cam.zoom}
              onhandledown={(e, h) => begin(e, tools.imageHandleDown(ctx, e, selectedImage, h))}
              onlock={() => tools.lockImage(selectedImage)}
              onflip={(axis) => tools.flipImage(selectedImage, axis)}
              ondelete={() => tools.removeImage(selectedImage)}
            />
          {/key}
        {/if}

        <!-- 8. live previews -->
        {#if preview}
          <ToolPreview {preview} {map} zoom={cam.zoom} />
        {/if}
      </g>
    </svg>
    {#if !ui.fullscreen}
      <div class="position-absolute bottom-0 end-0 p-1 small text-white-50 text-end" style="pointer-events:none">
        Zoom {Math.round(cam.zoom * 100)}% ·
        {#if ui.coarse}
          pinch = zoom · drag empty map = pan · hold a token or area = add to selection
        {:else}
          wheel = zoom · right/middle drag or Space+drag = pan · Shift+click/drag = add to selection · P = ping
        {/if}
      </div>
      <InitiativeTracker />
    {/if}
    <Pings mapId={map.id} {cam} width={cw} height={ch} />
  {/if}
  <!-- outside the map check: the DM needs the sidebar to upload the first map -->
  <!-- top left: fullscreen, with Fit map below it -->
  <div class="position-absolute top-0 start-0 m-2 d-flex flex-column gap-1">
    <button
      class="btn btn-sm btn-light"
      aria-pressed={ui.fullscreen}
      onpointerdown={(e) => e.stopPropagation()}
      onclick={toggleFullscreen}
      title={ui.fullscreen ? 'Exit fullscreen' : 'Fullscreen (hide everything but the map)'}
      aria-label={ui.fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
    >
      <img src={ui.fullscreen ? fullscreenExitIcon : fullscreenEnterIcon} alt="" width="18" height="18" class="d-block" />
    </button>
    {#if map}
      <button class="btn btn-sm btn-light" onpointerdown={(e) => e.stopPropagation()} onclick={fit} title="Fit map" aria-label="Fit map">
        <img src={fitMapIcon} alt="" width="18" height="18" class="d-block" />
      </button>
    {/if}
  </div>
  {#if !ui.fullscreen}
    <div class="position-absolute top-0 end-0 m-2">
      <button
        class="btn btn-sm btn-light"
        aria-controls="vtt-sidebar"
        aria-expanded={ui.sidebarOpen}
        onpointerdown={(e) => e.stopPropagation()}
        onclick={() => (ui.sidebarOpen = !ui.sidebarOpen)}
        title={ui.sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-label={ui.sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
      >
        <img src={ui.sidebarOpen ? sidebarHideIcon : sidebarShowIcon} alt="" width="18" height="18" class="d-block" />
      </button>
    </div>
  {/if}
</div>
