import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  CAMERA_MAX_STEP_SECONDS,
  ORBIT_DAMPING_PER_60HZ_FRAME,
  ORBIT_PHYSICS_FRAME_PRIORITY,
  STAGE_CAMERA_RESPONSE,
  WHEEL_NOTCH_SCALE,
  cameraEaseShare,
  catchOrbitGlide,
  dollyAlong,
  keyboardHeldElsewhere,
  orbitDampingForDelta,
  pressCatchesGlide,
  stageHomeDoubleClick,
  stageHomeKey,
  stageTakesWheel,
  stepCameraFlight,
  stepDollyDistance,
  wheelDollyTarget,
} from '../src/camera-physics';
import {
  changeOrbitGesture,
  createOrbitGestureState,
  noteOrbitCameraChange,
  orbitCameraSuspendsPicking,
  settleOrbitCameraFrame,
} from '../src/orbit-gesture-state';

/** What is left of a pending delta after `seconds` at `hz`, one update a
 *  frame — the controls keep `1 - dampingFactor` of it per update. */
function remainingAfter(seconds: number, hz: number): number {
  let pending = 1;
  const frames = Math.round(seconds * hz);
  for (let frame = 0; frame < frames; frame += 1) {
    pending *= 1 - orbitDampingForDelta(ORBIT_DAMPING_PER_60HZ_FRAME, 1 / hz);
  }
  return pending;
}

describe('the orbit weighs the same at every refresh rate (T39)', () => {
  it('is the stage\'s own 0.08 at 60 Hz', () => {
    expect(ORBIT_DAMPING_PER_60HZ_FRAME).toBe(0.08);
    expect(orbitDampingForDelta(0.08, 1 / 60)).toBeCloseTo(0.08, 12);
  });

  it('spends a release on one clock at 30, 60 and 120 Hz', () => {
    // A per-frame 0.08 kept 0.92 of the glide per FRAME: at 120 Hz it was
    // gone in half the time. Per second it is 0.92^60, whatever the panel.
    // Moments every rate below divides into whole frames.
    for (const seconds of [0.5, 1, 2]) {
      const sixty = remainingAfter(seconds, 60);
      expect(sixty).toBeCloseTo(0.92 ** (60 * seconds), 12);
      expect(remainingAfter(seconds, 120)).toBeCloseTo(sixty, 12);
      expect(remainingAfter(seconds, 30)).toBeCloseTo(sixty, 12);
      expect(remainingAfter(seconds, 144)).toBeCloseTo(0.92 ** (60 * seconds), 9);
    }
    // A frame twice as long spends more of it than a 60 Hz frame does, and
    // a frame half as long less — never the same share.
    expect(orbitDampingForDelta(0.08, 1 / 120)).toBeLessThan(0.08);
    expect(orbitDampingForDelta(0.08, 1 / 30)).toBeGreaterThan(0.08);
  });

  it('charges a frame after a stall a tenth of a second, never the stall', () => {
    const cap = 1 - 0.92 ** (CAMERA_MAX_STEP_SECONDS * 60);
    expect(CAMERA_MAX_STEP_SECONDS).toBe(0.1);
    for (const stall of [0.1, 0.5, 3, 300, Number.POSITIVE_INFINITY]) {
      const factor = orbitDampingForDelta(0.08, stall);
      expect(factor, `dt ${stall}`).toBeCloseTo(cap, 12);
      // Never a factor that spends the whole glide in a frame (a snap).
      expect(factor).toBeLessThan(1);
    }
    expect(cap).toBeCloseTo(0.3936, 4);
  });

  it('damps nothing in a frame with no time in it, and never writes a NaN', () => {
    for (const nothing of [0, -0.016, -300, Number.NaN, Number.NEGATIVE_INFINITY]) {
      const factor = orbitDampingForDelta(0.08, nothing);
      expect(Number.isNaN(factor), `dt ${nothing}`).toBe(false);
      expect(factor, `dt ${nothing}`).toBe(0);
    }
  });

  it('runs ahead of the controls\' own update, which drei schedules at -1', () => {
    expect(ORBIT_PHYSICS_FRAME_PRIORITY).toBeLessThan(-1);
    // A positive priority would take R3F's render over; this one takes nothing.
    expect(ORBIT_PHYSICS_FRAME_PRIORITY).toBeLessThan(0);
  });
});

