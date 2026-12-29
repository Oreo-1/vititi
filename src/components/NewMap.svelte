<script>
  // The New map window: its name and size. Its images and videos are added afterwards, under Map Assets.
  import { createMap, NEW_MAP_SIZE } from '../lib/game.svelte.js';
  import { errorText } from '../lib/auth.svelte.js';

  let { onclose } = $props();
  let dialog = $state();

  let name = $state('');
  let width = $state(null); // px; blank = NEW_MAP_SIZE
  let height = $state(null);
  let busy = $state(false);
  let error = $state('');

  async function create(e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = '';
    try {
      await createMap({ name: name.trim(), width, height });
      dialog?.close();
    } catch (e) {
      error = errorText(e, { name: 'Name' });
    } finally {
      busy = false;
    }
  }
</script>

<!-- Keys stay in here, away from the map's shortcuts. tabindex: a click on empty space in the window
     would otherwise move the focus out of it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<dialog class="border-0 p-0 bg-transparent" style="width:24rem;outline:none" aria-labelledby="newmap-title" tabindex="-1"
  bind:this={dialog} {@attach (el) => { el.showModal(); el.querySelector('#newmap-name').focus(); }} {onclose} onkeydown={(e) => e.stopPropagation()}>
  <form class="card" onsubmit={create}>
    <div class="card-header d-flex align-items-center">
      <h2 class="h6 mb-0 flex-grow-1" id="newmap-title">New map</h2>
      <button type="button" class="btn-close" aria-label="Close" onclick={() => dialog.close()}></button>
    </div>
    <div class="card-body">
      <div class="mb-2">
        <label class="form-label small mb-0" for="newmap-name">Name</label>
        <input id="newmap-name" class="form-control form-control-sm" bind:value={name}
          maxlength="200" pattern=".*\S.*" title="Give the map a name" autocomplete="off" required />
      </div>
      <div class="mb-3">
        <label class="form-label small mb-0" for="newmap-width">Size (width × height)</label>
        <div class="input-group input-group-sm">
          <input id="newmap-width" type="number" min="1" step="1" class="form-control" aria-label="Map width (px)" placeholder={NEW_MAP_SIZE} bind:value={width} />
          <span class="input-group-text">×</span>
          <input type="number" min="1" step="1" class="form-control" aria-label="Map height (px)" placeholder={NEW_MAP_SIZE} bind:value={height} />
          <span class="input-group-text">px</span>
        </div>
        <div class="form-text mt-0">Blank = {NEW_MAP_SIZE}px. The map grows if what you put on it is bigger.</div>
      </div>
      {#if error}<div class="alert alert-danger py-1 px-2 small" role="alert">{error}</div>{/if}
      <button class="btn btn-sm btn-primary" disabled={busy}>Create map</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" onclick={() => dialog.close()}>Cancel</button>
    </div>
  </form>
</dialog>
