/**
 * The stage's HELD word: a hand has the galaxy and is turning it.
 *
 * The cursor over the stage is the arbitration of the words the scene's layers
 * publish on the canvas (`cellCanvasCursor`): the Cell picker's hover, the
 * causal lens's, the network marks'. None of them said that the stage itself
 * was being held, so an orbit drag ran under the OS arrow from the first pixel
 * to the release, while the 276 px braid inside the card already closed its
 * hand when dragged (lane D, D4). This is the fourth word, and every writer of
 * the shared cursor reads it, so a hover that changes mid-drag cannot write
 * the hand back over a held stage.
 *
 * It is written on the CANVAS, because that is where the cursor a reader sees
 * is decided: three-stdlib's OrbitControls (the one drei wraps) listens for a
 * drag on the document and takes no pointer capture, so the element under the
 * pointer — the canvas — keeps answering for the cursor through the whole
 * drag. The host app writes it at the two moments it can see: the move that
 * turns a press into a drag, and the release (`App.tsx`).
 */
import { cellCanvasCursor } from '../derives/cellInteraction.derive';
import { peerNodeHovered } from './peerHoverWord';

/** Whether a hand is holding the stage, as the canvas says. */
export function stageHeld(canvas: HTMLElement): boolean {
  return canvas.dataset.stageHeld !== undefined;
}

/** Publish (or retract) the held word and resolve the shared cursor from every
 *  word on the canvas. Writes nothing when the canvas already says it; returns
 *  whether it wrote. */
export function applyStageHeld(canvas: HTMLElement, held: boolean): boolean {
  if (stageHeld(canvas) === held) return false;
  if (held) canvas.dataset.stageHeld = 'true';
  else delete canvas.dataset.stageHeld;
  canvas.style.cursor = cellCanvasCursor(
    canvas.dataset.cellPickerHover !== undefined,
    canvas.dataset.cellCausalNavigationHover !== undefined,
    peerNodeHovered(canvas),
    held,
  );
  return true;
}
