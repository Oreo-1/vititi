<script module>
  export const PRESETS = [
    { name: 'Red', color: '#ff3b30' },
    { name: 'Orange', color: '#ff9500' },
    { name: 'Yellow', color: '#ffcc00' },
    { name: 'Green', color: '#34c759' },
    { name: 'Blue', color: '#007aff' },
    { name: 'Purple', color: '#af52de' },
    { name: 'Black', color: '#000000' },
    { name: 'White', color: '#ffffff' },
  ];
</script>

<script>
  // A colour swatch that opens a small popup: the preset swatches, plus the browser's colour
  // picker for any other colour. onpick(color, done): done is false while the picker is being
  // dragged (preview only), true once the colour is chosen.
  // value: the current colour, or '' when there's no single one (e.g. a mixed selection).
  let { value = '', label = 'Colour', onpick } = $props();
  let current = $derived((value || '').toLowerCase());
  let preset = $derived(PRESETS.find((p) => p.color === current));
  let open = $state(false);
  let root = $state();
  let toggle = $state();

  function pick(color) {
    onpick(color, true);
    open = false;
  }

  // a press anywhere else closes it
  function onWindowDown(e) {
    if (open && !root.contains(e.target)) open = false;
  }

  // Esc closes the popup only (so it doesn't also clear what's selected on the map)
  function onKey(e) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      open = false;
      toggle.focus();
    }
  }
</script>

<svelte:window onpointerdown={onWindowDown} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="position-relative" role="group" aria-label={label} bind:this={root} onkeydown={onKey}>
  <button type="button" class="btn btn-sm btn-outline-secondary dropdown-toggle d-flex align-items-center gap-1" bind:this={toggle}
    aria-haspopup="true" aria-expanded={open} title={label}
    aria-label="{label}: {preset ? preset.name : current ? current : 'mixed'}" onclick={() => (open = !open)}>
    <span class="d-inline-block rounded-circle border"
      style="width:18px;height:18px;background:{current || 'conic-gradient(#ff3b30, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)'}"></span>
  </button>
  <div class="dropdown-menu p-2" class:show={open} style="min-width:0">
    <div class="d-grid gap-1" style="grid-template-columns:repeat(4, 28px)">
      {#each PRESETS as p (p.color)}
        <button type="button" class="btn p-0 rounded-circle border" title={p.name} aria-label="{label}: {p.name}" aria-pressed={current === p.color}
          style="width:24px;height:24px;background:{p.color};{current === p.color ? 'outline:2px solid var(--bs-primary);outline-offset:1px' : ''}"
          onclick={() => pick(p.color)}></button>
      {/each}
    </div>
    <label class="d-flex align-items-center justify-content-between gap-2 mt-2 mb-0 small">
      Color Picker:
      <input type="color" class="form-control form-control-sm form-control-color" title="{label}: custom" aria-label="{label}: custom"
        value={current || PRESETS[0].color}
        oninput={(e) => onpick(e.currentTarget.value, false)}
        onchange={(e) => { onpick(e.currentTarget.value, true); open = false; }} />
    </label>
  </div>
</div>
