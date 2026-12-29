<script>
  import { game, mapImagesOf, updateMap, deleteMap, setActiveMap, setViewMap } from '../lib/game.svelte.js';
  import { fileUrl } from '../lib/pb.js';
  import NewMap from './NewMap.svelte';

  let creating = $state(false); // the New map window is open
  let error = $state('');

  async function remove(m) {
    if (confirm(`Delete map "${m.name}" and all its tokens and drawings?`)) await deleteMap(m.id);
  }

  let renamingId = $state('');
  let newName = $state('');

  function startRename(m) {
    renamingId = m.id;
    newName = m.name;
  }

  async function commitRename() {
    const id = renamingId;
    if (!id) return; // already handled: removing the focused input fires blur too
    renamingId = '';
    const name = newName.trim();
    if (!name || name === game.maps.find((m) => m.id === id)?.name) return;
    error = '';
    try {
      await updateMap(id, { name });
    } catch (e) {
      error = e?.message || String(e);
    }
  }

  function onRenameKey(e) {
    if (e.key === 'Enter') commitRename();
    else if (e.key === 'Escape') renamingId = '';
  }

  function focusAndSelect(input) {
    input.focus();
    input.select();
  }
</script>

<section>
  <h3 class="h6">Maps</h3>

  <button class="btn btn-sm btn-primary mb-2" onclick={() => (creating = true)}>+ New map</button>
  {#if error}<div class="alert alert-danger py-1 small">{error}</div>{/if}

  <ul class="list-group list-group-flush">
    {#each game.maps as m (m.id)}
      {@const base = mapImagesOf(m.id)[0]}
      <li class="list-group-item px-1" class:active={game.viewMapId === m.id}>
        <div class="d-flex align-items-center gap-2">
          {#if base}
            <img class="flex-shrink-0" src={fileUrl(base, base.image, '100x100')} alt="" width="40" height="40" style="object-fit:cover" />
          {:else}
            <span class="flex-shrink-0 bg-secondary-subtle" style="width:40px;height:40px"></span>
          {/if}
          {#if renamingId === m.id}
            <input class="form-control form-control-sm w-auto flex-grow-1" style="min-width:0" aria-label="Map name" maxlength="200"
              bind:value={newName} use:focusAndSelect onkeydown={onRenameKey} onblur={commitRename} />
          {:else}
            <div class="flex-grow-1 d-flex align-items-center" style="min-width:0">
              <button class="btn btn-link p-0 border-0 text-reset text-decoration-none text-truncate text-start" title="Click to rename"
                aria-label="Rename map {m.name}" onclick={() => startRename(m)}>{m.name}</button>
              {#if game.state?.active_map === m.id}<span class="badge text-bg-success ms-1 flex-shrink-0">Active</span>{/if}
            </div>
          {/if}
        </div>
        <div class="btn-group btn-group-sm mt-1">
          <button class="btn btn-outline-secondary" onclick={() => setViewMap(m.id)} disabled={game.viewMapId === m.id}>View</button>
          <button class="btn btn-outline-success" onclick={() => setActiveMap(m.id)} disabled={game.state?.active_map === m.id}>Set active</button>
          <button class="btn btn-outline-danger" onclick={() => remove(m)}>Delete</button>
        </div>
      </li>
    {:else}
      <li class="list-group-item small text-muted">No maps yet.</li>
    {/each}
  </ul>
</section>

{#if creating}<NewMap onclose={() => (creating = false)} />{/if}
