// Helpers shared by the pointer tools (see index.js for how the tools fit together).
import { ui, TOUCH_SLOP } from '../ui.svelte.js';
import * as G from '../geometry.js';

/**
 * What Table.svelte hands every tool: read-only views of the table plus the live preview.
 * @typedef {object} ToolContext
 * @property {object|null} map         the map on screen
 * @property {boolean} dm              is the user the DM
 * @property {object} fog              the map's fog state
 * @property {object[]} visibleTokens  tokens this user can see
 * @property {object[]} images         the map's images, bottom to top
 * @property {object|null} selectedImage  the selected (unlocked) map image
 * @property {boolean} spaceDown       Space held (pans instead of using the tool)
 * @property {object|null} preview     the in-progress shape drawn on top (assign to show one)
 * @property {(e: PointerEvent) => {x: number, y: number}} toWorld  screen → map coordinates
 */

/**
 * What a tool returns when a press starts a drag. Table calls move() on every pointer move,
 * end() on release, and cancel() on Esc (end() is then skipped). Any of them may be left out.
 * @typedef {object} ToolAction
 * @property {(e: PointerEvent) => void} [move]
 * @property {() => void | Promise<void>} [end]
 * @property {() => void} [cancel]
 */

export const ROTATE_SNAP = 15; // degrees per step when Snap to grid is on

/**
 * Has the pointer moved far enough since the press (a.sx, a.sy) to count as a drag? Ignores the
 * tiny jitter of a plain click, so selecting never nudges or re-snaps anything. Sets a.moved.
 */
export function dragging(a, e) {
  const slop = e.pointerType === 'touch' ? TOUCH_SLOP : 3; // a fingertip wobbles more
  if (!a.moved && Math.hypot(e.clientX - a.sx, e.clientY - a.sy) < slop) return false;
  a.moved = true;
  return true;
}

/** Where point p snaps for this kind of drag (or p itself with snap off). */
export function snapFor(map, kind, p) {
  if (!ui.snap || !map) return p;
  if (kind === 'measure') return G.snapCenter(map, p.x, p.y);
  return G.snapCorner(map, p.x, p.y); // aoe origin, rectangle corners, fog, moving a drawing
}

/** AoE edge point for pointer p. With snap on, the radius snaps to 5 ft steps; the direction is kept. */
export function aoeEnd(map, ox, oy, p) {
  if (!ui.snap) return p;
  const dx = p.x - ox, dy = p.y - oy;
  const len = Math.hypot(dx, dy) || 1;
  const ft = Math.max(G.FT_PER_CELL, Math.round(G.pxToFt(map, len) / G.FT_PER_CELL) * G.FT_PER_CELL);
  const rpx = G.ftToPx(map, ft);
  return { x: ox + (dx / len) * rpx, y: oy + (dy / len) * rpx };
}

/** Snap a length in px to whole 5 ft steps, keeping its sign. */
export function snapLength(map, px) {
  const ft = Math.max(G.FT_PER_CELL, Math.round(G.pxToFt(map, Math.abs(px)) / G.FT_PER_CELL) * G.FT_PER_CELL);
  return Math.sign(px || 1) * G.ftToPx(map, ft);
}

/**
 * The angle (0–359°, clockwise, 0 = straight up) of pointer p around (cx, cy), in 15° steps
 * with snap on and whole degrees otherwise. Rotate knobs start straight up, at 0°.
 */
export function knobAngle(cx, cy, p) {
  const deg = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
  const step = ui.snap ? ROTATE_SNAP : 1;
  return (((Math.round(deg / step) * step) % 360) + 360) % 360;
}

export function report(err) {
  console.error(err);
  alert('Could not save: ' + (err?.message || err));
}
