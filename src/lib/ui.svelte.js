import { isDM } from './auth.svelte.js';

const GRID_KEY = 'vititi-show-grid'; // remembered in this browser

function gridWasShown() {
  try { return localStorage.getItem(GRID_KEY) !== 'off'; } catch { return true; } // storage can be blocked
}

// Local-only UI state (not synced).
export const ui = $state({
  tool: 'select', // select | measure | ping | aoe | fog-reveal | fog-hide
  aoeShape: 'circle', // circle | half | quarter | cone | rect (saved as the drawing's shape)
  snap: false,
  showGrid: gridWasShown(), // everyone's own choice; change it with setShowGrid
  measureRule: 'euclid', // 5e | alt | euclid
  color: '#ff3b30',
  // what's selected with the Select tool: ids of tokens and drawings (several via marquee or
  // Shift+click), or one map image (DM; only ever on its own)
  selection: { tokens: [], drawings: [], images: [] },
  sidebarOpen: true,
  fullscreen: false, // hide every UI element, leaving only the map and the button to come back
  initiativeOpen: true,
  // touch screen present (phones, tablets): bigger handles, touch hints
  coarse: false,
});

export function setShowGrid(on) {
  ui.showGrid = on;
  try { localStorage.setItem(GRID_KEY, on ? 'on' : 'off'); } catch {}
}

// Touch tuning: how long to hold a token or area to add it to (or take it out of) the
// selection, and how far (px) a finger may wander before a press counts as a drag.
export const LONG_PRESS_MS = 500;
export const TOUCH_SLOP = 8;

if (typeof window !== 'undefined' && window.matchMedia) {
  const mq = window.matchMedia('(any-pointer: coarse)');
  ui.coarse = mq.matches;
  mq.addEventListener?.('change', (e) => (ui.coarse = e.matches));
}

export const TOOLS = [
  { id: 'select', label: 'Select / Move', dmOnly: false },
  { id: 'measure', label: 'Measure', dmOnly: false },
  { id: 'ping', label: 'Ping', dmOnly: false },
  { id: 'aoe', label: 'Area of Effect', dmOnly: false },
  { id: 'fog-reveal', label: 'Reveal Fog', dmOnly: true },
  { id: 'fog-hide', label: 'Hide Fog', dmOnly: true },
];

/** Reset per-user UI state so nothing (e.g. a DM-only tool) carries over to the next user. */
export function resetForUserChange() {
  ui.tool = 'select';
  clearSelection();
}

export function enforceToolAccess() {
  const tool = TOOLS.find((t) => t.id === ui.tool);
  if (tool?.dmOnly && !isDM()) ui.tool = 'select';
}

// ---------------- selection ----------------

/** Shift, Ctrl or Cmd held: add to / remove from the selection instead of replacing it. */
export const isAdditive = (e) => !!(e?.shiftKey || e?.ctrlKey || e?.metaKey);

export function selectOnly({ tokens = [], drawings = [], images = [] } = {}) {
  ui.selection = { tokens: [...tokens], drawings: [...drawings], images: [...images] };
}

export function clearSelection() {
  selectOnly();
}

export const isSelected = (kind, id) => ui.selection[kind].includes(id);

/** kind: 'tokens' | 'drawings' (map images are never toggled into a group) */
export function toggleSelected(kind, id) {
  ui.selection.images = []; // a map image is only ever selected alone
  const list = ui.selection[kind];
  const i = list.indexOf(id);
  if (i === -1) list.push(id);
  else list.splice(i, 1);
}

/** A click on an item: toggle it with a modifier key held, otherwise select just it. */
export function pick(kind, id, e) {
  if (isAdditive(e)) toggleSelected(kind, id);
  else selectOnly({ [kind]: [id] });
}
