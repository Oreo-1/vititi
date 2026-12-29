// Central client-side state + PocketBase realtime sync.
import { pb, fileUrl } from './pb.js';
import { auth, isDM, displayName, checkLogin, USERS } from './auth.svelte.js';
import { cellSize, imageBounds } from './geometry.js';
import { readMediaSize, checkMedia } from './media.js';

export const game = $state({
  maps: [],
  mapImages: [], // the pictures every map is made of, all maps (positions in world px)
  tokens: [], // tokens on the map currently being viewed
  drawings: [], // AoE shapes (circles and rectangles) on the viewed map
  pings: [], // map pings on screen right now, whichever map they're on (they fade after PING_MS)
  state: null, // the single "game" record { active_map }
  players: [], // player accounts, A–Z (for assigning tokens, and naming who can move one)
  dms: [], // DM accounts (for naming who pinged)
  viewMapId: '', // map this client is looking at (players: always the active map)
  ready: false,
  error: '',
});

export const currentMap = () => game.maps.find((m) => m.id === game.viewMapId) || null;

/** A map's images, bottom to top. */
export const mapImagesOf = (mapId) =>
  game.mapImages.filter((i) => i.map === mapId).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

// A–Z, ignoring case and with numbers in order ("Goblin 2" before "Goblin 10").
// Same names keep their existing order, since sort is stable.
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const sortByName = (tokens) => [...tokens].sort((a, b) => byName.compare(a.name || '', b.name || ''));

let unsubs = [];
let syncGen = 0; // bumped by stopSync, so a reload still in flight for the last user is dropped

// ---------------- lifecycle ----------------

export async function startSync() {
  game.ready = false;
  game.error = '';
  try {
    if (!(await checkLogin())) return; // back at the login screen
    game.maps = await pb.collection('maps').getFullList({ sort: 'created' });
    game.mapImages = await pb.collection('map_images').getFullList({ sort: 'order,created' });
    game.state = await loadOrCreateGameState();

    unsubs.push(await pb.collection('maps').subscribe('*', onMapEvent));
    unsubs.push(await pb.collection('map_images').subscribe('*', onMapImageEvent));
    unsubs.push(await pb.collection('game').subscribe('*', onGameEvent));
    unsubs.push(await pb.collection('tokens').subscribe('*', onTokenEvent));
    unsubs.push(await pb.collection('drawings').subscribe('*', onDrawingEvent));
    unsubs.push(await pb.collection('pings').subscribe('*', onPingEvent));
    await loadPlayers();
    watchConnection();

    // Players only ever see the active map; the DM falls back to the first map.
    const active = game.state?.active_map || '';
    await setViewMap(isDM() ? active || game.maps[0]?.id || '' : active);
    game.ready = true;
  } catch (e) {
    console.error(e);
    game.error = e?.message || String(e);
  }
}

export async function stopSync() {
  syncGen++;
  for (const u of unsubs) {
    try { await u(); } catch {}
  }
  unsubs = [];
  game.maps = [];
  game.mapImages = [];
  game.tokens = [];
  game.drawings = [];
  game.pings = [];
  game.state = null;
  game.players = [];
  game.dms = [];
  game.viewMapId = '';
  game.ready = false;
}

// ---------------- resync after a dropped connection ----------------
// Realtime events sent while the connection was down (a phone locked for a minute, wifi
// dropping) are lost for good: the SDK reconnects and resubscribes, but doesn't replay them.

const RESYNC_AFTER_HIDDEN_MS = 5000; // tab hidden / screen locked at least this long: reload on return

