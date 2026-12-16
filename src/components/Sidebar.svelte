<script>
  import { isDM } from '../lib/auth.svelte.js';
  import { game } from '../lib/game.svelte.js';
  import { ui } from '../lib/ui.svelte.js';
  import MapManager from './MapManager.svelte';
  import MapSettings from './MapSettings.svelte';
  import MapImages from './MapImages.svelte';
  import TokenPanel from './TokenPanel.svelte';
  import DrawingList from './DrawingList.svelte';
</script>

<aside id="vtt-sidebar" class="vtt-sidebar bg-body-tertiary p-2" class:d-none={!ui.sidebarOpen || ui.fullscreen}>
  {#if !game.ready && !game.error}
    <div class="text-muted small">Connecting…</div>
  {/if}
  {#if isDM()}
    <section class="card mb-2">
      <h2 class="card-header h6 mb-0 px-2">Map</h2>
      <div class="card-body p-2 vstack gap-3">
        <MapManager />
        <MapImages />
        <MapSettings />
      </div>
    </section>
  {/if}
  <TokenPanel />
  <DrawingList />
</aside>
