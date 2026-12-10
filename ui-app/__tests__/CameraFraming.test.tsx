import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CameraFraming, { cameraPose, useInitialStageCamera } from '../src/CameraFraming';
import { createOrbitGestureState } from '../src/orbit-gesture-state';
import { fitCameraToHole } from '../src/camera-hole-fit';
import { CELLS_Y, type HudCameraFrame } from '@cknerv/ui';

const runtime = vi.hoisted(() => ({
  camera: null as PerspectiveCamera | null,
  frame: null as ((state?: unknown, delta?: number) => void) | null,
}));
vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: { camera: PerspectiveCamera }) => unknown) => selector({ camera: runtime.camera! }),
  useFrame: (callback: (state?: unknown, delta?: number) => void) => { runtime.frame = callback; },
}));
/** R3F's frame, as the loop calls it, at 60 Hz. */
const frames = (count: number, delta = 1 / 60) => act(() => { for (let i = 0; i < count; i++) runtime.frame!(undefined, delta); });

const wide: HudCameraFrame = { width: 1920, height: 1080, hole: { left: 384, right: 1574 } };
const narrow: HudCameraFrame = { width: 1440, height: 900, hole: { left: 312, right: 1186 } };

function expectPose(camera: PerspectiveCamera, target: Vector3, frame: HudCameraFrame) {
  const fit = fitCameraToHole({ hole: frame.hole, viewportWidth: frame.width, viewportHeight: frame.height, fov: 50 });
  expect(camera.position.toArray()).toEqual([fit.position[0], fit.position[1] + CELLS_Y, fit.position[2]]);
  expect(target.toArray()).toEqual([fit.targetX, CELLS_Y, 0]);
  const forward = target.clone().sub(camera.position).normalize();
  expect(camera.getWorldDirection(new Vector3()).distanceTo(forward)).toBeLessThan(1e-12);
  expect(camera.fov).toBe(50);
}

beforeEach(() => { runtime.camera = new PerspectiveCamera(50, 1920 / 1080, 1, 3000); });
afterEach(() => { cleanup(); });

describe('initial camera', () => {
  it.each([wide, narrow])('is already fitted before its first rendered frame ($width px)', (frame) => {
    const { result, rerender } = renderHook(({ layout }) => useInitialStageCamera(layout), {
      initialProps: { layout: null as HudCameraFrame | null },
    });
    expect(result.current).toBeNull();
    rerender({ layout: frame });
    const initial = result.current!;
    expectPose(initial.camera, new Vector3(...initial.target), frame);
    expect(initial.camera.aspect).toBe(frame.width / frame.height);
    expect(initial.camera.near).toBe(1);
    expect(initial.camera.far).toBe(3000);
    // Props used to initialize R3F and OrbitControls must remain stable even
    // when a later frame arrives: the controller decides whether it may fit.
    initial.camera.position.set(10, 20, 30);
    rerender({ layout: { ...frame, width: frame.width + 100 } });
    expect(result.current).toBe(initial);
    expect(initial.camera.position.toArray()).toEqual([10, 20, 30]);
  });
});

function setup(extra: Partial<ComponentProps<typeof CameraFraming>> = {}) {
  const target = new Vector3();
  const update = vi.fn(() => { runtime.camera!.lookAt(target); });
  const controlsRef = { current: { target, update } } as unknown as ComponentProps<typeof CameraFraming>['controlsRef'];
  const props = {
    frame: wide,
    controlsRef,
    gestureRef: { current: createOrbitGestureState() },
    automationActiveRef: { current: false },
    manualRevision: 0,
    flightActiveRef: { current: false },
    ...extra,
  };
  return { props, target, update, view: render(<CameraFraming {...props} />) };
}