function watchConnection() {
  // every (re)connect gets a new clientId; a different one than ours means we were cut off
  let clientId = pb.realtime.clientId;
  pb.realtime.subscribe('PB_CONNECT', (e) => {
    const fresh = e?.clientId && e.clientId !== clientId;
    clientId = e?.clientId || clientId;
    if (fresh) resync();
  }).then((u) => unsubs.push(u), (e) => console.error('could not watch the connection', e));

  // Backups for when the browser froze the page without the connection visibly dropping
  // (a phone's lock screen), or the device went offline and back.
  let hiddenAt = 0;
  const onVisibility = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= RESYNC_AFTER_HIDDEN_MS) resync();
  };
  const onOnline = () => resync();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  unsubs.push(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', onOnline);
  });
}

// Replace a list with the server's copy, but keep what this browser is dragging right now.
function fresh(server, local, isBusy) {
  return server.map((r) => (isBusy(r.id) ? local.find((l) => l.id === r.id) || r : r));
}

let resyncing = null; // the reload in progress
let resyncAgain = false; // asked for again while it ran

/** Reload maps, images, game state, players and the viewed map's tokens and areas. */
export async function resync() {
  if (!auth.user || !game.ready) return; // nothing loaded yet: startSync does it
  if (resyncing) {
    resyncAgain = true;
    return resyncing;
  }
  resyncing = (async () => {
    const gen = syncGen;
    const stale = () => gen !== syncGen; // logged out (or in as someone else) meanwhile
    do {
      resyncAgain = false;
      try {
        if (!(await checkLogin()) || stale()) break;
        const [maps, images, state] = await Promise.all([
          pb.collection('maps').getFullList({ sort: 'created' }),
          pb.collection('map_images').getFullList({ sort: 'order,created' }),
          loadOrCreateGameState(),
        ]);
        if (stale()) break;
        game.maps = maps;
        game.mapImages = fresh(images, game.mapImages, imageUpdates.isBusy);
        if (state) {
          if (initiativePending > 0 && game.state) state.initiative = game.state.initiative;
          game.state = state;
        }
        try {
          setUsers(await pb.collection(USERS).getFullList());
        } catch {}

        // players follow the active map; the DM stays put unless their map is gone
        let view = game.viewMapId;
        if (!isDM()) view = game.state?.active_map || '';
        else if (!maps.some((m) => m.id === view)) view = game.state?.active_map || maps[0]?.id || '';
        game.viewMapId = view;
        if (!view) {
          game.tokens = [];
          game.drawings = [];
        } else {
          const [tokens, drawings] = await Promise.all([
            pb.collection('tokens').getFullList({ filter: pb.filter('map = {:m}', { m: view }), sort: 'created' }),
            pb.collection('drawings').getFullList({ filter: pb.filter('map = {:m}', { m: view }), sort: 'created' }),
          ]);
          if (!stale() && game.viewMapId === view) {
            game.tokens = fresh(tokens, game.tokens, tokenUpdates.isBusy);
            game.drawings = fresh(drawings, game.drawings, drawingUpdates.isBusy);
          }
        }
        game.error = '';
      } catch (e) {
        console.error('resync failed', e); // the next reconnect / return to the tab tries again
      }
    } while (resyncAgain);
    resyncing = null;
  })();
  return resyncing;
}

async function loadOrCreateGameState() {
  const list = await pb.collection('game').getList(1, 1, { sort: 'created' });
  if (list.items.length) return list.items[0];
  if (isDM()) return await pb.collection('game').create({ active_map: game.maps[0]?.id || null });
  return null;
}

export async function setViewMap(mapId) {
  game.viewMapId = mapId || '';
  if (!mapId) {
    game.tokens = [];
    game.drawings = [];
    return;
  }
  const [tokens, drawings] = await Promise.all([
    pb.collection('tokens').getFullList({ filter: pb.filter('map = {:m}', { m: mapId }), sort: 'created' }),
    pb.collection('drawings').getFullList({ filter: pb.filter('map = {:m}', { m: mapId }), sort: 'created' }),
  ]);
  if (game.viewMapId !== mapId) return; // user switched again meanwhile
  game.tokens = tokens;
  game.drawings = drawings;
}

// ---------------- realtime handlers ----------------

