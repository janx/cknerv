import { CELL_CLICK_MAX_POINTER_DELTA_PX, pointerClickSlopPx } from '@cknerv/ui';

export const ORBIT_POINTER_ACTION_SUPPRESS_MS = 180;

/**
 * What separates a drag from a click — the scene's one vocabulary for that
 * question, shared with the Cell picker.
 *
 * OrbitControls turns a SINGLE pixel of pointer travel into a camera change and
 * reports it, so "did the camera move" answers a different question than "did
 * the user drag". Gating selection on the former throws away an ordinary click
 * whose pointer wobbled one pixel between press and release — which is most
 * real clicks, and every one of them on a small target like a peer node.
 *
 * ⚠️ THIS IS THE MOUSE'S TRAVEL AND NO LONGER THE WHOLE RULE. A finger's is
 * wider (`pointerClickSlopPx`), and the two layers must agree on it or one
 * accepts what the other drops — so the live figure rides on the gesture
 * itself, fixed at the press, and this constant is what a state that has seen
 * no pointer yet stands on.
 */
export const ORBIT_DRAG_MIN_TRAVEL_PX = CELL_CLICK_MAX_POINTER_DELTA_PX;

/**
 * Per-frame projected drift, in CSS px at the orbit target's depth, at or
 * under which the camera counts as STILL — the threshold the motion window
 * closes on.
 *
 * One pixel, where the leaders take two, because this window has more to lose
 * by staying open than by closing early: what it costs is the hover
 * affordance and the sampler's evidence, and what closing early risks is a
 * hit index up to a pixel of camera stale — inside the picker's own 1.5 px
 * drift envelope, which it re-validates against on the first probe it
 * answers anyway. A pixel is also where the reading stops being a reading:
 * `poseDriftPx` sums translation and rotation conservatively, so sub-pixel
 * answers are noise about a picture nobody can see change.
 */
export const ORBIT_CAMERA_REST_DRIFT_PX = 1;
/**
 * Consecutive still frames before the window closes. Three, as everywhere
 * else a camera in this scene is declared at rest, and enough that one
 * unlucky frame (a dropped delta, a queued rAF) cannot pass for stillness.
 *
 * One threshold is enough here where the leaders needed two: a damped tail
 * decays geometrically, so drift that has fallen under a pixel cannot climb
 * back over one on its own, and rest once declared is not withdrawn by the
 * tail. A hand that moves again re-opens the window through
 * {@link orbitInMotion}'s `active` (it never closed for a held gesture) or
 * through the next frame's drift, which is what a hand produces.
 */
export const ORBIT_CAMERA_SETTLE_FRAMES = 3;

export interface OrbitGestureState {
  active: boolean;
  /** The pointer travelled past the click tolerance: this is a real drag. */
  dragged: boolean;
  revisionNoted: boolean;
  /** Where the press landed. NaN until a pointer-down has been seen. */
  originX: number;
  originY: number;
  /** How far THIS gesture may travel and still be a click — the pressing
   *  pointer's own tolerance, taken at the press and held for the gesture's
   *  life. A finger that lands beside a stylus must not retune a press
   *  already in flight, and the picker resolves the same click against the
   *  same instrument (`pointerClickSlopPx`). */
  clickSlopPx: number;
  suppressPointerActionUntilMs: number;
  /** OrbitControls reported a camera change since the last frame settled.
   *  Latched by `change`, read and cleared once per frame. */
  cameraChangedSinceFrame: boolean;
  /** The camera moved during the frame that last settled — by the hand, or
   *  by the damping tail OrbitControls runs after the hand lets go, and only
   *  while that tail still moves the PICTURE
   *  ({@link ORBIT_CAMERA_REST_DRIFT_PX}). */
  cameraMoving: boolean;
  /** Consecutive settled frames whose drift stayed at or under the rest
   *  threshold, while the controls kept reporting a change. */
  restFrames: number;
  /** A press is catching the glide (`catchOrbitGlide`, T40): the controls'
   *  own updates that spend it report changes that are no gesture, and the
   *  listener that feeds this state stands aside while this is set. */
  catching: boolean;
}

export function createOrbitGestureState(): OrbitGestureState {
  return {
    active: false,
    dragged: false,
    revisionNoted: false,
    originX: Number.NaN,
    originY: Number.NaN,
    clickSlopPx: ORBIT_DRAG_MIN_TRAVEL_PX,
    suppressPointerActionUntilMs: 0,
    cameraChangedSinceFrame: false,
    cameraMoving: false,
    restFrames: 0,
    catching: false,
  };
}

