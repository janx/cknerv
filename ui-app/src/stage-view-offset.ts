import { HUD_MOTION, type HudHole, type PhoneSheetBox } from '@cknerv/ui';

/**
 * WHERE THE STAGE'S PICTURE STANDS, as the projection's view offset — the `x`
 * and `y` handed to `PerspectiveCamera.setViewOffset(W, H, x, y, W, H)`.
 *
 * The full view and the window onto it are the same size (O-11), so this is a
 * pure SHIFT of the picture: the projection's scale terms are untouched (every
 * point sprite reads `projectionMatrix[1][1]` for its size), and the camera's
 * pose, its orbit target and its "owned" latch are not part of it at all — a
 * view offset is not a pose (D-7). Positive `x` slides the picture left,
 * positive `y` lifts it.
 *
 * Picking and every anchor read the same projection (`Vector3.project`,
 * `Raycaster.setFromCamera`, the cell pick index's own projection), so what a
 * finger lands on is what the shifted picture shows there.
 */
export interface StageViewOffset {
  x: number;
  y: number;
}

export const NO_STAGE_VIEW_OFFSET: StageViewOffset = Object.freeze({ x: 0, y: 0 });

/** A band of the stage, in the canvas's coordinates. */
export interface StageBand {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * THE BAND A PHONE'S SHEET LEAVES: the fitted hole — the stage between the bar
 * and the tabs (`useHudCameraFrame`) — less what the sheet covers of it, along
 * the one axis it docks on. Under the stage in portrait it is
 * `[hole.top, sheet.top]`; beside it on its side `[hole.left, sheet.left]`. A
 * sheet's edge outside the hole is held to it, so the band is never inverted.
 *
 * The one band every reader of "where the stage still shows" takes its place
 * from: the picture slides into it (`stageViewOffset`), and the stage's notice
 * stands in it (`StageNotice`). No sheet is the whole hole.
 *
 * Everything is in the canvas's coordinates — the frame's, and the sheet box's
 * (`PhoneSheetBox`).
 */
export function phoneSheetBand(
  sheet: PhoneSheetBox | null,
  viewport: { width: number; height: number },
  hole: HudHole,
): StageBand {
  const top = hole.top ?? 0;
  const bottom = hole.bottom ?? viewport.height;
  const whole = { left: hole.left, top, right: hole.right, bottom };
  if (sheet === null) return whole;
  if (sheet.dock === 'bottom') {
    return { ...whole, bottom: Math.min(bottom, Math.max(top, sheet.top)) };
  }
  return { ...whole, right: Math.min(hole.right, Math.max(hole.left, sheet.left)) };
}

/**
 * THE STAGE FOLLOWS THE SHEET (the plan's T9, D-7): the offset that centres the
 * fitted hole in the band a phone's sheet leaves visible (`phoneSheetBand`).
 *
 * The camera was fitted to the hole, and a sheet standing over part of it does
 * not refit anything. What it does is move the band the reader can see. The
 * picture slides by the distance between the hole's centre and that band's,
 * along the one axis the sheet docks on.
 *
 * No sheet, or a sheet that leaves the hole whole, is no offset.
 */
export function stageViewOffset(
  sheet: PhoneSheetBox | null,
  viewport: { width: number; height: number },
  hole: HudHole,
): StageViewOffset {
  if (sheet === null) return NO_STAGE_VIEW_OFFSET;
  const band = phoneSheetBand(sheet, viewport, hole);
  if (sheet.dock === 'bottom') {
    const y = ((hole.bottom ?? viewport.height) - band.bottom) / 2;
    return y > 0 ? { x: 0, y } : NO_STAGE_VIEW_OFFSET;
  }
  const x = (hole.right - band.right) / 2;
  return x > 0 ? { x, y: 0 } : NO_STAGE_VIEW_OFFSET;
}

/** The time constant of the ease: three of them make `HUD_MOTION.enter`, so
 *  the picture has covered 95 % of its way in the time the sheet takes to
 *  arrive, and it moves with the sheet rather than after it. */
export const STAGE_VIEW_OFFSET_TAU_MS = HUD_MOTION.enter / 3;

/** Under this the picture has arrived: a quarter of a CSS pixel. */
const ARRIVED_PX = 0.25;

/**
 * One frame of the ease toward `target`: an exponential approach, so a target
 * that moves mid-flight (a sheet that changes what it holds, a rotation) is
 * followed from wherever the picture is, with no restart. Under reduced
 * motion the picture is simply where it belongs.
 */
export function easeStageViewOffset(
  current: StageViewOffset,
  target: StageViewOffset,
  dtMs: number,
  reducedMotion: boolean,
): StageViewOffset {
  if (current.x === target.x && current.y === target.y) return current;
  if (reducedMotion || !(dtMs > 0) || !Number.isFinite(dtMs)) return target;
  const k = 1 - Math.exp(-dtMs / STAGE_VIEW_OFFSET_TAU_MS);
  const x = current.x + (target.x - current.x) * k;
  const y = current.y + (target.y - current.y) * k;
  if (Math.abs(target.x - x) < ARRIVED_PX && Math.abs(target.y - y) < ARRIVED_PX) return target;
  return { x, y };
}

/** The part of a camera the view offset touches. */
export interface ViewOffsetCamera {
  view: { enabled: boolean } | null;
  setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
  clearViewOffset(): void;
}

/** What was last handed to the camera, so an unchanged frame costs nothing. */
export interface AppliedStageViewOffset {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Hand the camera the offset for a canvas of this size — a pure shift (O-11:
 * the window is the full view's size) — or clear it when there is none.
 * Re-applied when the canvas changes size, so the full view follows it.
 * Returns what now stands, which the caller keeps for the next frame.
 */
export function applyStageViewOffset(
  camera: ViewOffsetCamera,
  offset: StageViewOffset,
  width: number,
  height: number,
  last: AppliedStageViewOffset | null,
): AppliedStageViewOffset | null {
  if (offset.x === 0 && offset.y === 0) {
    if (camera.view?.enabled) camera.clearViewOffset();
    return null;
  }
  if (!(width > 0) || !(height > 0)) return last;
  if (last && last.x === offset.x && last.y === offset.y
    && last.width === width && last.height === height && camera.view?.enabled) return last;
  camera.setViewOffset(width, height, offset.x, offset.y, width, height);
  return { x: offset.x, y: offset.y, width, height };
}