function upsert(list, record) {
  const i = list.findIndex((r) => r.id === record.id);
  if (i === -1) list.push(record);
  else list[i] = record;
}
function remove(list, id) {
  const i = list.findIndex((r) => r.id === id);
  if (i !== -1) list.splice(i, 1);
}

function onMapEvent({ action, record }) {
  if (action === 'delete') {
    remove(game.maps, record.id);
    if (game.viewMapId === record.id) setViewMap(isDM() ? game.maps[0]?.id || '' : '');
  } else upsert(game.maps, record);
}

function onMapImageEvent({ action, record }) {
  if (action === 'delete') return remove(game.mapImages, record.id);
  if (imageUpdates.isBusy(record.id)) return; // we're dragging it locally; ignore our own echoes
  upsert(game.mapImages, record);
}

function onGameEvent({ action, record }) {
  if (action === 'delete') return;
  // our own initiative changes are still on their way; don't let an older echo undo them
  if (initiativePending > 0 && game.state) record = { ...record, initiative: game.state.initiative };
  const prevActive = game.state?.active_map;
  game.state = record;
  // Players always follow the active map. The DM keeps whatever they're looking at.
  if (!isDM() && record.active_map !== prevActive) setViewMap(record.active_map);
}

// Player accounts: the DM assigns tokens to them, and players see who can move a token.
// Not essential: if this fails the table still loads, just without the names.
async function loadPlayers() {
  try {
    setUsers(await pb.collection(USERS).getFullList());
    unsubs.push(await pb.collection(USERS).subscribe('*', onUserEvent));
  } catch (e) {
    console.error('could not load the player list', e);
  }
}

// new registrations, renames, and promotions to DM (which leave the player list)
function onUserEvent({ action, record }) {
  const others = [...game.players, ...game.dms].filter((u) => u.id !== record.id);
  setUsers(action === 'delete' ? others : [...others, record]);
}

function setUsers(users) {
  game.players = users.filter((u) => u.role === 'player').sort((a, b) => byName.compare(displayName(a), displayName(b)));
  game.dms = users.filter((u) => u.role === 'dm');
}

/** An account by id. The lists are kept up to date live, so they come before our own login's copy. */
export const findUser = (id) => [...game.players, ...game.dms, auth.user].find((u) => u?.id === id);

function onTokenEvent({ action, record }) {
  // a deleted token leaves the turn order (events arrive for every map, so this covers them all)
  if (action === 'delete' && isDM() && initiativeOrder().some((e) => e.token === record.id)) {
    removeFromInitiative(record.id).catch((e) => console.error('initiative update failed', e));
  }
  if (action === 'delete' || record.map !== game.viewMapId) {
    remove(game.tokens, record.id);
    return;
  }
  if (tokenUpdates.isBusy(record.id)) return; // we're dragging it locally; ignore our own echoes
  upsert(game.tokens, record);
}

function onDrawingEvent({ action, record }) {
  if (action === 'delete' || record.map !== game.viewMapId) {
    remove(game.drawings, record.id);
    return;
  }
  if (drawingUpdates.isBusy(record.id)) return; // we're dragging it locally; ignore our own echoes
  upsert(game.drawings, record);
}

// Every change is a new ping; each screen removes it by itself after PING_MS.
function onPingEvent({ action, record }) {
  if (action !== 'delete') showPing(record);
}

// ---------------- live drag updates (ordered, coalesced) ----------------
// Only one request per record is in flight at a time; newer values overwrite
// queued ones. This keeps updates ordered and naturally throttles to network speed.