/**
 * A press lands. This runs before OrbitControls has decided whether it owns the
 * pointer at all, so it only records where the gesture started — and retires
 * the previous gesture's suppression window, whose one job (covering the drag's
 * own release) is finished by the time the next press arrives.
 *
 * `pointerType` is the DOM event's own — the press is the moment the gesture
 * learns which instrument is making it, and the only moment it may ask.
 */
export function noteOrbitPointerDown(
  state: OrbitGestureState,
  x: number,
  y: number,
  pointerType?: string | null,
): void {
  state.originX = x;
  state.originY = y;
  state.dragged = false;
  state.clickSlopPx = pointerClickSlopPx(pointerType);
  state.suppressPointerActionUntilMs = 0;
}

/** The pointer moved inside a gesture. Returns true on the one move that turns
 *  it into a drag. */
export function noteOrbitPointerMove(
  state: OrbitGestureState,
  x: number,
  y: number,
): boolean {
  if (!state.active || state.dragged) return false;
  if (!Number.isFinite(state.originX) || !Number.isFinite(state.originY)) return false;
  const dx = x - state.originX;
  const dy = y - state.originY;
  // Rounded, exactly as R3F rounds its own click delta: the two must agree on
  // where a click stops being a click, or one layer accepts what another drops.
  if (Math.round(Math.sqrt(dx * dx + dy * dy)) <= state.clickSlopPx) return false;
  state.dragged = true;
  return true;
}

/**
 * The hand HAS the stage: a gesture the controls accepted, carried past the
 * click tolerance. True from the move that turns the press into a drag
 * ({@link noteOrbitPointerMove} returning true) until the gesture ends; a
 * click's wobble never makes it, and neither does a press that landed on the
 * HUD (the controls never began it). What the stage's cursor says while it is
 * true is `grabbing` (`cellCanvasCursor`).
 */
export function orbitGestureHeld(state: OrbitGestureState): boolean {
  return state.active && state.dragged;
}

export function beginOrbitGesture(state: OrbitGestureState): void {
  state.active = true;
  state.dragged = false;
  state.revisionNoted = false;
}

/** Returns true once per real gesture, when camera automation should yield.
 *  A one-pixel nudge and a wheel notch are both genuine intent for the CAMERA;
 *  only selection needs the stricter drag test. */
export function changeOrbitGesture(state: OrbitGestureState): boolean {
  if (!state.active) return false;
  if (state.revisionNoted) return false;
  state.revisionNoted = true;
  return true;
}

export function endOrbitGesture(
  state: OrbitGestureState,
  atMs: number,
): void {
  state.active = false;
  if (!state.dragged) return;
  const safeAtMs = Number.isFinite(atMs) ? atMs : 0;
  state.suppressPointerActionUntilMs = Math.max(
    state.suppressPointerActionUntilMs,
    safeAtMs + ORBIT_POINTER_ACTION_SUPPRESS_MS,
  );
}

/** A drag may release before or after R3F reports its hit or missed click. */
export function orbitGestureSuppressesPointerAction(
  state: OrbitGestureState,
  atMs: number,
): boolean {
  const safeAtMs = Number.isFinite(atMs) ? atMs : 0;
  return (state.active && state.dragged)
    || safeAtMs < state.suppressPointerActionUntilMs;
}

/**
 * OrbitControls reported a camera change — inside a gesture or not. `end`
 * fires at pointer-up, but with damping the camera keeps moving for a second
 * or two afterwards and `update()` keeps reporting `change` every frame it
 * does; this latch is how the frame loop learns that, since the events
 * themselves carry no "still moving" bit.
 */
export function noteOrbitCameraChange(state: OrbitGestureState): void {
  state.cameraChangedSinceFrame = true;
}

/**
 * Once per frame, after OrbitControls has had its update: settle the latch
 * against the frame's projected drift and return the verdict. A frame that
 * passes with no change at all is the camera at rest, as it always was; a
 * frame that reports a change is motion until the drift has been at or under
 * {@link ORBIT_CAMERA_REST_DRIFT_PX} for {@link ORBIT_CAMERA_SETTLE_FRAMES}
 * frames running.
 *
 * `driftPx` is `orbitCameraDriftPx`'s reading. Its default is the absence of
 * one — a Lab with no sentinel, a caller that has no camera to measure — and
 * it lands on the latch rule this function had before the drift existed: the
 * window then runs for the controls' whole tail.
 */
export function settleOrbitCameraFrame(
  state: OrbitGestureState,
  driftPx: number = Number.POSITIVE_INFINITY,
): boolean {
  const changed = state.cameraChangedSinceFrame;
  state.cameraChangedSinceFrame = false;
  if (!changed) {
    state.restFrames = 0;
    state.cameraMoving = false;
    return false;
  }
  // `!(drift <= rest)` rather than `drift > rest`: a NaN reading is not
  // stillness.
  if (!(driftPx <= ORBIT_CAMERA_REST_DRIFT_PX)) {
    state.restFrames = 0;
    state.cameraMoving = true;
    return true;
  }
  state.restFrames += 1;
  state.cameraMoving = state.restFrames < ORBIT_CAMERA_SETTLE_FRAMES;
  return state.cameraMoving;
}