// ——— T40: a press catches the glide —————————————————————————————————————

/**
 * The REAL OrbitControls — three-stdlib 2.36.1, the class drei 9.122 wraps and
 * the stage runs — on a detached element. ui-app does not depend on
 * three-stdlib itself, so it is found where drei finds it.
 */
async function stageOrbitControls(): Promise<new (camera: THREE.Camera, element?: HTMLElement) => StageControls> {
  const fromApp = createRequire(import.meta.url);
  const drei = fromApp.resolve('@react-three/drei');
  const stdlib = createRequire(drei).resolve('three-stdlib');
  const module = await import(pathToFileURL(join(dirname(stdlib), 'controls', 'OrbitControls.js')).href);
  return module.OrbitControls;
}

interface StageControls {
  object: THREE.PerspectiveCamera;
  target: THREE.Vector3;
  enabled: boolean;
  enableDamping: boolean;
  dampingFactor: number;
  update(): boolean;
  getAzimuthalAngle(): number;
  setAzimuthalAngle(angle: number): void;
  listenToKeyEvents(element: HTMLElement): void;
  addEventListener(type: 'change', listener: () => void): void;
  dispose(): void;
}

/** A flicked stage: the production pose, damping on, a rotate AND a pan left
 *  pending, and three frames of the tail already played. */
async function flickedStage() {
  const OrbitControls = await stageOrbitControls();
  const camera = new THREE.PerspectiveCamera(50, 1920 / 1080, 1, 3000);
  camera.position.set(110, 108, 110);
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientHeight', { value: 1080 });
  const controls = new OrbitControls(camera, element);
  controls.target.set(0, 38, 0);
  controls.enableDamping = true;
  controls.dampingFactor = ORBIT_DAMPING_PER_60HZ_FRAME;
  controls.update();
  // A flick: a rotate delta through the public setter (it plays one update)…
  controls.setAzimuthalAngle(controls.getAzimuthalAngle() + 0.6);
  // …and a pan delta through the keys the controls answer (one more update).
  controls.listenToKeyEvents(element);
  element.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
  for (let frame = 0; frame < 3; frame += 1) controls.update();
  return { camera, controls, element };
}

const poseOf = (controls: StageControls) => ({
  position: controls.object.position.clone(),
  target: controls.target.clone(),
  quaternion: controls.object.quaternion.clone(),
});