// `list` is where the records live locally, and `shows` whether a record belongs there.
function createUpdateQueue(collection, list = () => game[collection], shows = (r) => r.map === game.viewMapId) {
  const pending = new Map();
  const inflight = new Set();
  const dragging = new Set();
  const failed = new Set();

  const isBusy = (id) => dragging.has(id) || pending.has(id) || inflight.has(id);

  async function flush(id) {
    if (inflight.has(id) || !pending.has(id)) return;
    const data = pending.get(id);
    pending.delete(id);
    inflight.add(id);
    try {
      await pb.collection(collection).update(id, data);
    } catch (e) {
      console.error(`${collection} update failed`, e);
      failed.add(id);
    } finally {
      inflight.delete(id);
      flush(id);
      settle(id);
    }
  }

  // A rejected update leaves the local copy wrong, so reload the real record once things are idle.
  async function settle(id) {
    if (isBusy(id) || !failed.delete(id)) return;
    try {
      const record = await pb.collection(collection).getOne(id);
      if (shows(record)) upsert(list(), record);
    } catch {
      // deleted meanwhile; the realtime event removes it
    }
  }

  return {
    isBusy,
    begin(id) { dragging.add(id); },
    end(id) { dragging.delete(id); settle(id); },
    queue(id, data) {
      pending.set(id, { ...(pending.get(id) || {}), ...data });
      flush(id);
    },
  };
}

const tokenUpdates = createUpdateQueue('tokens');
const drawingUpdates = createUpdateQueue('drawings');
const imageUpdates = createUpdateQueue('map_images', () => game.mapImages, () => true);

export const beginDrag = tokenUpdates.begin;
export const endDrag = tokenUpdates.end;
export const queueTokenUpdate = tokenUpdates.queue;
// true while this browser is moving the token (its position is local, not from the server)
export const isDraggingToken = tokenUpdates.isBusy;

export function moveTokenLocal(id, x, y) {
  const t = game.tokens.find((t) => t.id === id);
  if (t) { t.x = x; t.y = y; }
}

export const beginDrawingDrag = drawingUpdates.begin;
export const endDrawingDrag = drawingUpdates.end;
export const queueDrawingUpdate = drawingUpdates.queue;
// true while this browser is editing the drawing (its shape is local, not from the server)
export const isDraggingDrawing = drawingUpdates.isBusy;

export function moveDrawingLocal(id, coords) {
  const d = game.drawings.find((d) => d.id === id);
  if (d) Object.assign(d, coords);
}

export const beginImageDrag = imageUpdates.begin;
export const endImageDrag = imageUpdates.end;
export const queueImageUpdate = imageUpdates.queue;
// true while this browser is moving or resizing the map image
export const isDraggingImage = imageUpdates.isBusy;

export function moveImageLocal(id, data) {
  const img = game.mapImages.find((i) => i.id === id);
  if (img) Object.assign(img, data);
}

// ---------------- permissions ----------------

export function canMoveToken(token) {
  if (!auth.user) return false;
  if (isDM()) return true;
  if (token.hidden) return false;
  // only the DM by default; players when they're assigned, or when anyone may move it
  return !!token.anyone_can_move || (token.owners || []).includes(auth.user.id);
}

// Renaming and replacing the image: the DM, and the players assigned to the token
// ("Anyone can move" doesn't extend to this).
export function canRestyleToken(token) {
  if (!auth.user) return false;
  if (isDM()) return true;
  return !token.hidden && (token.owners || []).includes(auth.user.id);
}

export function canEditDrawing(d) {
  return isDM() || d.author === auth.user?.id;
}

export const canDeleteDrawing = canEditDrawing;

export const canEditMapImages = () => isDM();

// ---------------- CRUD helpers ----------------

export const NEW_MAP_SIZE = 1000; // px, for a side left blank

/**
 * Makes an empty map and shows it to the DM, ready for its images. The size is kept as the map's
 * minimum, so a smaller image doesn't shrink it.
 */