describe('subsequent camera framing', () => {
  it('fits before paint and remains still across rendering and data updates', () => {
    const { props, target, update, view } = setup();
    expectPose(runtime.camera!, target, wide);
    const position = runtime.camera!.position.clone();
    const quaternion = runtime.camera!.quaternion.clone();
    const projection = runtime.camera!.projectionMatrix.clone();
    view.rerender(<CameraFraming {...props} />);
    act(() => { for (let i = 0; i < 120; i++) runtime.frame!(); });
    expect(update).toHaveBeenCalledTimes(1);
    expect(runtime.camera!.position).toEqual(position);
    expect(runtime.camera!.quaternion.toArray()).toEqual(quaternion.toArray());
    expect(runtime.camera!.projectionMatrix).toEqual(projection);
    // A panel or window change re-fits the camera nobody has taken — by a
    // flight now, not a cut (T42): nothing has moved on the commit…
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    expect(runtime.camera!.position).toEqual(position);
    expect(update).toHaveBeenCalledTimes(1);
    // …and the frames carry it to the new fit, exactly.
    frames(240);
    expectPose(runtime.camera!, target, narrow);
  });

  it.each(['gesture', 'flight', 'completed gesture'] as const)('keeps user ownership after a %s ends', (kind) => {
    const { props, update, view } = setup();
    if (kind === 'gesture') props.gestureRef.current.active = true;
    if (kind === 'flight') props.automationActiveRef.current = true;
    if (kind === 'completed gesture') props.manualRevision = 1;
    view.rerender(<CameraFraming {...props} />);
    act(() => runtime.frame!());
    props.gestureRef.current.active = false;
    props.automationActiveRef.current = false;
    runtime.camera!.position.set(10, 20, 30);
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    expect(runtime.camera!.position.toArray()).toEqual([10, 20, 30]);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe('a fit that flies, and a way home (T42)', () => {
  const gapTo = (frame: HudCameraFrame, target: Vector3) => {
    const pose = cameraPose(frame);
    return runtime.camera!.position.distanceTo(new Vector3(...pose.position))
      + target.distanceTo(new Vector3(...pose.target));
  };

  it('flies an un-owned camera to a new frame\'s fit, a part of the way each frame, and lands on it', () => {
    const { props, view, target, update } = setup();
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    const whole = gapTo(narrow, target);
    expect(whole).toBeGreaterThan(1);
    let gap = whole;
    let largest = 0;
    let flying = 0;
    for (let frame = 0; frame < 240 && gap > 0; frame += 1) {
      frames(1);
      const next = gapTo(narrow, target);
      expect(next).toBeLessThan(gap);
      largest = Math.max(largest, (gap - next) / whole);
      if (props.flightActiveRef.current) flying += 1;
      gap = next;
    }
    // No frame carries more than the law's first share (6.5/s at 60 Hz).
    expect(largest).toBeLessThan(0.12);
    expect(flying).toBeGreaterThan(30);
    expectPose(runtime.camera!, target, narrow);
    expect(props.flightActiveRef.current).toBe(false);
    // Every frame of it went through the controls, so each was a reported change.
    expect(update.mock.calls.length).toBeGreaterThan(flying);
  });

  it('lands a re-fit at once under reduced motion', () => {
    const { props, view, target } = setup({ reducedMotion: true });
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    expectPose(runtime.camera!, target, narrow);
    expect(props.flightActiveRef.current).toBe(false);
  });

  it('ends the flight where it stands when a hand takes the camera, and keeps it the hand\'s', () => {
    const { props, view, target } = setup();
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    frames(5);
    props.gestureRef.current.active = true;
    frames(1);
    const held = runtime.camera!.position.clone();
    frames(60);
    expect(runtime.camera!.position).toEqual(held);
    expect(props.flightActiveRef.current).toBe(false);
    expect(gapTo(narrow, target)).toBeGreaterThan(0.1);
  });

  it('flies an owned camera home to the fitted pose and hands it back to the frame', () => {
    const { props, view, target } = setup({ manualRevision: 1 });
    // The reader has taken the camera and moved it.
    runtime.camera!.position.set(40, 90, -120);
    target.set(12, 30, 5);
    view.rerender(<CameraFraming {...props} frame={narrow} />);
    expect(runtime.camera!.position.toArray()).toEqual([40, 90, -120]);
    // HOME.
    view.rerender(<CameraFraming {...props} frame={narrow} homeRevision={1} />);
    frames(1);
    expect(props.flightActiveRef.current).toBe(true);
    frames(300);
    expectPose(runtime.camera!, target, narrow);
    // The frame's again: the next change of frame re-fits it…
    view.rerender(<CameraFraming {...props} frame={wide} homeRevision={1} />);
    frames(300);
    expectPose(runtime.camera!, target, wide);
    // …until a hand takes it once more.
    view.rerender(<CameraFraming {...props} frame={wide} homeRevision={1} manualRevision={2} />);
    runtime.camera!.position.set(10, 20, 30);
    view.rerender(<CameraFraming {...props} frame={narrow} homeRevision={1} manualRevision={2} />);
    frames(60);
    expect(runtime.camera!.position.toArray()).toEqual([10, 20, 30]);
  });

  it('flies home around the target, never through it', () => {
    // From the far side of the stage, the camera swings round the galaxy at
    // a distance never under the nearer of its two ends.
    const { props, view, target } = setup({ manualRevision: 1 });
    const home = cameraPose(wide);
    const aim = new Vector3(...home.target);
    const reach = new Vector3(...home.position).distanceTo(aim);
    runtime.camera!.position.set(aim.x - (home.position[0] - aim.x), home.position[1], aim.z - (home.position[2] - aim.z));
    target.copy(aim);
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    let nearest = Number.POSITIVE_INFINITY;
    for (let frame = 0; frame < 300; frame += 1) {
      frames(1);
      nearest = Math.min(nearest, runtime.camera!.position.distanceTo(target));
    }
    expect(nearest).toBeGreaterThan(reach - 1e-6);
    expectPose(runtime.camera!, target, wide);
  });

  it('lands HOME at once under reduced motion', () => {
    const { props, view, target } = setup({ manualRevision: 1, reducedMotion: true });
    runtime.camera!.position.set(40, 90, -120);
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    expectPose(runtime.camera!, target, wide);
  });
});

describe('HOME wins over the route flight it ends (I-a2)', () => {
  const gapTo = (frame: HudCameraFrame, target: Vector3) => {
    const pose = cameraPose(frame);
    return runtime.camera!.position.distanceTo(new Vector3(...pose.position))
      + target.distanceTo(new Vector3(...pose.target));
  };
  /** A route flight has the camera: its flag is up, and it has carried the
   *  camera away from the fitted pose. */
  const routeFlightHasTheCamera = (extra: Partial<ComponentProps<typeof CameraFraming>> = {}) => {
    const harness = setup(extra);
    harness.props.automationActiveRef.current = true;
    frames(1);
    runtime.camera!.position.set(40, 90, -120);
    harness.target.set(12, 30, 5);
    return harness;
  };

  it('flies home though the route camera\'s flag is still up for a frame or two after HOME, and gives the camera back to the frame', () => {
    // The route camera hears HOME in a passive effect and lowers its flag in
    // its next frame: a frame can fall between, and it still reads the flag up.
    const { props, view, target } = routeFlightHasTheCamera();
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    const whole = gapTo(wide, target);
    frames(2);
    expect(props.flightActiveRef.current).toBe(true);
    expect(gapTo(wide, target)).toBeLessThan(whole);
    props.automationActiveRef.current = false;
    frames(300);
    expectPose(runtime.camera!, target, wide);
    expect(props.flightActiveRef.current).toBe(false);
    // The frame's again: the next change of frame re-fits it.
    view.rerender(<CameraFraming {...props} frame={narrow} homeRevision={1} />);
    frames(300);
    expectPose(runtime.camera!, target, narrow);
  });

  it('gives the camera to a route flight that starts after HOME, and ends the HOME flight where it stands', () => {
    const { props, view, target } = routeFlightHasTheCamera();
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    frames(1);
    // The flight HOME ended is over: its flag is seen down, and HOME flies on.
    props.automationActiveRef.current = false;
    const before = gapTo(wide, target);
    frames(5);
    expect(props.flightActiveRef.current).toBe(true);
    expect(gapTo(wide, target)).toBeLessThan(before);
    // A NEW route flight: the flag rises again, and takes the camera.
    props.automationActiveRef.current = true;
    frames(1);
    expect(props.flightActiveRef.current).toBe(false);
    const held = runtime.camera!.position.clone();
    frames(60);
    expect(runtime.camera!.position).toEqual(held);
    expect(gapTo(wide, target)).toBeGreaterThan(0.1);
    // …and keeps it once it is over, as any route flight does.
    props.automationActiveRef.current = false;
    view.rerender(<CameraFraming {...props} frame={narrow} homeRevision={1} />);
    frames(60);
    expect(runtime.camera!.position).toEqual(held);
  });

  it('gives the camera to a hand at once, the route camera\'s flag still up or not', () => {
    const { props, view, target } = routeFlightHasTheCamera();
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    frames(1);
    props.gestureRef.current.active = true;
    frames(1);
    expect(props.flightActiveRef.current).toBe(false);
    const held = runtime.camera!.position.clone();
    props.automationActiveRef.current = false;
    frames(60);
    expect(runtime.camera!.position).toEqual(held);
    expect(gapTo(wide, target)).toBeGreaterThan(0.1);
  });

  it('lands HOME at once under reduced motion, and keeps it the frame\'s through the route camera\'s last flagged frames', () => {
    const { props, view, target } = routeFlightHasTheCamera({ reducedMotion: true });
    view.rerender(<CameraFraming {...props} homeRevision={1} />);
    expectPose(runtime.camera!, target, wide);
    frames(2);
    expectPose(runtime.camera!, target, wide);
    expect(props.flightActiveRef.current).toBe(false);
    props.automationActiveRef.current = false;
    frames(1);
    // A change of frame re-fits it, at once: nothing travels.
    view.rerender(<CameraFraming {...props} frame={narrow} homeRevision={1} />);
    expectPose(runtime.camera!, target, narrow);
    frames(1);
    expect(props.flightActiveRef.current).toBe(false);
  });
});
