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
import { CONSENSUS_ROUTE_CAMERA_RESPONSE, HUD_RAIL, SCROLL_GAUGE } from '@cknerv/ui';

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

// ——— An eased wheel (T41, P-1) ——————————————————————————————————————————————

/** The stage camera's one exponential law, the route camera's own
 *  (`CONSENSUS_ROUTE_CAMERA_RESPONSE`, 6.5 per second): each frame covers
 *  `1 − e^(−6.5·dt)` of the way left — a tenth of it at 60 Hz, 95 % in about
 *  0.46 s. The wheel and the fit move on it, so every way the camera moves
 *  without a hand on it moves at one rate. */
export const STAGE_CAMERA_RESPONSE = CONSENSUS_ROUTE_CAMERA_RESPONSE;

/**
 * How much of the way left one frame of `deltaSeconds` covers, on the route
 * camera's law. Under reduced motion all of it: a camera move the reader asked
 * for lands at once (`MOTION_POLICY` — a stage event shows its end state). A
 * stall is charged `CAMERA_MAX_STEP_SECONDS`; a frame with no time in it, or a
 * delta that is not a number, covers nothing.
 */
export function cameraEaseShare(deltaSeconds: number, reduced: boolean): number {
  if (reduced) return 1;
  if (!(deltaSeconds > 0)) return 0;
  return 1 - Math.exp(-Math.min(deltaSeconds, CAMERA_MAX_STEP_SECONDS) * STAGE_CAMERA_RESPONSE);
}

/** One wheel notch: OrbitControls' own dolly (`0.95 ** zoomSpeed` at speed 1)
 *  — a notch in takes 5 % off the distance and a notch out gives it back.
 *  How far a notch goes is unchanged; only how it arrives. */
export const WHEEL_NOTCH_SCALE = 0.95;

/**
 * Where a wheel event sends the camera's distance to its aim: one notch on
 * from `from`, in for a negative `deltaY` and out for a positive one — by the
 * sign alone, as the controls read it, so a trackpad's small deltas and a
 * mouse's hundreds are each one notch — held to `[min, max]`. A wheel with no
 * vertical travel leaves it where it is. The caller hands the target still
 * pending, not the camera's distance, when a notch lands mid-travel: three
 * quick notches go three notches.
 */
export function wheelDollyTarget(from: number, deltaY: number, min: number, max: number): number {
  const scaled = deltaY < 0
    ? from * WHEEL_NOTCH_SCALE
    : deltaY > 0
      ? from / WHEEL_NOTCH_SCALE
      : from;
  return Math.min(max, Math.max(min, scaled));
}

/** Where the dolly is home: within 1e-4 of the target's distance as a ratio —
 *  0.02 world units at the fitted distance, a hundredth of a pixel at the
 *  target's depth — and it lands there exactly. */
export const DOLLY_ARRIVED_RATIO = 1e-4;

/**
 * AN EASED WHEEL (T41, P-1). The controls applied a notch in the frame it
 * arrived — the one camera move on the stage that stepped while rotation
 * glided. Now a notch moves a TARGET and the camera follows it on the route
 * camera's law, in LOG distance: a notch is a ratio, so a notch at 40 units
 * and one at 400 take the same time, and each frame is the same share of the
 * zoom left. Monotone toward the target, never past it, one curve at every
 * refresh rate; it lands exactly within `DOLLY_ARRIVED_RATIO`. Under reduced
 * motion the wheel still zooms — it is the reader's own gesture — and lands
 * at once, as the controls' notch always did.
 */
export function stepDollyDistance(
  current: number,
  target: number,
  deltaSeconds: number,
  reduced: boolean,
): number {
  if (!(current > 0) || !(target > 0)) return target;
  const share = cameraEaseShare(deltaSeconds, reduced);
  const next = target * (current / target) ** (1 - share);
  return Math.abs(Math.log(next / target)) <= DOLLY_ARRIVED_RATIO ? target : next;
}