export async function createMap({ name, width, height }) {
  const w = Math.round(Number(width) || 0) || NEW_MAP_SIZE;
  const h = Math.round(Number(height) || 0) || NEW_MAP_SIZE;
  const rec = await pb.collection('maps').create({
    name,
    width: w,
    height: h,
    min_width: w,
    min_height: h,
    grid_type: 'square',
    grid_size: 70,
    grid_offset_x: 0,
    grid_offset_y: 0,
    fog: { enabled: false, ops: [] },
  });
  upsert(game.maps, rec);
  await setViewMap(rec.id);
  if (!game.state?.active_map) await setActiveMap(rec.id);
  return rec;
}

// ---------------- map images ("Map Assets" in the app) ----------------
// A map is made of one or more images, GIFs and videos, each placed, sized and stacked by the DM. The map's
// width and height follow them: from the top-left corner to the furthest image edge.

/** Adds an image, GIF or video in the map's corner, on top of its others, at its own pixel size. */
export async function addMapImage(mapId, file) {
  const { width, height } = await readMediaSize(file);
  const order = Math.max(0, ...mapImagesOf(mapId).map((i) => Number(i.order) || 0)) + 1;
  const fd = new FormData();
  fd.append('map', mapId);
  fd.append('image', file);
  fd.append('name', file.name.replace(/\.[^.]+$/, ''));
  fd.append('x', 0);
  fd.append('y', 0);
  fd.append('width', width);
  fd.append('height', height);
  fd.append('locked', false);
  fd.append('order', order);
  const rec = await pb.collection('map_images').create(fd);
  upsert(game.mapImages, rec);
  await fitMapToImages(mapId);
  return rec;
}

export async function updateMapImage(id, data) {
  moveImageLocal(id, data); // optimistic
  return pb.collection('map_images').update(id, data);
}

export async function deleteMapImage(id) {
  const img = game.mapImages.find((i) => i.id === id);
  remove(game.mapImages, id);
  await pb.collection('map_images').delete(id);
  if (img) await fitMapToImages(img.map);
}

/** Moves an image one step up (dir = 1) or down (dir = -1) the stack. */
export async function moveMapImageOrder(id, dir) {
  const img = game.mapImages.find((i) => i.id === id);
  if (!img) return;
  const list = mapImagesOf(img.map);
  const i = list.indexOf(img), j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  // number them 1, 2, 3… again, saving only the ones that changed
  await Promise.all(list.map((m, k) => (Number(m.order) === k + 1 ? null : updateMapImage(m.id, { order: k + 1 }))));
}

/**
 * Makes the map just big enough for its images (rotated corners included), but never smaller
 * than its minimum size. A map with neither images nor a minimum keeps its size.
 */
export async function fitMapToImages(mapId) {
  const imgs = mapImagesOf(mapId);
  const map = game.maps.find((m) => m.id === mapId);
  if (!isDM() || !map) return;
  const minW = Number(map.min_width) || 0, minH = Number(map.min_height) || 0;
  if (!imgs.length && !minW && !minH) return;
  const boxes = imgs.map(imageBounds);
  // (an axis with nothing to fit, e.g. only a minimum height set, keeps its size)
  const width = Math.ceil(Math.max(minW, ...boxes.map((b) => b.maxX))) || map.width;
  const height = Math.ceil(Math.max(minH, ...boxes.map((b) => b.maxY))) || map.height;
  if (width === map.width && height === map.height) return;
  Object.assign(map, { width, height }); // optimistic, so the grid and fog follow at once
  await updateMap(mapId, { width, height });
}

/** The map's minimum size in px (0 = none); it still grows past it to fit its images. */
export async function setMapMinSize(mapId, w, h) {
  const map = game.maps.find((m) => m.id === mapId);
  if (!map) return;
  const data = { min_width: Math.max(0, Math.round(Number(w) || 0)), min_height: Math.max(0, Math.round(Number(h) || 0)) };
  Object.assign(map, data); // optimistic
  await updateMap(mapId, data);
  await fitMapToImages(mapId);
}

export async function updateMap(id, data) {
  return pb.collection('maps').update(id, data);
}

