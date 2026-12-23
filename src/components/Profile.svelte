<script>
  // The Edit profile window: shown name and username, and the password. Mounted while it's open.
  import { untrack } from 'svelte';
  import { auth, updateProfile, changePassword, errorText } from '../lib/auth.svelte.js';
  import { startSync, stopSync } from '../lib/game.svelte.js';

  let { user, onclose } = $props();
  let dialog = $state();

  let shownName = $state(untrack(() => user.display_name || ''));
  let username = $state(untrack(() => user.name));
  let passwordOpen = $state(false); // the password fields show after pressing Change password
  let current = $state('');
  let next = $state('');
  let repeat = $state('');

  let busy = $state(false);
  let result = $state({}); // { form, ok, text }: shown under that form

  async function run(form, done, action) {
    busy = true;
    result = {};
    try {
      await action();
      result = { form, ok: true, text: done };
    } catch (e) {
      result = { form, text: errorText(e, { name: 'Username', display_name: 'Shown name', oldPassword: 'Current password', password: 'New password' }) };
    } finally {
      busy = false;
      // the pressed button was disabled meanwhile, which drops the focus out of the window
      if (!dialog?.contains(document.activeElement)) dialog?.focus();
    }
  }

  function saveNames(e) {
    e.preventDefault();
    run('names', 'Saved.', () => updateProfile({ name: username, display_name: shownName }));
  }

  function togglePassword(open) {
    dialog?.focus(); // the pressed button goes away: keep the focus in the window
    passwordOpen = open;
    current = next = repeat = '';
    result = {};
  }

  function savePassword(e) {
    e.preventDefault();
    run('password', 'Password changed. Other devices have to log in again.', async () => {
      if (next !== repeat) throw new Error("The new passwords don't match.");
      await changePassword(current, next);
      togglePassword(false);
      if (!auth.user) return; // couldn't log back in: the login screen takes over
      // reconnect with the new login
      await stopSync();
      startSync();
    });
  }
</script>

{#snippet message(form)}
  {#if result.form === form}
    <div class="alert py-1 px-2 small {result.ok ? 'alert-success' : 'alert-danger'}" role="alert">{result.text}</div>
  {/if}
{/snippet}

<!-- Keys stay in here, away from the map's shortcuts. tabindex: a click on empty space in the window
     would otherwise move the focus out of it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<dialog class="vtt-profile border-0 p-0 bg-transparent" style="width:24rem;outline:none" aria-labelledby="profile-title" tabindex="-1"
  bind:this={dialog} {@attach (el) => el.showModal()} {onclose} onkeydown={(e) => e.stopPropagation()}>
  <div class="card">
    <div class="card-header d-flex align-items-center">
      <h2 class="h6 mb-0 flex-grow-1" id="profile-title">Edit profile</h2>
      <button type="button" class="btn-close" aria-label="Close" onclick={() => dialog.close()}></button>
    </div>
    <div class="card-body">
      <form onsubmit={saveNames}>
        <div class="mb-2">
          <label class="form-label small mb-0" for="profile-shown">Shown name</label>
          <input id="profile-shown" class="form-control form-control-sm" bind:value={shownName} maxlength="50" placeholder={username} autocomplete="off" />
          <div class="form-text mt-0">What everyone sees. Leave it blank to show your username.</div>
        </div>
        <div class="mb-2">
          <label class="form-label small mb-0" for="profile-username">Username</label>
          <input id="profile-username" class="form-control form-control-sm" bind:value={username} minlength="2" maxlength="50" autocomplete="username" required />
          <div class="form-text mt-0">What you log in with.</div>
        </div>
        {@render message('names')}
        <button class="btn btn-sm btn-primary" disabled={busy}>Save names</button>
      </form>
      <hr />
      {#if passwordOpen}
        <form onsubmit={savePassword}>
          <div class="mb-2">
            <label class="form-label small mb-0" for="profile-current">Current password</label>
            <input id="profile-current" type="password" class="form-control form-control-sm" bind:value={current} {@attach (el) => el.focus()} autocomplete="current-password" required />
          </div>
          <div class="mb-2">
            <label class="form-label small mb-0" for="profile-new">New password</label>
            <input id="profile-new" type="password" class="form-control form-control-sm" bind:value={next} autocomplete="new-password" required />
          </div>
          <div class="mb-2">
            <label class="form-label small mb-0" for="profile-repeat">New password again</label>
            <input id="profile-repeat" type="password" class="form-control form-control-sm" bind:value={repeat} autocomplete="new-password" required />
          </div>
          {@render message('password')}
          <button class="btn btn-sm btn-primary" disabled={busy}>Save password</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" disabled={busy} onclick={() => togglePassword(false)}>Cancel</button>
        </form>
      {:else}
        {@render message('password')}
        <button type="button" class="btn btn-sm btn-outline-secondary" disabled={busy} onclick={() => togglePassword(true)}>Change password</button>
      {/if}
    </div>
  </div>
</dialog>