describe('a press catches the glide (T40)', () => {
  it('has a glide to catch: left alone, the flicked camera keeps moving', async () => {
    const { controls } = await flickedStage();
    const before = poseOf(controls);
    for (let frame = 0; frame < 30; frame += 1) controls.update();
    expect(controls.object.position.distanceTo(before.position)).toBeGreaterThan(10);
    expect(controls.target.distanceTo(before.target)).toBeGreaterThan(0.5);
  });

  it('stops the camera where the press found it, and nothing moves it after', async () => {
    const { controls } = await flickedStage();
    const gesture = createOrbitGestureState();
    const before = poseOf(controls);
    expect(catchOrbitGlide(controls, gesture)).toBe(true);
    // The pose is the one the press found…
    expect(controls.object.position.distanceTo(before.position)).toBeLessThan(1e-9);
    expect(controls.target.distanceTo(before.target)).toBeLessThan(1e-12);
    expect(controls.object.quaternion.angleTo(before.quaternion)).toBeLessThan(1e-7);
    // …damping is on again, and the frames after it move nothing.
    expect(controls.enableDamping).toBe(true);
    for (let frame = 0; frame < 30; frame += 1) controls.update();
    expect(controls.object.position.distanceTo(before.position)).toBeLessThan(1e-9);
    expect(controls.target.distanceTo(before.target)).toBeLessThan(1e-12);
    expect(gesture.catching).toBe(false);
  });

  it('keeps its two changes out of the gesture state: no picking suspended, no ownership', async () => {
    const { controls } = await flickedStage();
    const gesture = createOrbitGestureState();
    const suspended = { current: false };
    let interactions = 0;
    let changes = 0;
    // App's `changeOrbitInteraction`, through the same pure steps, behind the
    // same guard.
    controls.addEventListener('change', () => {
      changes += 1;
      if (gesture.catching) return;
      noteOrbitCameraChange(gesture);
      if (gesture.active) suspended.current = true;
      if (changeOrbitGesture(gesture)) interactions += 1;
    });
    catchOrbitGlide(controls, gesture);
    // The catch DID move the camera and put it back: two changes the
    // controls reported, neither of which the gesture state heard.
    expect(changes).toBe(2);
    expect(gesture.cameraChangedSinceFrame).toBe(false);
    expect(settleOrbitCameraFrame(gesture, 0)).toBe(false);
    expect(orbitCameraSuspendsPicking(gesture)).toBe(false);
    expect(suspended.current).toBe(false);
    expect(interactions).toBe(0);
    expect(gesture.revisionNoted).toBe(false);
  });

  it('is nothing under reduced motion: there is no tail to catch', async () => {
    const { controls } = await flickedStage();
    controls.enableDamping = false;
    controls.update();
    const before = poseOf(controls);
    let updates = 0;
    const update = controls.update.bind(controls);
    controls.update = () => { updates += 1; return update(); };
    let changes = 0;
    controls.addEventListener('change', () => { changes += 1; });
    expect(catchOrbitGlide(controls, createOrbitGestureState())).toBe(false);
    expect(updates).toBe(0);
    expect(changes).toBe(0);
    expect(controls.enableDamping).toBe(false);
    expect(controls.object.position.distanceTo(before.position)).toBe(0);
  });

  it('is asked of a press on the stage that starts a gesture, and only of that', () => {
    // onStage, a gesture already active (a second finger, another button), the
    // controls enabled (off while the Cell scan holds the pointer).
    expect(pressCatchesGlide(true, false, true)).toBe(true);
    expect(pressCatchesGlide(false, false, true)).toBe(false);
    expect(pressCatchesGlide(true, true, true)).toBe(false);
    expect(pressCatchesGlide(true, false, false)).toBe(false);
  });
});

// ——— T41: an eased wheel ————————————————————————————————————————————————

