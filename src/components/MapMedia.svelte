<script>
  // Map media: the images, GIFs and videos the viewed map is made of (DM): add more, lock, restack,
  // fade, loop, delete. Moving,
  // resizing, turning and flipping happen on the map itself, with the Select tool.
  import { currentMap, mapImagesOf, addMapImage, updateMapImage, deleteMapImage, moveMapImageOrder, setMapMinSize, beginImageDrag, endImageDrag, queueImageUpdate, moveImageLocal } from '../lib/game.svelte.js';
  import { cellSize, rotationOf, opacityOf } from '../lib/geometry.js';
  import { ui, selectOnly } from '../lib/ui.svelte.js';
  import { errorText } from '../lib/auth.svelte.js';
  import { MEDIA_ACCEPT, isMediaFile, isVideo, isGif } from '../lib/media.js';
  import MediaThumb from './MediaThumb.svelte';

  let map = $derived(currentMap());
  let list = $derived(map ? mapImagesOf(map.id).reverse() : []); // top of the stack first

  let over = $state(false);
  let busy = $state(false);
  let error = $state('');

  // new images go in the map's corner, on top, unlocked and selected, ready to drag into place
  async function upload(files) {
    if (!map) return;
    const id = map.id;
    error = '';
    busy = true;
    try {
      for (const f of files) {
        if (!isMediaFile(f)) {
          error = `"${f.name}" wasn't added: use images, GIFs, or MP4 / WebM videos.`;
          continue;
        }
        const rec = await addMapImage(id, f);
        selectOnly({ images: [rec.id] });
      }
    } catch (e) {
      error = errorText(e, { image: 'File' });
    } finally {
      busy = false;
    }
  }

  function onDrop(e) {
    e.preventDefault();
    over = false;
    upload([...e.dataTransfer.files]);
  }

  async function run(p) {
    error = '';
    try {
      await p;
    } catch (e) {
      error = e?.message || String(e);
    }
  }

  function remove(img) {
    if (confirm(`Delete "${img.name || 'Untitled'}" from this map?`)) run(deleteMapImage(img.id));
  }

  // click an unlocked image's name to rename it: Enter or clicking away saves, Esc cancels
  let renamingId = $state('');
  let newName = $state('');

  function startRename(img) {
    renamingId = img.id;
    newName = img.name || '';
  }

  function commitRename() {
    const id = renamingId;
    if (!id) return; // already handled: removing the focused input fires blur too
    renamingId = '';
    const name = newName.trim();
    const img = list.find((i) => i.id === id);
    if (!img || !name || name === img.name) return; // deleted meanwhile, blank, or unchanged
    run(updateMapImage(id, { name }));
  }

  function onRenameKey(e) {
    if (e.key === 'Enter') commitRename();
    else if (e.key === 'Escape') renamingId = '';
  }

  // The opacity slider works like a drag on the map: shown at once here, synced live to everyone.
  function setOpacity(img, opacity) {
    beginImageDrag(img.id);
    moveImageLocal(img.id, { opacity });
    queueImageUpdate(img.id, { opacity });
  }

  // the minimum map size (px); blank or 0 = none. The map still grows to fit its media.
  let minW = $derived(Number(map?.min_width) || 0);
  let minH = $derived(Number(map?.min_height) || 0);
  const cells = (px) => Math.round((px / cellSize(map)) * 10) / 10;

  function saveMin(w, h) {
    run(setMapMinSize(map.id, w, h));
  }

  const canLoop = (img) => isVideo(img.image) || isGif(img.image);

  function focusAndSelect(input) {
    input.focus();
    input.select();
  }
</script>

