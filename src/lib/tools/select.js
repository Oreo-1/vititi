// Select / Move tool: the selection box, picking tokens and areas, dragging the selection, and
// Delete. Dragging an area's handles is in select-handles.js, map images in select-images.js.
import {
  game, canMoveToken, canEditDrawing, canDeleteDrawing, canEditMapImages,
  beginDrag, endDrag, moveTokenLocal, queueTokenUpdate,
  beginDrawingDrag, endDrawingDrag, moveDrawingLocal, queueDrawingUpdate,
  deleteDrawing, deleteToken,
} from '../game.svelte.js';
import { ui, selectOnly, clearSelection, toggleSelected, isSelected, isAdditive, LONG_PRESS_MS } from '../ui.svelte.js';
import * as G from '../geometry.js';
import { dragging, snapFor } from './shared.js';
import { removeImage } from './select-images.js';

// ---------- selection box ----------

/** Press on empty space: drag a selection box. A plain click just clears the selection. */
export function down(ctx, e) {
  const p = ctx.toWorld(e);
  const additive = isAdditive(e);
  if (!additive) clearSelection();
  ctx.preview = { kind: 'marquee', x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  const pv = ctx.preview;
  const a = { sx: e.clientX, sy: e.clientY, moved: false };
  return {
    move(e) {
      if (!dragging(a, e)) return;
      const q = ctx.toWorld(e);
      pv.x2 = q.x;
      pv.y2 = q.y;
    },
    end() {
      if (!a.moved) return; // a plain click: the selection was already cleared
      const hits = boxHits(ctx, pv);
      if (!additive) return selectOnly(hits);
      selectOnly({
        tokens: [...new Set([...ui.selection.tokens, ...hits.tokens])],
        drawings: [...new Set([...ui.selection.drawings, ...hits.drawings])],
      });
    },
  };
}

// Picks what you could drag: tokens by their centre, rectangles by their centre, other areas by their origin.
function boxHits(ctx, pv) {
  const r = G.rectFromPoints(pv.x1, pv.y1, pv.x2, pv.y2);
  const inside = (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const point = (d) => (G.isRect(d) ? [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2] : [d.x1, d.y1]);
  return {
    tokens: ctx.visibleTokens.filter((t) => canMoveToken(t) && inside(t.x, t.y)).map((t) => t.id),
    drawings: game.drawings.filter((d) => canEditDrawing(d) && inside(...point(d))).map((d) => d.id),
  };
}

// ---------- pressing a token or area ----------
// With Shift/Ctrl/Cmd it toggles the item in the selection. Otherwise it selects just that item,
// unless it's already selected: then the whole selection is dragged together.
// A finger works the same, but holding it still (long-press) stands in for Shift.

function press(ctx, e, kind, item, canMove, grab) {
  if (e.button !== 0 || ui.tool !== 'select' || ctx.spaceDown) return null; // let it bubble (pan / tools)
  e.stopPropagation();
  if (e.pointerType === 'touch') return touchPress(ctx, e, kind, item, canMove, grab);
  if (isAdditive(e)) {
    toggleSelected(kind, item.id);
    return null;
  }
  if (!isSelected(kind, item.id)) selectOnly({ [kind]: [item.id] });
  return canMove ? moveSelection(ctx, e, grab) : null;
}

// Touch: wait to see what the finger does. Moving drags (selecting the item first, like a click
// would); holding still for LONG_PRESS_MS adds it to or takes it out of the selection; lifting
// early is a tap, which selects it.
function touchPress(ctx, down, kind, item, canMove, grab) {
  const a = { sx: down.clientX, sy: down.clientY, moved: false };
  let drag = null; // the real drag, once the finger moves
  let held = false;
  const timer = setTimeout(() => {
    held = true;
    toggleSelected(kind, item.id);
    navigator.vibrate?.(30);
  }, LONG_PRESS_MS);
  return {
    move(e) {
      if (held) return;
      if (!drag) {
        if (!dragging(a, e)) return;
        clearTimeout(timer);
        if (!isSelected(kind, item.id)) selectOnly({ [kind]: [item.id] });
        if (!canMove) return (held = true); // selected, but nothing to drag
        drag = moveSelection(ctx, down, grab);
      }
      drag.move(e);
    },
    end() {
      clearTimeout(timer);
      if (drag) return drag.end();
      if (!held && !isSelected(kind, item.id)) selectOnly({ [kind]: [item.id] });
    },
    cancel() {
      clearTimeout(timer);
      drag?.cancel();
    },
  };
}

export function tokenDown(ctx, e, t) {
  return press(ctx, e, 'tokens', t, canMoveToken(t), { type: 'token', id: t.id });
}

export function drawingDown(ctx, e, d) {
  return press(ctx, e, 'drawings', d, canEditDrawing(d), { type: 'drawing', id: d.id });
}

// ---------- moving the selection ----------
// Everything selected that you may move goes along, by the same offset. With snap on, the
// grabbed item snaps (a token on release, an area while dragging) and the rest follow it.

// The point that snaps to the grid when moving an area: its origin, or the top-left of a
// rectangle's outline as drawn (so a rotated one still lines up).
function moveAnchor(d) {
  if (!G.isRect(d)) return { x: d.x1, y: d.y1 };
  const c = G.rectCorners(d);
  return { x: Math.min(...c.map((p) => p.x)), y: Math.min(...c.map((p) => p.y)) };
}

function moveSelection(ctx, e, grab) {
  const tokens = ctx.visibleTokens.filter((t) => isSelected('tokens', t.id) && canMoveToken(t));
  const drawings = game.drawings.filter((d) => isSelected('drawings', d.id) && canEditDrawing(d));
  for (const t of tokens) beginDrag(t.id);
  for (const d of drawings) beginDrawingDrag(d.id);
  const a = {
    start: ctx.toWorld(e),
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
    raw: { dx: 0, dy: 0 },
    last: { dx: 0, dy: 0 },
    tokens: tokens.map((t) => ({ id: t.id, x: t.x, y: t.y, size: Number(t.size) || 1 })),
    drawings: drawings.map((d) => ({ id: d.id, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, anchor: moveAnchor(d) })),
  };

  // the offset to apply, after snapping the grabbed item
  function delta(final) {
    const { dx, dy } = a.raw;
    if (!ui.snap) return { dx, dy };
    if (grab.type === 'drawing') {
      const g = a.drawings.find((o) => o.id === grab.id);
      const s = snapFor(ctx.map, 'drawing', { x: g.anchor.x + dx, y: g.anchor.y + dy });
      return { dx: s.x - g.anchor.x, dy: s.y - g.anchor.y };
    }
    if (!final) return { dx, dy };
    const g = a.tokens.find((o) => o.id === grab.id);
    const s = G.snapToken(ctx.map, g.x + dx, g.y + dy, g.size);
    return { dx: s.x - g.x, dy: s.y - g.y };
  }

  function apply({ dx, dy }, final) {
    for (const o of a.tokens) {
      let x = o.x + dx, y = o.y + dy;
      // players can't enter the fog: that token goes back to where the drag started
      if (final && !ctx.dm && G.isFogged(ctx.map, ctx.fog, x, y)) {
        x = o.x;
        y = o.y;
      }
      moveTokenLocal(o.id, x, y);
      queueTokenUpdate(o.id, { x, y }); // live sync while dragging
    }
    for (const o of a.drawings) {
      const c = { x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
      moveDrawingLocal(o.id, c);
      queueDrawingUpdate(o.id, c);
    }
  }

  function finish() {
    for (const o of a.tokens) endDrag(o.id);
    for (const o of a.drawings) endDrawingDrag(o.id);
  }

  return {
    move(e) {
      if (!dragging(a, e)) return;
      const p = ctx.toWorld(e);
      a.raw = { dx: p.x - a.start.x, dy: p.y - a.start.y };
      const d = delta(false);
      if (grab.type === 'token') {
        // ruler: how far the grabbed token has moved
        const g = a.tokens.find((o) => o.id === grab.id);
        ctx.preview = { kind: 'measure', x1: g.x, y1: g.y, x2: g.x + d.dx, y2: g.y + d.dy };
      }
      if (d.dx === a.last.dx && d.dy === a.last.dy) return;
      a.last = d;
      apply(d, false);
    },
    end() {
      if (a.moved) apply(delta(true), true);
      finish();
    },
    cancel() {
      if (a.moved) apply({ dx: 0, dy: 0 }, false);
      finish();
    },
  };
}

// ---------- Delete ----------

/** Delete / Backspace: removes the selected map image, or the selected areas and (DM) tokens. */
export async function deleteSelected(ctx) {
  if (ctx.selectedImage && canEditMapImages()) return removeImage(ctx.selectedImage);
  const drawings = game.drawings.filter((d) => isSelected('drawings', d.id) && canDeleteDrawing(d));
  const tokens = ctx.dm ? game.tokens.filter((t) => isSelected('tokens', t.id)) : [];
  if (!drawings.length && !tokens.length) return;
  // areas go without asking; deleting tokens is confirmed
  if (tokens.length) {
    const what = tokens.length === 1 ? `token "${tokens[0].name}"` : `${tokens.length} tokens`;
    const extra = drawings.length ? ` and ${drawings.length} area${drawings.length === 1 ? '' : 's'}` : '';
    if (!confirm(`Delete ${what}${extra}?`)) return;
  }
  clearSelection();
  try {
    await Promise.all([...drawings.map((d) => deleteDrawing(d.id)), ...tokens.map((t) => deleteToken(t.id))]);
  } catch (err) {
    alert('Could not delete: ' + (err?.message || err));
  }
}
