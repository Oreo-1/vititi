// Backups of the whole PocketBase server (DM only). PocketBase lets only its superuser, the
// dashboard admin, handle them, so this logs in as that next to the DM's own login.
import PocketBase, { BaseAuthStore } from 'pocketbase';
import { pb } from './pb.js';

const RESTART_WITHIN_MS = 5 * 60_000; // unpacking a big backup comes first
const BACK_WITHIN_MS = 60_000; // once it has gone down

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// In memory only: the default store would save this login in the browser, over the DM's own.
const admin = new PocketBase(pb.baseURL, new BaseAuthStore());
admin.autoCancellation(false);

export async function adminLogin(email, password) {
  try {
    await admin.collection('_superusers').authWithPassword(email.trim(), password);
  } catch (e) {
    if (e?.response?.mfaId) throw new Error('This account uses two-step login, which only works in the PocketBase dashboard.');
    if (e?.status === 400) throw new Error('Wrong email or password.');
    throw e;
  }
}

export const adminLogout = () => admin.authStore.clear();
export const isAdmin = () => admin.authStore.isValid;

/** Newest first: [{ key: the file name, size, modified }] */
export async function listBackups() {
  const list = await admin.backups.getFullList();
  return list.sort((a, b) => (a.modified < b.modified ? 1 : -1));
}

/** Makes a backup named after the local date and time, e.g. vititi_2026-12-23_155130.zip. → its name */
export async function createBackup(suffix = '') {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const name = `vititi_${date}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}${suffix}.zip`;
  await admin.backups.create(name);
  return name;
}

/** Sends a downloaded backup back to the server, where it can be restored. → its name there */
export async function uploadBackup(file) {
  if (!/\.zip$/i.test(file.name)) throw new Error('A backup is a .zip file.');
  // the names PocketBase allows; browsers make "name (1).zip" of a second download
  const base = file.name.slice(0, -4).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  const name = `${base || 'backup'}.zip`;
  await admin.backups.upload({ file: new File([file], name, { type: 'application/zip' }) });
  return name;
}

export const deleteBackup = (key) => admin.backups.delete(key);

/** A download link; it only works for a few minutes. */
export async function backupURL(key) {
  return admin.backups.getDownloadURL(await admin.files.getToken(), key);
}

/**
 * Puts the whole server back to a backup, and resolves once PocketBase is running again: reload
 * the page then. PocketBase answers first and only then unpacks the backup and restarts, so
 * the restart shows in our realtime connection being replaced, or the server not answering.
 */
export async function restoreBackup(key) {
  const connection = pb.realtime.clientId;
  await admin.backups.restore(key);
  const started = Date.now();
  let downAt = 0;
  for (;;) {
    await wait(1000);
    let up = true;
    try {
      await admin.health.check();
    } catch {
      up = false;
    }
    const now = Date.now();
    if (!up) downAt ||= now;
    const reconnected = pb.realtime.clientId && pb.realtime.clientId !== connection;
    if (up && (downAt || reconnected)) return;
    if (downAt && now - downAt > BACK_WITHIN_MS) {
      throw new Error("PocketBase went down to restore the backup and hasn't come back. Check that it's running and look at its log, then reload this page.");
    }
    if (!downAt && now - started > RESTART_WITHIN_MS) {
      throw new Error("PocketBase never restarted, so the backup probably wasn't restored. Look at its log for the reason.");
    }
  }
}