export async function deleteMap(id) {
  if (game.state?.active_map === id) {
    const other = game.maps.find((m) => m.id !== id);
    await setActiveMap(other?.id || null);
  }
  await pb.collection('maps').delete(id);
}

/** "Set active": the map every player is on. */
export async function setActiveMap(mapId) {
  if (!game.state) game.state = await pb.collection('game').create({ active_map: mapId });
  else game.state = await pb.collection('game').update(game.state.id, { active_map: mapId });
}

export async function createToken({ name, file, x, y, size = 1, hidden = false, anyone_can_move = false, deceased = false, play_once = false, crop = null, owners = [], mapId }) {
  if (file) await checkMedia(file);
  const fd = new FormData();
  fd.append('map', mapId || game.viewMapId);
  fd.append('name', name || 'Token');
  if (file) fd.append('image', file);
  fd.append('x', x);
  fd.append('y', y);
  fd.append('size', size);
  fd.append('hidden', hidden);
  fd.append('anyone_can_move', anyone_can_move);
  fd.append('deceased', deceased);
  fd.append('play_once', play_once);
  if (crop) fd.append('crop', JSON.stringify(crop));
  for (const id of owners) fd.append('owners', id);
  return pb.collection('tokens').create(fd);
}

// clone needs its own copy of the image.
async function downloadTokenImage(token) {
  const res = await fetch(fileUrl(token, token.image));
  if (!res.ok) throw new Error(`Could not copy the token image (HTTP ${res.status})`);
  const blob = await res.blob();
  // Drop the random suffix PocketBase added, or it would pile up with every clone of a clone.
  const name = token.image.replace(/_[a-z0-9]{10}(\.[^.]*)?$/i, '$1');
  return new File([blob], name, { type: blob.type });
}

// copy a token to the side of the original, moving by whole cells
export async function cloneToken(token) {
  const map = game.maps.find((m) => m.id === token.map);
  const offset = Math.ceil(Number(token.size) || 1) * cellSize(map);
  const fitsRight = token.x + offset <= (map?.width || 1000);
  return createToken({
    name: token.name,
    file: token.image ? await downloadTokenImage(token) : undefined,
    x: fitsRight ? token.x + offset : token.x - offset,
    y: token.y,
    size: token.size,
    hidden: token.hidden,
    anyone_can_move: !!token.anyone_can_move,
    deceased: token.deceased,
    play_once: !!token.play_once,
    crop: token.crop,
    owners: token.owners || [],
    mapId: token.map,
  });
}

export async function updateToken(id, data) {
  return pb.collection('tokens').update(id, data);
}

export async function replaceTokenImage(id, file) {
  await checkMedia(file);
  const fd = new FormData();
  fd.append('image', file);
  fd.append('crop', 'null'); // it was for the old picture
  return updateToken(id, fd);
}

export async function deleteToken(id) {
  return pb.collection('tokens').delete(id);
}

export async function createDrawing(d) {
  return pb.collection('drawings').create({ ...d, map: game.viewMapId, author: auth.user.id });
}

export async function updateDrawing(id, data) {
  return pb.collection('drawings').update(id, data);
}

/**
 * Recolours drawings (AoEs). With save off it only previews the colour on this screen, e.g.
 * while the colour picker is being dragged; with save on it stores it for everyone.
 */
export async function recolorDrawings(list, color, save = true) {
  for (const d of list) moveDrawingLocal(d.id, { color });
  if (save) await Promise.all(list.map((d) => updateDrawing(d.id, { color })));
}

export async function deleteDrawing(id) {
  return pb.collection('drawings').delete(id);
}

export async function clearDrawings({ onlyMine }) {
  const targets = game.drawings.filter((d) => !onlyMine || d.author === auth.user?.id).filter(canDeleteDrawing);
  await Promise.all(targets.map((d) => pb.collection('drawings').delete(d.id)));
}

// ---------------- map pings ----------------
// Everyone has one ping record, with the same id as their account, that moves with every ping:
// that change is what reaches everyone. Records are never loaded, so what's in the database is
// just the last ping, and only a new one shows.

