// Reveal Fog / Hide Fog tools (DM): drag a rectangle; on release it's revealed or covered.
import { ui } from '../ui.svelte.js';
import { addFogOp } from '../game.svelte.js';
import * as G from '../geometry.js';
import { snapFor, report } from './shared.js';

/** @returns {import('./shared.js').ToolAction | null} */
export function down(ctx, e) {
  if (!ctx.dm) return null;
  const mode = ui.tool === 'fog-hide' ? 'hide' : 'reveal';
  const s = snapFor(ctx.map, 'fog', ctx.toWorld(e));
  ctx.preview = { kind: 'fog', mode, x1: s.x, y1: s.y, x2: s.x, y2: s.y };
  const pv = ctx.preview;
  return {
    move(e) {
      const q = snapFor(ctx.map, 'fog', ctx.toWorld(e));
      pv.x2 = q.x;
      pv.y2 = q.y;
    },
    async end() {
      if (Math.hypot(pv.x2 - pv.x1, pv.y2 - pv.y1) < 2) return; // a click, not a drag
      await addFogOp(ctx.map, { type: mode, ...G.rectFromPoints(pv.x1, pv.y1, pv.x2, pv.y2) }).catch(report);
    },
  };
}