/**
 * Whether the Cell picker should skip hover probes for the frame that just
 * settled: the camera is moving, or a gesture that has already moved it is
 * still held (a paused drag keeps its suspension until release, so the drag
 * resumes without a rebuild). Automation — a route flight, or the stage's own
 * fit or HOME flight (T42) — is the third source, and is OR'd in by the
 * caller from the flags the two camera controllers publish.
 */
export function orbitCameraSuspendsPicking(state: OrbitGestureState): boolean {
  return state.cameraMoving || (state.active && state.revisionNoted);
}

/**
 * Whether the stage should ASK THE POINTER AGAIN this frame (H-6).
 *
 * Hover is written only from pointer events, and a camera moving under a
 * still pointer sends none. So a wheel zoom slid the hovered Cell out from
 * under the pointer with its bloom and the hand still on it while the Cell
 * now under the pointer stayed dark, and a glide that settled with the
 * pointer resting on a Cell lit nothing until the mouse moved a pixel: for a
 * second or two the highlight said "what I was pointing at".
 *
 * So on each EDGE of the picking suspension the stage replays the last
 * pointer event through R3F (`events.update()`), and the two edges do the two
 * halves with no new machinery: where suspension BEGINS, the suspended picker
 * answers the replay with nothing and its own pointer-out retracts the bloom;
 * where it LIFTS, the picker answers again and whatever is under the pointer
 * now — a Cell, a peer, the anchor — answers it. Once per edge, never a frame
 * more: the suspension exists so that a moving camera costs no probes.
 *
 * ⚠️ Never for a finger. A touch has no hover (T1's rule), and replaying a
 * lifted finger's last position would light the Cell it left behind.
 */
export function orbitHoverResync(
  wasSuspended: boolean,
  suspended: boolean,
  pointerType: string | undefined,
): boolean {
  return wasSuspended !== suspended && pointerType !== 'touch';
}

/**
 * …AND ONCE MORE WHERE THE WHEEL'S DOLLY LANDS (T41).
 *
 * An eased notch (`stepDollyDistance`) is still moving the camera when the
 * picture comes to rest by this module's measure — a pixel a frame at the
 * orbit target's depth: the last per cent of a zoom is spent under that, and
 * at the rim it carries the Cell under a still pointer a few pixels on, in
 * dense tissue onto a neighbour (measured: 2 of 3 `wheelhover` runs). The
 * settle's re-ask came too early to know. So the stage asks once more on the
 * frame the dolly lands — unless picking is suspended, whose own lift will ask
 * — and never for a finger. The settle still hands picking back as soon as
 * the picture rests; this only corrects what it lit.
 */
export function wheelDollyLandingResync(
  wasDollying: boolean,
  dollying: boolean,
  suspended: boolean,
  pointerType: string | undefined,
): boolean {
  return wasDollying && !dollying && !suspended && pointerType !== 'touch';
}

/**
 * Whether the frame that just settled lies inside a MOTION WINDOW: a pointer
 * gesture is held (`start` to `end` — a press that has not yet moved the
 * camera included), or the camera moved during that frame, by the hand or by
 * the damping tail after it let go. This is what the adaptive-quality sampler
 * reads, and it is {@link orbitCameraSuspendsPicking} widened by exactly the
 * un-moved press: picking must keep answering a still hand, but the sampler
 * is asking "may these frames be counted", and a press is the opening of a
 * gesture whose frames it must not count — so the window closes at the press
 * rather than one settled frame after the first change. Automation — a route
 * flight, or the stage's own fit or HOME flight — is the third source and is
 * OR'd in by the caller, as for picking.
 *
 * Bounded by construction, and no longer by the controls' own threshold: the
 * tail decays geometrically (the pending delta shrinks by 8 % per sixtieth of
 * a second — `orbitDampingForDelta` writes the controls' `dampingFactor` for
 * each frame's length, T39) and the window closes three frames after the
 * drift it produces falls under a pixel — frame 19 to 66 at 60 Hz after a
 * release of 0.02 to 1.0 radians, where `change` itself ran for 104 to 151
 * (`__tests__/orbit-camera-drift.test.ts` plays the curve out). Only a hand
 * that never lets go keeps it open.
 */
export function orbitInMotion(state: OrbitGestureState): boolean {
  return state.active || state.cameraMoving;
}
