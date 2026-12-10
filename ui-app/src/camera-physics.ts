/**
 * THE CAMERA'S PHYSICS — one character at every refresh rate (Phase 6).
 *
 * The stage's camera is moved by three things a reader can feel: the orbit's
 * glide after a release, the wheel, and the fit that frames the hole the HUD
 * leaves. This module is their arithmetic, pure, so each rule is tested where
 * it is decided; `App` and `CameraFraming` are the frame loops that run it
 * (R3F cannot run in jsdom).
 */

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