describe('an eased wheel (T41)', () => {
  it('moves on the route camera\'s law, and lands at once under reduced motion', () => {
    expect(STAGE_CAMERA_RESPONSE).toBe(6.5);
    expect(cameraEaseShare(1 / 60, false)).toBeCloseTo(1 - Math.exp(-6.5 / 60), 12);
    expect(cameraEaseShare(1 / 60, true)).toBe(1);
    // A stall is charged a tenth of a second.
    expect(cameraEaseShare(300, false)).toBeCloseTo(1 - Math.exp(-0.65), 12);
    for (const nothing of [0, -1, Number.NaN]) expect(cameraEaseShare(nothing, false)).toBe(0);
  });

  it('counts a notch as the controls did: 5 % by the sign alone, held to 4…400', () => {
    expect(WHEEL_NOTCH_SCALE).toBe(0.95);
    expect(wheelDollyTarget(100, -120, 4, 400)).toBeCloseTo(95, 12);
    // A trackpad's small delta is one notch, as it was.
    expect(wheelDollyTarget(100, -3, 4, 400)).toBeCloseTo(95, 12);
    expect(wheelDollyTarget(95, 120, 4, 400)).toBeCloseTo(100, 12);
    expect(wheelDollyTarget(100, 0, 4, 400)).toBe(100);
    expect(wheelDollyTarget(4.1, -120, 4, 400)).toBe(4);
    expect(wheelDollyTarget(399, 120, 4, 400)).toBe(400);
    expect(wheelDollyTarget(4, -120, 4, 400)).toBe(4);
    // Notches that land mid-travel add to the target: three go three.
    let target = 170;
    for (let notch = 0; notch < 3; notch += 1) target = wheelDollyTarget(target, -120, 4, 400);
    expect(target).toBeCloseTo(170 * 0.95 ** 3, 9);
  });

  it('eases toward the target, never past it, a tenth of the way a frame at 60 Hz, and lands exactly', () => {
    for (const [from, to] of [[170, 170 * 0.95], [170 * 0.95, 170], [8, 4], [380, 400]]) {
      const whole = Math.abs(Math.log(from / to));
      let distance = from;
      let frames = 0;
      let left = whole;
      while (distance !== to && frames < 600) {
        const next = stepDollyDistance(distance, to, 1 / 60, false);
        const nextLeft = Math.abs(Math.log(next / to));
        expect(nextLeft, `${from}→${to} frame ${frames}`).toBeLessThan(left);
        expect(next === to || Math.sign(next - to) === Math.sign(from - to)).toBe(true);
        // No single-frame scale step: a frame takes at most ~a tenth of it.
        expect(Math.abs(Math.log(next / distance))).toBeLessThanOrEqual(0.103 * whole);
        left = nextLeft;
        distance = next;
        frames += 1;
      }
      expect(distance).toBe(to);
      expect(frames).toBeGreaterThan(30);
      expect(frames).toBeLessThan(120);
    }
  });

  it('is one curve at every refresh rate', () => {
    const at = (hz: number, seconds: number) => {
      let distance = 170;
      for (let frame = 0; frame < Math.round(seconds * hz); frame += 1) {
        distance = stepDollyDistance(distance, 170 * 0.95 ** 3, 1 / hz, false);
      }
      return distance;
    };
    for (const seconds of [0.1, 0.2, 0.5]) {
      expect(at(30, seconds)).toBeCloseTo(at(60, seconds), 9);
      expect(at(120, seconds)).toBeCloseTo(at(60, seconds), 9);
    }
  });

  it('lands at once under reduced motion, and takes no step on a frame with no time', () => {
    expect(stepDollyDistance(170, 150, 1 / 60, true)).toBe(150);
    expect(stepDollyDistance(170, 150, Number.NaN, false)).toBeCloseTo(170, 9);
    expect(stepDollyDistance(170, 150, 0, false)).toBeCloseTo(170, 9);
  });

  it('moves the camera along its own ray toward the aim it is handed (D-4)', () => {
    for (const [position, aim, distance] of [
      [new THREE.Vector3(110, 108, 110), new THREE.Vector3(0, 38, 0), 50],
      [new THREE.Vector3(60, 40, 30), new THREE.Vector3(10, 0, -5), 20],
    ] as const) {
      const ray = position.clone().sub(aim).normalize();
      dollyAlong(position, aim, distance);
      expect(position.distanceTo(aim)).toBeCloseTo(distance, 9);
      expect(position.clone().sub(aim).normalize().distanceTo(ray)).toBeLessThan(1e-12);
    }
  });
});

describe('where the wheel is heard (U-41)', () => {
  const page = () => {
    document.body.innerHTML = `
      <canvas data-stage></canvas>
      <div data-hud-left-rail data-hud-rail>
        <div data-hud-pane data-hud-panel="chain" data-scrollable="false"><div data-hud-pane-scroller>
          <span data-ground>CKB·01</span><span title="21,225,464" data-titled>#21,225,464</span>
        </div></div>
        <div data-hud-pane data-hud-panel="dao" data-scrollable="true"><div data-hud-pane-scroller>
          <span data-pane-text>8.57 G-CKB</span><button data-pane-control>?</button>
        </div></div>
        <canvas data-ecg-paper></canvas>
      </div>
      <div class="cknerv-mesh-rail" data-hud-pane data-hud-rail data-scrollable="false"><div data-hud-pane-scroller>
        <div data-hud-panel="peers"><span data-hud-answers data-segment></span></div>
      </div></div>
      <div data-cell-inspection-overlay>
        <div data-cell-panel-viewport><div><span data-register>OWNER</span></div></div>
        <div data-cell-data-reader-dump><span data-byte>00</span></div>
      </div>
      <div data-inspection-card><span data-net>LINE FACTS</span></div>
      <div role="menu" data-panel-visibility-menu><button role="menuitemcheckbox" data-menu-row>PEER·02</button></div>
      <div data-jukebox-panel><button data-jukebox>PLAY</button></div>
      <div data-panel-sheet><div data-plate-pages><span data-sheet-page>FACTS</span></div></div>
      <canvas data-other-canvas></canvas>`;
    return (selector: string) => document.querySelector(`[${selector}]`);
  };

  it('takes a wheel on the canvas, and one in a rail that is not in a pane that overflows', () => {
    const at = page();
    const stage = at('data-stage');
    expect(stageTakesWheel(stage, stage)).toBe(true);
    for (const leaf of ['data-ground', 'data-titled', 'data-segment', 'data-ecg-paper']) {
      expect(stageTakesWheel(at(leaf), stage), leaf).toBe(true);
    }
  });

  it('leaves every other surface its own wheel', () => {
    const at = page();
    const stage = at('data-stage');
    // A pane that overflows scrolls, its controls included.
    for (const own of [
      'data-pane-text', 'data-pane-control',
      // The Cell card and its capped register, the byte reader.
      'data-register', 'data-byte',
      // A network card, the PANELS menu, the Jukebox, a phone's sheet and pages.
      'data-net', 'data-menu-row', 'data-jukebox', 'data-sheet-page',
      // Another canvas outside the rails is not the stage.
      'data-other-canvas',
    ]) {
      expect(stageTakesWheel(at(own), stage), own).toBe(false);
    }
    expect(stageTakesWheel(null, stage)).toBe(false);
    expect(stageTakesWheel(stage, null)).toBe(false);
    expect(stageTakesWheel(window, stage)).toBe(false);
  });

  it('gives a pane back to the stage when it stops overflowing, and an inert one never captures', () => {
    const at = page();
    const stage = at('data-stage');
    const pane = document.querySelector('[data-hud-panel="dao"]')!;
    pane.setAttribute('data-scrollable', 'false');
    expect(stageTakesWheel(at('data-pane-text'), stage)).toBe(true);
    pane.setAttribute('data-scrollable', 'true');
    pane.setAttribute('data-hud-inert', '');
    expect(stageTakesWheel(at('data-pane-text'), stage)).toBe(true);
  });
});

