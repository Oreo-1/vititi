// Ping tool: click or tap to point everyone at a spot. The P key does the same at the mouse
// pointer, from any tool (see onKeyDown in Table.svelte).
import { ui } from '../ui.svelte.js';
import { sendPing } from '../game.svelte.js';
import { report } from './shared.js';

/** Ping point p (map coordinates) in the toolbar's colour. */
export function pingAt(p) {
  sendPing({ x: p.x, y: p.y, color: ui.color }).catch(report);
}

/** @returns {import('./shared.js').ToolAction} */
export function down(ctx, e) {
  const p = ctx.toWorld(e);
  return { end: () => pingAt(p) }; // on release, so a pinch or Esc doesn't ping
}
