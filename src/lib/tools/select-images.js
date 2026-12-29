// Select / Move tool, part 3: the map's images, GIFs and videos (DM). Pressing an unlocked image selects it on its
// own and drags it; its corner handles resize it and its blue knob turns it.
import {
  beginImageDrag, endImageDrag, queueImageUpdate, moveImageLocal,
  updateMapImage, deleteMapImage, fitMapToImages,
} from '../game.svelte.js';
import { ui, selectOnly, clearSelection } from '../ui.svelte.js';
import * as G from '../geometry.js';
import { dragging, knobAngle, report } from './shared.js';

export function imageDown(ctx, e, img) {
  if (e.button !== 0 || ui.tool !== 'select' || ctx.spaceDown || img.locked) return null;
  e.stopPropagation();
  selectOnly({ images: [img.id] });
  return editImage(ctx, e, img, { mode: 'move' });
}

/** Press on one of the image's handles (h comes from MediaHandles). */
export function imageHandleDown(ctx, e, img, h) {
  if (e.button !== 0 || ctx.spaceDown) return null;
  e.stopPropagation();
  return editImage(ctx, e, img, h.rotate ? { mode: 'rotate' } : { mode: 'corner', ax: h.ax, ay: h.ay });
}

export function lockImage(img) {
  clearSelection();
  updateMapImage(img.id, { locked: true }).catch(report);
}

/** Mirror the image left-right (axis 'x') or upside down ('y'), along its own sides. */
export function flipImage(img, axis) {
  const key = axis === 'y' ? 'flip_y' : 'flip_x';
  updateMapImage(img.id, { [key]: !img[key] }).catch(report);
}

export async function removeImage(img) {
  if (!confirm(`Delete "${img.name || 'Untitled'}" from this map?`)) return;
  clearSelection();
  await deleteMapImage(img.id).catch(report);
}

function editImage(ctx, e, img, edit) {
  beginImageDrag(img.id);
  const a = {
    id: img.id,
    mapId: img.map,
    start: ctx.toWorld(e),
    orig: { x: Number(img.x) || 0, y: Number(img.y) || 0, width: Number(img.width) || 1, height: Number(img.height) || 1, rotation: G.rotationOf(img) },
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
    ...edit,
  };
  const finish = () => {
    endImageDrag(a.id);
    if (a.moved) fitMapToImages(a.mapId).catch(report);
  };
  return {
    move(e) {
      if (!dragging(a, e)) return;
      const next = edited(ctx.map, a, ctx.toWorld(e), e.shiftKey);
      const cur = ctx.images.find((i) => i.id === a.id);
      if (!next || !cur || Object.entries(next).every(([k, v]) => cur[k] === v)) return;
      moveImageLocal(a.id, next);
      queueImageUpdate(a.id, next); // live sync while dragging
    },
    end: finish,
    cancel() {
      moveImageLocal(a.id, a.orig);
      if (a.moved) queueImageUpdate(a.id, a.orig);
      finish();
    },
  };
}

// How far to push something right (or down) so `v` isn't left of (above) the map's corner.
const pushIn = (v) => Math.max(0, Math.ceil(-v - 1e-6));

// The image's new place, size or angle for pointer p. It never goes left of or above the
// map's corner (as drawn, turned corners included), so the map only grows right and down.
// Resizing keeps the aspect ratio unless `free` (Shift); with snap on, the moved corner lands
// on the grid (only its x when the ratio is kept, the height follows), but only while the
// image is turned a whole number of right angles, as only then are its edges on the grid.
function edited(map, a, p, free) {
  const o = a.orig, rot = o.rotation;
  if (a.mode === 'rotate') {
    const rotation = knobAngle(o.x + o.width / 2, o.y + o.height / 2, p);
    // nudge it right / down if a turned corner would poke past the map's corner
    const b = G.imageBounds({ ...o, rotation });
    return { rotation, x: o.x + pushIn(b.minX), y: o.y + pushIn(b.minY) };
  }
  if (a.mode === 'move') {
    let x = o.x + p.x - a.start.x, y = o.y + p.y - a.start.y;
    if (ui.snap) {
      // the top-left of the image as drawn lands on a grid corner
      const b = G.imageBounds({ ...o, x, y });
      const s = G.snapCorner(map, b.minX, b.minY);
      x += s.x - b.minX;
      y += s.y - b.minY;
    }
    x = Math.round(x);
    y = Math.round(y);
    const b = G.imageBounds({ ...o, x, y });
    return { x: x + pushIn(b.minX), y: y + pushIn(b.minY) };
  }
  // corner: the opposite corner A = (ax, ay) stays put. Work in the image's own (unturned) frame.
  const A = { x: a.ax, y: a.ay };
  const square = rot % 90 === 0;
  const q = ui.snap && square ? G.snapCorner(map, p.x, p.y) : p;
  const L = G.rotatePoint(q.x, q.y, A.x, A.y, -rot);
  const sx = Math.sign(L.x - A.x) || 1, sy = Math.sign(L.y - A.y) || 1; // which way from the anchor
  // unturned, the map's corner limits the size exactly; turned, a size past it is refused below
  const maxW = rot === 0 && sx < 0 ? A.x : Infinity, maxH = rot === 0 && sy < 0 ? A.y : Infinity;
  const min = G.cellSize(map);
  let w = Math.abs(L.x - A.x), h = Math.abs(L.y - A.y);
  if (free) {
    w = Math.min(maxW, Math.max(min, w));
    h = Math.min(maxH, Math.max(min, h));
  } else {
    let k = ui.snap && square ? w / o.width : Math.max(w / o.width, h / o.height);
    k = Math.max(k, min / o.width, min / o.height);
    k = Math.min(k, maxW / o.width, maxH / o.height);
    w = o.width * k;
    h = o.height * k;
  }
  w = Math.round(w); // whole pixels are plenty for map art
  h = Math.round(h);
  const Q = G.rotatePoint(A.x + sx * w, A.y + sy * h, A.x, A.y, rot); // dragged corner, in world space
  const next = { x: Math.round((A.x + Q.x - w) / 2), y: Math.round((A.y + Q.y - h) / 2), width: w, height: h };
  if (rot !== 0) {
    const b = G.imageBounds({ ...next, rotation: rot });
    if (b.minX < -0.5 || b.minY < -0.5) return null;
  }
  return next;
}