// ——— T42: a way home, and a fit that flies ———————————————————————————————

describe('a fit that flies (T42)', () => {
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const fit = { position: [96, 99, 110] as const, target: [-14, 38, 0] as const };
  const away = { position: [-60, 150, -130] as const, target: [25, 30, -8] as const };

  it('lands exactly on the pose, each frame a share of what is left, never past it', () => {
    let pose = { position: [...away.position], target: [...away.target] } as const as typeof away;
    const whole = near(pose.position, fit.position) + near(pose.target, fit.target);
    let left = whole;
    let frames = 0;
    let arrived = false;
    while (!arrived && frames < 600) {
      const step = stepCameraFlight(pose, fit, 1 / 60, false);
      const nextLeft = near(step.pose.position, fit.position) + near(step.pose.target, fit.target);
      expect(nextLeft).toBeLessThan(left + 1e-9);
      pose = step.pose as typeof away;
      left = nextLeft;
      arrived = step.arrived;
      frames += 1;
    }
    expect(arrived).toBe(true);
    expect(pose.position).toEqual([...fit.position]);
    expect(pose.target).toEqual([...fit.target]);
    expect(frames).toBeGreaterThan(40);
    expect(frames).toBeLessThan(150);
    // The first frame is the law's share of the way, not a cut.
    const first = stepCameraFlight(away, fit, 1 / 60, false).pose;
    expect(near(first.target, fit.target) / near(away.target, fit.target)).toBeCloseTo(Math.exp(-6.5 / 60), 9);
  });

  it('circles the target the short way round, never nearer it than the nearer end', () => {
    // Half a turn and a bit apart: the short way is the other way round.
    const aim = [0, 38, 0] as const;
    const from = { position: [-80, 60, -100] as const, target: aim };
    const to = { position: [100, 70, 60] as const, target: aim };
    const floor = Math.min(near(from.position, aim), near(to.position, aim));
    let pose: { position: readonly number[]; target: readonly number[] } = from;
    for (let frame = 0; frame < 400; frame += 1) {
      pose = stepCameraFlight(pose as typeof from, to, 1 / 60, false).pose;
      expect(near(pose.position, aim)).toBeGreaterThan(floor - 1e-9);
    }
    expect(pose.position).toEqual([...to.position]);
  });

  it('is one curve at every refresh rate, and lands at once under reduced motion', () => {
    const at = (hz: number, seconds: number) => {
      let pose: typeof away = away;
      for (let frame = 0; frame < Math.round(seconds * hz); frame += 1) {
        pose = stepCameraFlight(pose, fit, 1 / hz, false).pose as typeof away;
      }
      return pose;
    };
    for (const seconds of [0.1, 0.2, 0.5]) {
      expect(near(at(30, seconds).position, at(60, seconds).position)).toBeLessThan(1e-9);
      expect(near(at(120, seconds).position, at(60, seconds).position)).toBeLessThan(1e-9);
    }
    const reduced = stepCameraFlight(away, fit, 1 / 60, true);
    expect(reduced.arrived).toBe(true);
    expect(reduced.pose.position).toEqual([...fit.position]);
    // No time, no step; a flight with nowhere to go has arrived.
    expect(near(stepCameraFlight(away, fit, 0, false).pose.position, away.position)).toBeLessThan(1e-9);
    expect(stepCameraFlight(fit, fit, 0, false).arrived).toBe(true);
  });
});