const PING_MS = 4000; // how long a ping shows
const seenPings = new Set(); // our own come back twice: as the reply and as a realtime event

/** Tells one ping from the next, since a person's pings all have the same id. */
export const pingKey = (ping) => `${ping.id} ${ping.updated}`;

function showPing(ping) {
  const key = pingKey(ping);
  if (seenPings.has(key)) return;
  seenPings.add(key);
  // one per person: a new ping replaces their last
  game.pings = [...game.pings.filter((p) => p.author !== ping.author), ping];
  setTimeout(() => {
    game.pings = game.pings.filter((p) => pingKey(p) !== key);
  }, PING_MS);
}

/** Point everyone on the viewed map at a spot (map coordinates). */
export async function sendPing({ x, y, color }) {
  showPing(await savePing(auth.user.id, { x, y, color, map: game.viewMapId }));
}

async function savePing(id, data) {
  const pings = pb.collection('pings');
  try {
    return await pings.update(id, data);
  } catch (e) {
    if (e?.status !== 404) throw e;
  }
  // no record yet: their first ping, or the map their last one was on has been deleted
  try {
    return await pings.create({ ...data, id, author: id });
  } catch (e) {
    // another device of theirs may have just made it
    return pings.update(id, data).catch(() => { throw e; });
  }
}

/** Who sent a ping: "Ana", or "Bob (DM)". */
export function pingName(ping) {
  const user = findUser(ping.author);
  if (!user) return '?'; // the account list couldn't be loaded
  return user.role === 'dm' ? `${displayName(user)} (DM)` : displayName(user);
}

// ---------------- initiative (turn order) ----------------
// Stored on the game record as [{ token, name }]. Index 0 is acting now. `name` is a
// snapshot for when the token isn't loaded (DM viewing another map, or it was deleted).

let initiativePending = 0;

export function initiativeOrder() {
  const list = game.state?.initiative;
  return Array.isArray(list) ? list.filter((e) => e && e.token) : [];
}

export async function setInitiative(order) {
  if (!game.state) game.state = await pb.collection('game').create({ active_map: game.viewMapId || null });
  game.state.initiative = order; // optimistic
  initiativePending++;
  try {
    await pb.collection('game').update(game.state.id, { initiative: order });
  } catch (e) {
    // the local order is now wrong; reload the real one before reporting the error
    try { game.state = await pb.collection('game').getOne(game.state.id); } catch {}
    throw e;
  } finally {
    initiativePending--;
  }
}

export function addToInitiative(tokens) {
  const order = initiativeOrder();
  const fresh = tokens.filter((t) => !order.some((e) => e.token === t.id)).map((t) => ({ token: t.id, name: t.name || '' }));
  return fresh.length ? setInitiative([...order, ...fresh]) : Promise.resolve();
}

export function removeFromInitiative(tokenId) {
  return setInitiative(initiativeOrder().filter((e) => e.token !== tokenId));
}

/** The current actor goes to the back of the queue. */
export function nextTurn() {
  const [first, ...rest] = initiativeOrder();
  return first ? setInitiative([...rest, first]) : Promise.resolve();
}

export function moveInitiative(from, to) {
  const order = initiativeOrder();
  if (from === to || !order[from]) return Promise.resolve();
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  return setInitiative(order);
}

export function clearInitiative() {
  return setInitiative([]);
}

// ---------------- fog of war ----------------

export function fogOf(map) {
  const f = map?.fog;
  return { enabled: !!f?.enabled, ops: Array.isArray(f?.ops) ? f.ops : [] };
}

export async function setFog(map, fog) {
  map.fog = fog; // optimistic
  await pb.collection('maps').update(map.id, { fog });
}

export async function addFogOp(map, op) {
  const f = fogOf(map);
  await setFog(map, { ...f, ops: [...f.ops, op] });
}