/**
 * Stand `position` `distance` from `aim` on the ray it stands on now — the
 * dolly's one move. The aim is a parameter (D-4): today the orbit target, so
 * the wheel moves toward what the reader orbits; a zoom toward the pointer
 * would hand it another point and change nothing here.
 */
export function dollyAlong(position: Vector3, aim: Vector3, distance: number): void {
  const from = position.distanceTo(aim);
  if (!(from > 0) || !(distance > 0)) return;
  position.sub(aim).multiplyScalar(distance / from).add(aim);
}

/** A pane that scrolls answers its own wheel (and pointer): the selector the
 *  sheet's own pane rule keys on (`HUD_RAIL_POINTER_RULES`). */
const OVERFLOWING_PANE = `[${HUD_RAIL.pane}][${SCROLL_GAUGE.scrollable}="true"]:not([${HUD_RAIL.inert}])`;

/**
 * WHERE THE WHEEL IS HEARD (U-41). The stage listens above the canvas and the
 * HUD both, so it says which wheels are its own: one on the canvas, and one
 * inside a rail (`[data-hud-rail]`) that is not inside a pane that overflows.
 * Since T34a a rail panel's ground is the stage's and a value, a segment or a
 * control on it is a leaf on that ground, not a scroller — a wheel over it
 * belongs to the stage, as one over the ground beside it does. A pane that
 * overflows scrolls, and its wheel is its own. Everything else keeps its own
 * wheel untouched: the Cell card and its capped register, the byte reader,
 * the network cards, the PANELS menu, the Jukebox, a phone's sheet and pages.
 */
export function stageTakesWheel(target: EventTarget | null, canvas: Element | null): boolean {
  if (target === null || canvas === null) return false;
  if (target === canvas) return true;
  const element = target as Partial<Element>;
  if (typeof element.closest !== 'function') return false;
  if (element.closest(`[${HUD_RAIL.rail}]`) === null) return false;
  return element.closest(OVERFLOWING_PANE) === null;
}

// ——— A way home, and a fit that flies (T42, P-4 · C-5) ——————————————————————

type Point3 = readonly [number, number, number];

/** A camera pose: where the camera stands and the point it orbits and looks
 *  at (the controls' target). */
export interface CameraPose {
  position: Point3;
  target: Point3;
}

/** Where a flight is home, in world units: the route camera's own arrival
 *  (`POSITION_EPSILON_SQ` 0.0025 and `TARGET_EPSILON_SQ` 0.001 in
 *  `ConsensusRouteCamera`) — a twentieth of a unit of position, three
 *  hundredths of target — and it lands there exactly. */
export const FLIGHT_ARRIVED_POSITION = 0.05;
export const FLIGHT_ARRIVED_TARGET = Math.sqrt(0.001);

/** An angle's difference taken the short way round, in (−π, π]. */
function shortAngle(radians: number): number {
  const turn = 2 * Math.PI;
  const wrapped = ((radians % turn) + turn) % turn;
  return wrapped > Math.PI ? wrapped - turn : wrapped;
}

/**
 * A FIT THAT FLIES (T42). One frame of the camera toward a pose, on the
 * wheel's law (`cameraEaseShare`): the target slides straight to the goal's,
 * and the camera swings AROUND it — its distance in log, as the wheel's, its
 * azimuth the short way round and its polar angle, each the same share of
 * what is left — so a flight home from the far side of the galaxy circles it
 * instead of cutting through it, and never stands nearer the target than the
 * nearer of the two distances. Angles are read about +Y, the stage's up and
 * the controls' (three's `Spherical`). It lands exactly on the goal within
 * `FLIGHT_ARRIVED_*`; under reduced motion it lands at once (`MOTION_POLICY`:
 * a stage event shows its end state). The pose it flies to is the caller's —
 * the fitted pose is `cameraPose(frame)`, untouched by any of this.
 */