describe('a way home (T42, D-3)', () => {
  const key = (overrides: Partial<Parameters<typeof stageHomeKey>[0]> = {}) => ({
    key: 'h', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
    repeat: false, defaultPrevented: false, target: document.body as EventTarget | null,
    ...overrides,
  });

  it('is H, bare, while the keyboard is the stage\'s', () => {
    expect(stageHomeKey(key())).toBe(true);
    // Caps Lock's capital is still the key.
    expect(stageHomeKey(key({ key: 'H' }))).toBe(true);
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      expect(stageHomeKey(key({ key: 'H', [modifier]: true })), modifier).toBe(false);
    }
    expect(stageHomeKey(key({ repeat: true }))).toBe(false);
    expect(stageHomeKey(key({ defaultPrevented: true }))).toBe(false);
    for (const other of ['j', 'Home', 'Escape', '`']) expect(stageHomeKey(key({ key: other }))).toBe(false);
  });

  it('leaves a key to whatever holds the keyboard', () => {
    document.body.innerHTML = `
      <canvas data-stage></canvas><button data-control>×</button>
      <input data-field /><textarea data-area></textarea><select data-select><option>a</option></select>
      <div contenteditable="true"><span data-editable>x</span></div>
      <div role="menu" data-panel-visibility-menu><button role="menuitemcheckbox" data-menu-row>PEER·02</button></div>
      <div role="listbox"><div role="option" data-option>a</div></div>
      <div data-cell-data-reader-dump="true" tabindex="0"><span data-byte>00</span></div>`;
    const at = (attribute: string) => document.querySelector(`[${attribute}]`);
    for (const stage of ['data-stage', 'data-control']) {
      expect(keyboardHeldElsewhere(at(stage)), stage).toBe(false);
      expect(stageHomeKey(key({ target: at(stage) })), stage).toBe(true);
    }
    for (const held of ['data-field', 'data-area', 'data-select', 'data-editable', 'data-menu-row', 'data-option', 'data-byte', 'data-cell-data-reader-dump']) {
      expect(keyboardHeldElsewhere(at(held)), held).toBe(true);
      expect(stageHomeKey(key({ target: at(held) })), held).toBe(false);
    }
    expect(keyboardHeldElsewhere(null)).toBe(false);
    expect(keyboardHeldElsewhere(window)).toBe(false);
  });

  it('is a double-click on empty stage outside every rail panel\'s box, and never a double tap', () => {
    const panels = [
      { left: 14, top: 48, right: 384, bottom: 548 },
      { left: 1574, top: 48, right: 1906, bottom: 400 },
    ];
    expect(stageHomeDoubleClick(960, 150, 'mouse', panels)).toBe(true);
    expect(stageHomeDoubleClick(960, 150, 'pen', panels)).toBe(true);
    expect(stageHomeDoubleClick(960, 150, undefined, panels)).toBe(true);
    // A panel's ground passes the pointer to the stage: not home.
    expect(stageHomeDoubleClick(60, 87, 'mouse', panels)).toBe(false);
    expect(stageHomeDoubleClick(384, 548, 'mouse', panels)).toBe(false);
    expect(stageHomeDoubleClick(1600, 401, 'mouse', panels)).toBe(true);
    expect(stageHomeDoubleClick(960, 150, 'touch', panels)).toBe(false);
    expect(stageHomeDoubleClick(960, 150, 'mouse', [])).toBe(true);
  });
});
