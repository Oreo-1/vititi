// Select / Move tool, part 2: dragging the handles of the selected area (AoE). A circle, half or
// quarter circle or cone has one handle at its edge (length and direction); a rectangle has
// four corners and a rotate knob.
import { beginDrawingDrag, endDrawingDrag, moveDrawingLocal, queueDrawingUpdate, game } from '../game.svelte.js';
import { ui } from '../ui.svelte.js';
import * as G from '../geometry.js';
import { dragging, snapFor, aoeEnd, snapLength, knobAngle } from './shared.js';

/** Press on one of the area's handles (h comes from DrawingHandles). */
export function handleDown(ctx, e, d, h) {
  if (e.button !== 0 || ctx.spaceDown) return null;
  e.stopPropagation();
  const edit = h.rotate ? { mode: 'rotate' } : G.isRect(d) ? { mode: 'corner', ax: h.ax, ay: h.ay } : { mode: 'radius' };
  beginDrawingDrag(d.id);
  const a = {
    id: d.id,
    orig: { x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, rotation: G.rotationOf(d) },
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
    ...edit,
  };
  return {
    move(e) {
      if (!dragging(a, e)) return;
      const next = edited(ctx.map, a, ctx.toWorld(e));
      const cur = game.drawings.find((x) => x.id === a.id);
      if (!next || !cur || Object.entries(next).every(([k, v]) => cur[k] === v)) return;
      moveDrawingLocal(a.id, next);
      queueDrawingUpdate(a.id, next); // live sync while dragging
    },
    end() {
      endDrawingDrag(a.id);
    },
    cancel() {
      moveDrawingLocal(a.id, a.orig);
      if (a.moved) queueDrawingUpdate(a.id, a.orig);
      endDrawingDrag(a.id);
    },
  };
}

// New coordinates for the area being edited, or null if the pointer would shrink it away.
function edited(map, a, p) {
  const { x1, y1, x2, y2, rotation: rot } = a.orig;
  const min = G.ftToPx(map, 1);
  if (a.mode === 'radius') {
    const q = aoeEnd(map, x1, y1, p);
    return Math.hypot(q.x - x1, q.y - y1) < min ? null : { x2: q.x, y2: q.y };
  }
  if (a.mode === 'rotate') return { rotation: knobAngle((x1 + x2) / 2, (y1 + y2) / 2, p) };
  // corner: the opposite corner (ax, ay) stays put. Work in the rectangle's own (unrotated) frame.
  const A = { x: a.ax, y: a.ay };
  const square = rot % 90 === 0; // its edges follow the grid, so the corner can snap to it
  const q = square ? snapFor(map, 'drawing', p) : p;
  let { x: w, y: h } = G.rotatePoint(q.x, q.y, A.x, A.y, -rot);
  w -= A.x;
  h -= A.y;
  if (!square && ui.snap) { w = snapLength(map, w); h = snapLength(map, h); } // otherwise snap its size to 5 ft steps
  if (Math.abs(w) < min || Math.abs(h) < min) return null;
  const Q = G.rotatePoint(A.x + w, A.y + h, A.x, A.y, rot); // dragged corner, back in world space
  const cx = (A.x + Q.x) / 2, cy = (A.y + Q.y) / 2;
  return { x1: cx - Math.abs(w) / 2, y1: cy - Math.abs(h) / 2, x2: cx + Math.abs(w) / 2, y2: cy + Math.abs(h) / 2 };
}
