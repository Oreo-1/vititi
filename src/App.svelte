<script>
  import { auth } from './lib/auth.svelte.js';
  import { game, startSync, stopSync } from './lib/game.svelte.js';
  import { ui, resetForUserChange, enforceToolAccess } from './lib/ui.svelte.js';
  import Login from './components/Login.svelte';
  import Toolbar from './components/Toolbar.svelte';
  import Table from './components/Table.svelte';
  import Sidebar from './components/Sidebar.svelte';

  // Start/stop realtime sync whenever the logged-in user changes.
  let userId = $derived(auth.user?.id);
  $effect(() => {
    resetForUserChange();
    if (!userId) return;
    startSync();
    return () => stopSync();
  });

  // Drop a DM-only tool if the user's role changes mid-session.
  $effect(() => {
    enforceToolAccess();
  });
</script>

{#if !auth.user}
  <Login />
{:else}
  <div class="vtt-root">
    {#if !ui.fullscreen}<Toolbar />{/if}
    {#if game.error}
      <div class="alert alert-danger m-2">PocketBase error: {game.error}</div>
    {/if}
    <div class="vtt-main">
      <Table />
      <Sidebar />
    </div>
  </div>
{/if}
