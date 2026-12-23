<script>
  // Top right of the toolbar: who you're logged in as, with a menu to edit your profile or log out.
  import { auth, isDM, displayName, logout } from '../lib/auth.svelte.js';
  import { findUser } from '../lib/game.svelte.js';
  import Profile from './Profile.svelte';

  let user = $derived(findUser(auth.user?.id));
  let open = $state(false);
  let editing = $state(false);
  let root = $state();
  let toggle = $state();

  // a press anywhere else closes it
  function onWindowDown(e) {
    if (open && !root.contains(e.target)) open = false;
  }

  // Esc closes the menu only (so it doesn't also clear what's selected on the map)
  function onKey(e) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      open = false;
      toggle.focus();
    }
  }

  function edit() {
    open = false;
    toggle.focus(); // gets the focus back when the window closes
    editing = true;
  }
</script>

<svelte:window onpointerdown={onWindowDown} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="position-relative" role="group" aria-label="Account" bind:this={root} onkeydown={onKey}>
  <button type="button" class="btn btn-sm btn-outline-secondary dropdown-toggle d-flex align-items-center" bind:this={toggle}
    aria-expanded={open} onclick={() => (open = !open)}>
    <span class="text-truncate" style="max-width:12rem">{displayName(user)}</span>&nbsp;({isDM() ? 'DM' : 'Player'})
  </button>
  <div class="dropdown-menu" class:show={open} style="left:auto;right:0">
    <button type="button" class="dropdown-item" onclick={edit}>Edit profile</button>
    <button type="button" class="dropdown-item" onclick={logout}>Logout</button>
  </div>
</div>

{#if editing}
  <Profile {user} onclose={() => (editing = false)} />
{/if}
