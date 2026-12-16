<script>
  // The interactive viewport: camera, layers, keyboard, and dispatching presses to the pointer
  // tools in src/lib/tools/ (one module per tool).
  import { untrack, tick } from 'svelte';
  import { game, currentMap, fogOf, canMoveToken, canEditDrawing, deleteDrawing, createToken, mapImagesOf, canEditMapImages } from '../lib/game.svelte.js';
  import { isDM } from '../lib/auth.svelte.js';
  import { ui, clearSelection, isSelected } from '../lib/ui.svelte.js';
  import * as G from '../lib/geometry.js';
  import * as tools from '../lib/tools/index.js';
  import Grid from './Grid.svelte';
  import Fog from './Fog.svelte';
  import Token from './Token.svelte';
  import Drawing from './Drawing.svelte';
  import DrawingHandles from './DrawingHandles.svelte';
  import MapImage from './MapImage.svelte';
  import ImageHandles from './ImageHandles.svelte';
  import ToolPreview from './ToolPreview.svelte';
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

  // Stacking: SVG paints later elements on top, so tokens are drawn in the order they were last
  // selected on their own, the latest last. Selecting a single token brings it to the front, and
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
  let stackedTokens = $derived.by(() => {
    const rank = new Map(raised.map((id, i) => [id, i]));
    return [...visibleTokens].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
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
  let preview = $state(null); // what the tool shows while dragging (ToolPreview)
  let spaceDown = $state(false);
  let panning = $state(false);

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

  function onWheel(e) {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const z = Math.min(10, Math.max(0.05, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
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

  // ---------- pointer: hand presses to the tools ----------

  // Start the drag a tool returned (if any), keeping the pointer until it's released.
  function begin(e, act) {
    if (!act) return;
    el.setPointerCapture(e.pointerId);
    action = act;
  }

  function onPointerDown(e) {
    if (!map) return;
    el.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || spaceDown) return begin(e, pan(e));
    if (e.button !== 0) return;
    begin(e, tools.pointerTools[ui.tool]?.down(ctx, e));
  }

  function onPointerMove(e) {
    action?.move?.(e);
  }

  function onPointerUp() {
    const a = action;
    action = null;
    panning = false;
    a?.end?.(); // reads the preview first (anything async happens after)
    preview = null;
  }

  // ---------- keyboard ----------
  function isTyping(e) {
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;
  }

  function onKeyDown(e) {
    if (isTyping(e)) return;
    if (e.code === 'Space') {
      spaceDown = true;
      e.preventDefault();
    } else if (e.key === 'Escape') {
      // Esc puts back whatever was being dragged, and deselects
      preview = null;
      action?.cancel?.();
      action = null;
      panning = false;
      clearSelection();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!action) tools.deleteSelected(ctx); // not in the middle of a drag
    }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') spaceDown = false;
  }

  // ---------- drag & drop images onto the table => new tokens (DM) ----------
  function onDragOver(e) {
    if (dm && map) e.preventDefault();
  }
  async function onDrop(e) {
    if (!dm || !map) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
    let p = toWorld(e);
    for (const file of files) {
      const s = ui.snap ? G.snapToken(map, p.x, p.y, 1) : p;
      await createToken({ name: file.name.replace(/\.[^.]+$/, ''), file, x: s.x, y: s.y, mapId: map.id });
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
  oncontextmenu={(e) => e.preventDefault()}
  ondragover={onDragOver}
  ondrop={onDrop}
  role="application"
  style:cursor
>
  {#if !map}
    <div class="position-absolute top-50 start-50 translate-middle text-white text-center">
      {dm ? 'Upload a map in the sidebar to begin.' : 'Waiting for the DM to choose a map…'}
    </div>
  {:else}
    <svg>
      <defs>
        <clipPath id="token-clip" clipPathUnits="objectBoundingBox">
          <circle cx="0.5" cy="0.5" r="0.5" />
        </clipPath>
      </defs>
      <g transform="translate({cam.x} {cam.y}) scale({cam.zoom})">
        <!-- 1. the map's images, bottom to top -->
        {#each images as img (img.id)}
          <MapImage {img} interactive={editImages && !img.locked} onpointerdown={(e) => begin(e, tools.imageDown(ctx, e, img))} />
        {/each}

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

        <!-- 4. tokens -->
        {#each stackedTokens as t (t.id)}
          <Token
            {t}
            {map}
            zoom={cam.zoom}
            selected={isSelected('tokens', t.id)}
            movable={canMoveToken(t)}
            onpointerdown={(e) => begin(e, tools.tokenDown(ctx, e, t))}
          />
        {/each}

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
            <ImageHandles
              img={selectedImage}
              zoom={cam.zoom}
              onhandledown={(e, h) => begin(e, tools.imageHandleDown(ctx, e, selectedImage, h))}
              onlock={() => tools.lockImage(selectedImage)}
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
        Zoom {Math.round(cam.zoom * 100)}% · wheel = zoom · right/middle drag or Space+drag = pan · Shift+click/drag = add to selection
      </div>
      <InitiativeTracker />
    {/if}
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