{#if map}
  <section>
    <h3 class="h6">Map Assets</h3>
    <div
      class="drop-zone mb-2"
      class:over
      role="region"
      aria-label="Drop images, GIFs or videos here to add them to this map"
      ondragover={(e) => { e.preventDefault(); over = true; }}
      ondragleave={() => (over = false)}
      ondrop={onDrop}
    >
      <div class="small mb-1">Drop images, GIFs or videos (MP4, WebM) here to add them to this map</div>
      <input type="file" accept={MEDIA_ACCEPT} multiple class="form-control form-control-sm" disabled={busy}
        onchange={(e) => { upload([...e.currentTarget.files]); e.currentTarget.value = ''; }} />
      {#if busy}<div class="small mt-1">Uploading…</div>{/if}
    </div>
    {#if error}<div class="alert alert-danger py-1 small">{error}</div>{/if}

    <ul class="list-group list-group-flush mb-1">
      {#each list as img, i (img.id)}
        {@const fading = ui.selection.images.includes(img.id) && !img.locked}
        <li class="list-group-item px-1 py-1 d-flex align-items-center gap-2" class:active={ui.selection.images.includes(img.id)}>
          <button class="btn btn-link p-0 border-0 flex-shrink-0" title={img.locked ? 'Unlock it to move or resize it on the map' : 'Select it on the map'}
            aria-label="Select {img.name || 'image'} on the map" disabled={img.locked}
            onclick={() => { ui.tool = 'select'; selectOnly({ images: [img.id] }); }}>
            <MediaThumb {img} size={32} />
          </button>
          {#if renamingId === img.id}
            <input class="form-control form-control-sm w-auto flex-grow-1" style="min-width:0" aria-label="Name" maxlength="200"
              bind:value={newName} use:focusAndSelect onkeydown={onRenameKey} onblur={commitRename} />
          {:else if img.locked}
            <span class="small flex-grow-1 text-truncate" style="min-width:0" title="Unlock it to rename it">{img.name || 'Untitled'}</span>
          {:else}
            <button class="btn btn-link btn-sm p-0 border-0 text-reset text-decoration-none flex-grow-1 text-truncate text-start" style="min-width:0"
              title="Click to rename" aria-label="Rename {img.name || 'image'}" onclick={() => startRename(img)}>{img.name || 'Untitled'}</button>
          {/if}
          {#if rotationOf(img) && renamingId !== img.id}<span class="small text-muted flex-shrink-0" title="Turned {rotationOf(img)}°">↻{rotationOf(img)}°</span>{/if}
          {#if (img.flip_x || img.flip_y) && renamingId !== img.id}<span class="small text-muted flex-shrink-0" title="Flipped {[img.flip_x && 'left-right', img.flip_y && 'upside down'].filter(Boolean).join(' and ')}">{img.flip_x ? '⇋' : ''}{img.flip_y ? '⇅' : ''}</span>{/if}
          {#if opacityOf(img) < 100 && !fading}<span class="small text-muted flex-shrink-0" title="Opacity {opacityOf(img)}%">{opacityOf(img)}%</span>{/if}
          {#if canLoop(img) && img.play_once && !fading}<span class="small text-muted flex-shrink-0" title="Plays once">1×</span>{/if}
          <button class="btn btn-sm p-0 border-0" title={img.locked ? 'Locked: click to unlock' : 'Unlocked: click to lock in place'}
            aria-label="{img.locked ? 'Unlock' : 'Lock'} {img.name || 'image'}" aria-pressed={!!img.locked}
            onclick={() => run(updateMapImage(img.id, { locked: !img.locked }))}>{img.locked ? '🔒' : '🔓'}</button>
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-secondary py-0 px-1" title="Bring forward" aria-label="Bring {img.name || 'image'} forward" disabled={i === 0}
              onclick={() => run(moveMapImageOrder(img.id, 1))}>▲</button>
            <button class="btn btn-outline-secondary py-0 px-1" title="Send backward" aria-label="Send {img.name || 'image'} backward" disabled={i === list.length - 1}
              onclick={() => run(moveMapImageOrder(img.id, -1))}>▼</button>
          </div>
          <button class="btn btn-sm p-0 border-0 text-danger" title="Delete" aria-label="Delete {img.name || 'image'}" onclick={() => remove(img)}>×</button>
        </li>
        {#if fading}
          <li class="list-group-item px-1 py-1 d-flex align-items-center gap-2 small">
            <label for="img-opacity">Opacity</label>
            <!-- done on release, however that ends: "change" doesn't fire if it's back where it started -->
            <input type="range" id="img-opacity" class="form-range" min="1" max="100" step="1" value={opacityOf(img)}
              oninput={(e) => setOpacity(img, Number(e.currentTarget.value))}
              onchange={() => endImageDrag(img.id)}
              onpointerup={() => endImageDrag(img.id)}
              onpointercancel={() => endImageDrag(img.id)}
              {@attach () => { const id = img.id; return () => endImageDrag(id); }} />
            <span class="flex-shrink-0 text-end" style="width:2.75rem">{opacityOf(img)}%</span>
          </li>
          {#if canLoop(img)}
            <li class="list-group-item px-1 py-1 small">
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="img-loop" checked={!img.play_once}
                  onchange={(e) => run(updateMapImage(img.id, { play_once: !e.currentTarget.checked }))} />
                <label class="form-check-label" for="img-loop">Loop</label>
              </div>
            </li>
          {/if}
        {/if}
      {:else}
        <li class="list-group-item small text-muted px-1">Nothing here yet: add something above.</li>
      {/each}
    </ul>
    <div class="small text-muted">Map size: {Math.round(map.width)} × {Math.round(map.height)}px (fits its media, never smaller than the minimum)</div>
    <div class="input-group input-group-sm mt-1">
      <span class="input-group-text">Minimum</span>
      <input type="number" min="0" step="1" class="form-control" aria-label="Minimum map width (px)" placeholder="none"
        value={minW || ''} onchange={(e) => saveMin(e.currentTarget.value, minH)} />
      <span class="input-group-text">×</span>
      <input type="number" min="0" step="1" class="form-control" aria-label="Minimum map height (px)" placeholder="none"
        value={minH || ''} onchange={(e) => saveMin(minW, e.currentTarget.value)} />
      <span class="input-group-text">px</span>
    </div>
    <div class="form-text mt-0">
      {#if minW || minH}≈ {cells(minW)} × {cells(minH)} cells. {/if}Leave blank for no minimum; the map still grows to fit its media.
    </div>
  </section>
{/if}
