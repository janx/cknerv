/**
 * THE CAMERA'S PHYSICS — one character at every refresh rate (Phase 6).
 *
 * The stage's camera is moved by three things a reader can feel: the orbit's
 * glide after a release, the wheel, and the fit that frames the hole the HUD
 * leaves. This module is their arithmetic, pure, so each rule is tested where
 * it is decided; `App` and `CameraFraming` are the frame loops that run it
 * (R3F cannot run in jsdom).
 */

import type { Vector3 } from 'three';

/** The orbit's damping per 60 Hz frame: the factor the stage has always run
 *  at (`docs/canvas-rendering.md` §5.2), read now as a rate rather than a
 *  count of frames. */
export const ORBIT_DAMPING_PER_60HZ_FRAME = 0.08;

/** The longest frame one step of camera physics is charged for: the route
 *  camera's own clamp (`ConsensusRouteCamera`, `stepCamera`) and the stage
 *  answers' (`stageAnswerEase`). A frame after a stall — a tab come back, a
 *  long task — is charged a tenth of a second, never the whole stall. */
export const CAMERA_MAX_STEP_SECONDS = 0.1;

/** Where the camera's physics runs in R3F's frame: AHEAD of the controls'
 *  own update, which drei schedules at -1 (`OrbitControls`, drei 9.122), so
 *  what is written here is what this frame's update reads. A negative
 *  priority takes nothing from R3F's render (only a positive one does). */
export const ORBIT_PHYSICS_FRAME_PRIORITY = -2;

const FRAMES_PER_SECOND_AT_60HZ = 60;

/**
 * THE ORBIT WEIGHS THE SAME AT EVERY REFRESH RATE (T39, P-2).
 *
 * OrbitControls spends `dampingFactor` of the pending rotate and pan on each
 * update and keeps the rest, and drei runs one update a frame — so a fixed
 * 0.08 was a decay per FRAME: a flick on a 120 Hz panel glided half as long as
 * at 60 Hz, and on a 30 Hz one twice as long. The factor has to be a decay per
 * SECOND: keep `1 − base` per sixtieth of a second, which over a frame of `dt`
 * seconds is `(1 − base)^(dt · 60)`. At 60 Hz that is exactly `base`. How FAR a
 * release travels does not change at any factor (the spent shares sum to the
 * whole pending delta); only its clock does.
 *
 * A frame after a stall is charged `CAMERA_MAX_STEP_SECONDS` — a factor of
 * 1 − 0.92⁶ ≈ 0.39 at the default — never the stall itself: a factor that
 * reached 1 would spend the whole glide in one frame, the snap this exists to
 * remove. A frame with no time in it, or a delta that is not a number, damps
 * nothing. `base` is a share in (0, 1).
 */
export function orbitDampingForDelta(base: number, deltaSeconds: number): number {
  if (!(deltaSeconds > 0)) return 0;
  const dt = Math.min(deltaSeconds, CAMERA_MAX_STEP_SECONDS);
  return 1 - (1 - base) ** (dt * FRAMES_PER_SECOND_AT_60HZ);
}

/** The controls a catch needs: OrbitControls' public surface. */
export interface GlidingControls {
  object: { position: Vector3 };
  target: Vector3;
  enableDamping: boolean;
  update(): unknown;
}

/** Whoever must not hear the catch's own updates: the gesture state, whose
 *  `catching` its change listener reads first (`App`, `changeOrbitInteraction`). */
export interface GlideCatchQuiet {
  catching: boolean;
}

/**
 * A PRESS CATCHES THE GLIDE (T40, P-3).
 *
 * A flick leaves the camera gliding on the rotate and pan OrbitControls still
 * has pending and damps away frame by frame, and a press did not stop it: the
 * reader put a hand on the stage and the stage slid on under it. A press now
 * spends the pending deltas WITHOUT moving the camera, through the controls'
 * public surface — the deltas are constructor closures in three-stdlib 2.36.1,
 * not fields (U-5): `update()` with damping off applies them in full and then
 * zeroes them, the pose it moved to is put back, and one more `update()` with
 * damping on settles the camera on that pose with nothing left to spend. Zoom
 * is not damped by the controls, so there is no zoom to catch here.
 *
 * Those two updates each report a `change`, and neither is a gesture: the
 * catch raises `quiet.catching` while it runs and the gesture state's listener
 * stands aside for it — so catching a glide neither re-suspends picking nor
 * takes camera ownership. Under reduced motion the controls run with no
 * damping: nothing glides, and nothing is done.
 */
export function catchOrbitGlide(controls: GlidingControls, quiet: GlideCatchQuiet): boolean {
  if (!controls.enableDamping) return false;
  const position = controls.object.position.clone();
  const target = controls.target.clone();
  quiet.catching = true;
  try {
    controls.enableDamping = false;
    controls.update();
    controls.object.position.copy(position);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.update();
  } finally {
    controls.enableDamping = true;
    quiet.catching = false;
  }
  return true;
}

/**
 * Which press catches: one on the stage — the canvas is its target, so a rail
 * panel's ground counts (it passes the pointer through, T34a) and the HUD's
 * controls and cards do not — that STARTS a gesture. A press that lands while
 * one is held is a second finger or another button joining it: what moves the
 * camera then is the hand's own drag, not a tail to catch. And while the
 * controls are off (the Cell scan holds the pointer) the stage is not what is
 * being pressed.
 */
export function pressCatchesGlide(
  onStage: boolean,
  gestureActive: boolean,
  controlsEnabled: boolean,
): boolean {
  return onStage && !gestureActive && controlsEnabled;
}