export function stepCameraFlight(
  current: CameraPose,
  goal: CameraPose,
  deltaSeconds: number,
  reduced: boolean,
): { pose: CameraPose; arrived: boolean } {
  const share = cameraEaseShare(deltaSeconds, reduced);
  const lerp = (from: number, to: number) => from + (to - from) * share;
  const target: Point3 = [
    lerp(current.target[0], goal.target[0]),
    lerp(current.target[1], goal.target[1]),
    lerp(current.target[2], goal.target[2]),
  ];
  const around = (pose: CameraPose) => {
    const x = pose.position[0] - pose.target[0];
    const y = pose.position[1] - pose.target[1];
    const z = pose.position[2] - pose.target[2];
    const radius = Math.hypot(x, y, z);
    return { radius, theta: Math.atan2(x, z), phi: Math.acos(Math.max(-1, Math.min(1, y / radius))) };
  };
  const from = around(current);
  const to = around(goal);
  const radius = from.radius > 0 && to.radius > 0
    ? Math.exp(lerp(Math.log(from.radius), Math.log(to.radius)))
    : to.radius;
  const theta = from.theta + shortAngle(to.theta - from.theta) * share;
  const phi = lerp(from.phi, to.phi);
  const position: Point3 = [
    target[0] + radius * Math.sin(phi) * Math.sin(theta),
    target[1] + radius * Math.cos(phi),
    target[2] + radius * Math.sin(phi) * Math.cos(theta),
  ];
  const gap = (a: Point3, b: Point3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const arrived = share >= 1
    || (gap(position, goal.position) <= FLIGHT_ARRIVED_POSITION && gap(target, goal.target) <= FLIGHT_ARRIVED_TARGET);
  return arrived
    ? { pose: { position: [...goal.position], target: [...goal.target] }, arrived: true }
    : { pose: { position, target }, arrived: false };
}

/** What has the keyboard when it has the focus — a key there is its own, not
 *  the stage's: a field that types (an input, the Tweaks panel's included; a
 *  text area; a select; an editable region), a menu or list its keys walk (the
 *  PANELS menu is `role="menu"`), and the byte reader's dump, whose keys walk
 *  its bytes (`CellDataReader`'s `data-cell-data-reader-dump`). */
const KEYBOARD_HOLDERS = [
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="listbox"]',
  '[role="combobox"]',
  '[data-cell-data-reader-dump]',
].join(',');

/** Whether the key's target is something that holds the keyboard itself. */
export function keyboardHeldElsewhere(target: EventTarget | null): boolean {
  const element = target as Partial<HTMLElement> | null;
  if (element === null || typeof element.closest !== 'function') return false;
  if (element.isContentEditable === true) return true;
  return element.closest(KEYBOARD_HOLDERS) !== null;
}

/** The parts of a key event HOME reads. */
export interface HomeKeyEvent {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

/**
 * HOME'S KEY (T42, D-3): `H`, bare. No modifier — ⌘H, Ctrl+H, Alt+H and a
 * Shift-typed capital stay the system's and the browser's (Caps Lock's `H` is
 * still the key); not a key held down and repeating; not one something nearer
 * already took (`defaultPrevented`); and never while the keyboard is held by
 * what has the focus (`keyboardHeldElsewhere`).
 */
export function stageHomeKey(event: HomeKeyEvent): boolean {
  if (event.defaultPrevented || event.repeat) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (event.key !== 'h' && event.key !== 'H') return false;
  return !keyboardHeldElsewhere(event.target);
}

/** A rail panel's box, as the page lays it out. */
export interface StageBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * HOME'S DOUBLE-CLICK (T42, D-3) on a double-click R3F found nothing under —
 * the empty stage; a Cell or a colony mark under it is two selections, not
 * home (the caller asks only on R3F's miss). Two more refusals: a point inside
 * a rail panel's box — since T34a a panel's ground passes the pointer to the
 * canvas, and a reader double-clicks a number there out of habit — and a
 * double TAP, which stays two taps: a phone's feel waits for the owner's
 * real-phone pass (D-12).
 */
export function stageHomeDoubleClick(
  x: number,
  y: number,
  pointerType: string | undefined,
  panels: readonly StageBox[],
): boolean {
  if (pointerType === 'touch') return false;
  return !panels.some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
}
