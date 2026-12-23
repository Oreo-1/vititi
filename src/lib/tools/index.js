// The pointer tools, one module each. Table.svelte owns the camera and the layers; when you
// press on empty map it calls the current tool's down(ctx, e), which may start a drag by
// returning an action { move, end, cancel } (see shared.js for ctx and the action shape).
// Presses on tokens, areas, handles and map images go to the Select tool's own handlers.
import * as select from './select.js';
import * as measure from './measure.js';
import * as ping from './ping.js';
import * as aoe from './aoe.js';
import * as fog from './fog.js';

export { tokenDown, drawingDown, deleteSelected } from './select.js';
export { pingAt } from './ping.js';
export { handleDown } from './select-handles.js';
export { imageDown, imageHandleDown, lockImage, flipImage, removeImage } from './select-images.js';

/** ui.tool id → its module (both fog tools share one; it reads ui.tool for reveal / hide). */
export const pointerTools = {
  select,
  measure,
  ping,
  aoe,
  'fog-reveal': fog,
  'fog-hide': fog,
};
