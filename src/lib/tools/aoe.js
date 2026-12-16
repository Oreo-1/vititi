// Area of Effect tool: drag out a circle, half/quarter circle, cone or rectangle. On release it's
// saved, and the toolbar hands over to Select / Move with the new area selected.
import { ui, selectOnly } from '../ui.svelte.js';
import { createDrawing } from '../game.svelte.js';
import * as G from '../geometry.js';
import { snapFor, aoeEnd, report } from './shared.js';

/** @returns {import('./shared.js').ToolAction} */
export function down(ctx, e) {
  const s = snapFor(ctx.map, 'aoe', ctx.toWorld(e));
  // shape and colour are fixed for this drag
  ctx.preview = { kind: 'aoe', shape: ui.aoeShape, color: ui.color, x1: s.x, y1: s.y, x2: s.x, y2: s.y };
  const pv = ctx.preview;
  return {
    move(e) {
      const p = ctx.toWorld(e);
      // circles and cones snap their length; rectangles snap the dragged corner, like fog
      const q = G.isRect(pv) ? snapFor(ctx.map, 'aoe', p) : aoeEnd(ctx.map, pv.x1, pv.y1, p);
      pv.x2 = q.x;
      pv.y2 = q.y;
    },
    async end() {
      if (Math.hypot(pv.x2 - pv.x1, pv.y2 - pv.y1) < 2) return; // a click, not a drag
      try {
        const rec = await createDrawing({ shape: pv.shape, x1: pv.x1, y1: pv.y1, x2: pv.x2, y2: pv.y2, color: pv.color });
        // hand over to Select / Move with the new area selected, ready to adjust
        ui.tool = 'select';
        selectOnly({ drawings: [rec.id] });
      } catch (err) {
        report(err);
      }
    },
  };
}
