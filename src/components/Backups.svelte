<script>
  // The Backups window (DM): backups of the whole server. Mounted while it's open.
  import { onDestroy } from 'svelte';
  import { errorText } from '../lib/auth.svelte.js';
  import { adminLogin, adminLogout, isAdmin, listBackups, createBackup, uploadBackup, deleteBackup, backupURL, restoreBackup } from '../lib/backups.js';

  let { onclose } = $props();
  let dialog = $state();
  let picker = $state(); // the hidden file input behind Upload backup

  let loggedIn = $state(false);
  let email = $state('');
  let password = $state('');
  let list = $state.raw([]);

  let restoring = $state(''); // the backup whose restore form is open
  let typed = $state('');
  let safety = $state(true); // back up the current state before restoring

  let busy = $state(''); // what's being done
  let result = $state({}); // { ok, text }

  onDestroy(adminLogout); // closing the window forgets the login

  async function run(what, action) {
    busy = what;
    result = {};
    try {
      const text = await action();
      if (text) result = { ok: true, text };
    } catch (e) {
      console.error(e);
      result = { text: errorText(e) };
      if (loggedIn && (e?.status === 401 || e?.status === 403 || !isAdmin())) {
        loggedIn = false;
        cancelRestore();
        result = { text: 'The admin login is no longer valid. Please log in again.' };
      }
    } finally {
      busy = '';
      // the pressed button was disabled or is gone, which drops the focus out of the window
      if (!dialog?.contains(document.activeElement)) dialog?.focus();
    }
  }

  const refresh = async () => { list = await listBackups(); };

  function login(e) {
    e.preventDefault();
    run('Logging in…', async () => {
      await adminLogin(email, password);
      password = '';
      loggedIn = true;
      await refresh();
    });
  }

  function create() {
    run('Making a backup. This can take a while…', async () => {
      try {
        return `Backup made: ${await createBackup()}`;
      } finally {
        await refresh().catch(() => {}); // also after an error: it may have finished without its reply arriving
      }
    });
  }

  function upload(e) {
    const file = e.currentTarget.files[0];
    e.currentTarget.value = ''; // so the same file can be picked again
    if (!file) return;
    run(`Uploading ${file.name} (${size(file.size)}). This can take a while…`, async () => {
      try {
        return `Uploaded: ${await uploadBackup(file)}. Nothing changes until you restore it.`;
      } finally {
        await refresh().catch(() => {});
      }
    });
  }

  function download(b) {
    run('Preparing the download…', async () => {
      const a = document.createElement('a');
      a.href = await backupURL(b.key);
      a.download = b.key;
      a.click();
    });
  }

  function remove(b) {
    if (!confirm(`Delete the backup "${b.key}"? This can't be undone.`)) return;
    run('Deleting…', async () => {
      if (restoring === b.key) cancelRestore();
      await deleteBackup(b.key);
      await refresh();
    });
  }

  function askRestore(b) {
    restoring = b.key;
    typed = '';
    safety = true;
    result = {};
  }

  function cancelRestore() {
    dialog?.focus(); // the pressed button goes away: keep the focus in the window
    restoring = typed = '';
  }

  function restore(e) {
    e.preventDefault();
    const key = restoring;
    if (typed.trim() !== key) return;
    run('Backing up the current state first…', async () => {
      if (safety) {
        try {
          await createBackup('_before-restore');
        } catch (err) {
          throw new Error(`Nothing was restored: the current state couldn't be backed up first. ${errorText(err)}`);
        } finally {
          await refresh().catch(() => {});
        }
      }
      busy = 'Restoring. PocketBase restarts, then this page reloads…';
      await restoreBackup(key);
      busy = ''; // or the page would ask before reloading
      location.reload();
    });
  }

  function size(bytes) {
    const mb = bytes / 1024 / 1024;
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const when = (b) => new Date(b.modified.replace(' ', 'T')).toLocaleString();

  function onBeforeUnload(e) {
    if (busy) e.preventDefault();
  }
</script>

<svelte:window onbeforeunload={onBeforeUnload} />

<!-- Keys stay in here, away from the map's shortcuts. tabindex: a click on empty space in the window
     would otherwise move the focus out of it. While working it stays open: some browsers close a
     dialog on a second Esc no matter what, so then it's opened again. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<dialog class="border-0 p-0 bg-transparent" style="width:30rem;outline:none" aria-labelledby="backups-title" tabindex="-1"
  bind:this={dialog} {@attach (el) => { el.showModal(); el.querySelector('input')?.focus(); }} onkeydown={(e) => e.stopPropagation()}
  oncancel={(e) => { if (busy) e.preventDefault(); }}
  onclose={() => (busy ? dialog.showModal() : onclose())}>
  <div class="card">
    <div class="card-header d-flex align-items-center">
      <h2 class="h6 mb-0 flex-grow-1" id="backups-title">Save / Load</h2>
      <button type="button" class="btn-close" aria-label="Close" disabled={!!busy} onclick={() => dialog.close()}></button>
    </div>
    <div class="card-body">
      <p class="small">Copies the whole PocketBase server: every map, token and image, and all accounts with their (encrypted) passwords. Keep it private.</p>
      {#if !loggedIn}
        <form onsubmit={login}>
          <p class="small mb-2">Log in with the PocketBase dashboard's admin account. It's forgotten when you close this window.</p>
          <div class="mb-2">
            <label class="form-label small mb-0" for="backups-email">Admin email</label>
            <input id="backups-email" type="email" class="form-control form-control-sm" bind:value={email} {@attach (el) => el.focus()} autocomplete="off" required />
          </div>
          <div class="mb-2">
            <label class="form-label small mb-0" for="backups-password">Admin password</label>
            <input id="backups-password" type="password" class="form-control form-control-sm" bind:value={password} autocomplete="off" required />
          </div>
          <button class="btn btn-sm btn-primary" disabled={!!busy}>Log in</button>
        </form>
      {:else}
        <button type="button" class="btn btn-sm btn-primary" disabled={!!busy} onclick={create}>Make backup</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" disabled={!!busy} onclick={() => picker.click()}>Upload backup</button>
        <input type="file" id="backups-file" class="d-none" accept=".zip,application/zip" aria-label="Backup file" bind:this={picker}
          oncancel={(e) => e.stopPropagation()} onchange={upload} />
        <ul class="list-group list-group-flush mt-2 overflow-auto" style="max-height:50vh">
          {#each list as b (b.key)}
            <li class="list-group-item px-0 py-2">
              <div class="small text-break">{b.key}</div>
              <div class="d-flex align-items-center flex-wrap gap-2">
                <span class="small text-muted flex-grow-1">{when(b)} · {size(b.size)}</span>
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn btn-outline-secondary" disabled={!!busy} aria-label="Download {b.key}" onclick={() => download(b)}>Download</button>
                  <button type="button" class="btn btn-outline-secondary" disabled={!!busy} aria-label="Restore {b.key}" onclick={() => askRestore(b)}>Restore…</button>
                  <button type="button" class="btn btn-outline-danger" disabled={!!busy} aria-label="Delete {b.key}" onclick={() => remove(b)}>Delete</button>
                </div>
              </div>
              {#if restoring === b.key}
                <form class="border border-danger rounded p-2 mt-2 small" onsubmit={restore}>
                  <p class="mb-2"><strong>Everything on the server goes back to this state,</strong> accounts and passwords too, and any other app's data in the same PocketBase. Whatever changed since is lost. PocketBase restarts, which interrupts everyone for a moment.</p>
                  <div class="form-check mb-2">
                    <input class="form-check-input" type="checkbox" id="backups-safety" bind:checked={safety} disabled={!!busy} />
                    <label class="form-check-label" for="backups-safety">Back up the current state first</label>
                  </div>
                  <label class="form-label mb-0" for="backups-typed">Type the backup's name to confirm</label>
                  <input id="backups-typed" class="form-control form-control-sm mb-2" bind:value={typed} {@attach (el) => el.focus()} placeholder={b.key} autocomplete="off" spellcheck="false" disabled={!!busy} />
                  <button class="btn btn-sm btn-danger" disabled={!!busy || typed.trim() !== b.key}>Restore</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" disabled={!!busy} onclick={cancelRestore}>Cancel</button>
                </form>
              {/if}
            </li>
          {:else}
            {#if !busy}<li class="list-group-item px-0 small text-muted">No backups yet.</li>{/if}
          {/each}
        </ul>
      {/if}
      {#if busy}<div class="small mt-2" role="status">{busy}</div>{/if}
      {#if result.text}
        <div class="alert py-1 px-2 mt-2 mb-0 small text-break {result.ok ? 'alert-success' : 'alert-danger'}" role="alert">{result.text}</div>
      {/if}
    </div>
  </div>
</dialog>
