// Measure tool: drag a ruler. Nothing is saved; it disappears on release.
import { snapFor } from './shared.js';

/** @returns {import('./shared.js').ToolAction} */
export function down(ctx, e) {
  const s = snapFor(ctx.map, 'measure', ctx.toWorld(e));
  ctx.preview = { kind: 'measure', x1: s.x, y1: s.y, x2: s.x, y2: s.y };
  const pv = ctx.preview;
  return {
    move(e) {
      const q = snapFor(ctx.map, 'measure', ctx.toWorld(e)); // cell centres with snap on
      pv.x2 = q.x;
      pv.y2 = q.y;
    },
  };
}
