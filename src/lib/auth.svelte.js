import { pb } from './pb.js';

export const USERS = 'vititi_users';

// Clear the auth store if the token is invalid (e.g. expired) so that the user is logged out.
if (pb.authStore.token && !pb.authStore.isValid) pb.authStore.clear();

export const auth = $state({
  user: pb.authStore.isValid ? pb.authStore.record : null,
});

pb.authStore.onChange(() => {
  auth.user = pb.authStore.isValid ? pb.authStore.record : null;
});

export const isDM = () => auth.user?.role === 'dm';

/** The name everyone sees: the shown name from the profile, or the username without one. */
export const displayName = (user) => user?.display_name?.trim() || user?.name || '';

/** For the DM: "Thorin (ana)", so it's clear whose account a shown name belongs to. */
export function accountLabel(user) {
  const shown = displayName(user);
  return shown === user?.name ? shown : `${shown} (${user?.name})`;
}

/** Log in with name + password (vititi_users uses `name` as its identity field). */
export async function login(name, password) {
  pb.authStore.clear();
  await pb.collection(USERS).authWithPassword(name.trim(), password);
}

export async function register(name, password) {
  pb.authStore.clear();
  // Self-registration always creates a player. Promote to DM in the PocketBase dashboard.
  await pb.collection(USERS).create({
    name: name.trim(),
    password,
    passwordConfirm: password,
    role: 'player',
  });
  await login(name, password);
}

export function logout() {
  pb.authStore.clear();
}

let changingPassword = false; // our login is void for a moment, until we're logged back in

/**
 * Asks the server whether our login still counts (it may not after a backup was restored), since
 * PocketBase can answer an outdated one with empty lists. → false if it was refused, which logs
 * out. When the server can't be reached the login is kept.
 */
export async function checkLogin() {
  const token = pb.authStore.token;
  if (!token || changingPassword) return !!token;
  try {
    // sent by hand: authRefresh() would store its answer, even if we logged out meanwhile
    await pb.send(`/api/collections/${USERS}/auth-refresh`, { method: 'POST' });
  } catch (e) {
    if (e?.status === 401 && !changingPassword && (!pb.authStore.token || pb.authStore.token === token)) {
      logout();
      return false;
    }
  }
  return true;
}

/** Change your own username (`name`, for logging in) and shown name (blank = the username). */
export async function updateProfile({ name, display_name }) {
  await pb.collection(USERS).update(auth.user.id, { name: name.trim(), display_name: display_name.trim() });
}

/**
 * Change your own password. That ends every login of the account, this one too, so log straight
 * back in with the new one. The realtime connection still belongs to the old login afterwards:
 * restart the sync (stopSync, startSync).
 */
export async function changePassword(current, next) {
  changingPassword = true;
  pb.autoClearAuthStore(false); // anything sent with the old token in between must not log us out
  try {
    const user = await pb.collection(USERS).update(auth.user.id, { oldPassword: current, password: next, passwordConfirm: next });
    try {
      // without the old token, which is refused now
      await pb.collection(USERS).authWithPassword(user.name, next, { headers: { Authorization: '' } });
    } catch (e) {
      console.error('could not log back in', e);
      logout(); // the password did change: back to the login screen
    }
  } finally {
    pb.autoClearAuthStore(true);
    changingPassword = false;
  }
}

/** A PocketBase error as text, with what's wrong per field. labels: field → the name to show. */
export function errorText(err, labels = {}) {
  const text = err?.response?.message || err?.message || 'Failed';
  const fields = Object.entries(err?.response?.data || {});
  return fields.length ? `${text} — ${fields.map(([k, v]) => `${labels[k] || k}: ${v.message}`).join('; ')}` : text;
}
