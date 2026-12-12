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
  // Preset swatches plus the browser's colour picker. onpick(color, done): done is false while
  // the picker is being dragged (preview only), true once the colour is chosen.
  // value: the current colour, or '' when there's no single one (e.g. a mixed selection).
  let { value = '', label = 'Colour', onpick } = $props();
  let current = $derived((value || '').toLowerCase());
</script>

<div class="d-flex align-items-center gap-1" role="group" aria-label={label}>
  {#each PRESETS as p (p.color)}
    <button type="button" class="btn p-0 rounded-circle border" title={p.name} aria-label="{label}: {p.name}" aria-pressed={current === p.color}
      style="width:20px;height:20px;background:{p.color};{current === p.color ? 'outline:2px solid var(--bs-primary);outline-offset:1px' : ''}"
      onclick={() => onpick(p.color, true)}></button>
  {/each}
  <input type="color" class="form-control form-control-sm form-control-color" title="{label}: custom" aria-label="{label}: custom"
    value={current || PRESETS[0].color}
    oninput={(e) => onpick(e.currentTarget.value, false)}
    onchange={(e) => onpick(e.currentTarget.value, true)} />
</div>
