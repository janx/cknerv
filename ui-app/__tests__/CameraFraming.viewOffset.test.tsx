// THE STAGE FOLLOWS THE SHEET (T9) — CameraFraming's half: the view offset
// the app asks for is eased into the projection, once a frame, and nothing
// else about the camera moves. Its own file because the frame loop here is
// called the way R3F calls it, with the state and the delta.
import { cleanup, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HudCameraFrame } from '@cknerv/ui';
import CameraFraming from '../src/CameraFraming';
import { createOrbitGestureState } from '../src/orbit-gesture-state';
import { fitCameraToHole } from '../src/camera-hole-fit';
import { NO_STAGE_VIEW_OFFSET } from '../src/stage-view-offset';

type FrameState = { camera: PerspectiveCamera; size: { width: number; height: number } };
const runtime = vi.hoisted(() => ({
  camera: null as PerspectiveCamera | null,
  frame: null as ((state: FrameState, delta: number) => void) | null,
}));
vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: { camera: PerspectiveCamera }) => unknown) => selector({ camera: runtime.camera! }),
  useFrame: (callback: (state: FrameState, delta: number) => void) => { runtime.frame = callback; },
}));

const PORTRAIT: HudCameraFrame = { width: 393, height: 659, hole: { left: 0, right: 393, top: 44, bottom: 599 } };
const LANDSCAPE: HudCameraFrame = { width: 852, height: 393, hole: { left: 59, right: 793, top: 44, bottom: 328 } };

beforeEach(() => { runtime.camera = new PerspectiveCamera(50, 393 / 659, 1, 3000); });
afterEach(() => { cleanup(); });

function mount(frame: HudCameraFrame, extra: Partial<ComponentProps<typeof CameraFraming>> = {}) {
  const target = new Vector3();
  const update = vi.fn(() => { runtime.camera!.lookAt(target); });
  const props = {
    frame,
    controlsRef: { current: { target, update } } as unknown as ComponentProps<typeof CameraFraming>['controlsRef'],
    gestureRef: { current: createOrbitGestureState() },
    automationActiveRef: { current: false },
    manualRevision: 0,
    ...extra,
  };
  const view = render(<CameraFraming {...props} />);
  return { props, target, update, view };
}

const run = (frames: number, size = { width: 393, height: 659 }) => {
  for (let i = 0; i < frames; i += 1) runtime.frame!({ camera: runtime.camera!, size }, 1 / 60);
};

describe('CameraFraming — the view offset (T9)', () => {
  it('eases the picture to the offset it is handed, and the pose never moves for it', () => {
    const { target } = mount(PORTRAIT, { viewOffset: { x: 0, y: 166.5 } });
    const position = runtime.camera!.position.clone();
    const quaternion = runtime.camera!.quaternion.clone();
    const aim = target.clone();
    run(1);
    // One frame in, on its way and not there.
    expect(runtime.camera!.view?.enabled).toBe(true);
    expect(runtime.camera!.view!.offsetY).toBeGreaterThan(0);
    expect(runtime.camera!.view!.offsetY).toBeLessThan(166.5);
    run(120);
    expect(runtime.camera!.view).toMatchObject({
      enabled: true, fullWidth: 393, fullHeight: 659, offsetX: 0, offsetY: 166.5, width: 393, height: 659,
    });
    expect(runtime.camera!.position.equals(position)).toBe(true);
    expect(runtime.camera!.quaternion.equals(quaternion)).toBe(true);
    expect(target.equals(aim)).toBe(true);
  });

  it('comes back to no offset when the sheet goes, and leaves no view behind', () => {
    const { props, view } = mount(PORTRAIT, { viewOffset: { x: 0, y: 90 } });
    run(120);
    view.rerender(<CameraFraming {...props} viewOffset={NO_STAGE_VIEW_OFFSET} />);
    run(1);
    expect(runtime.camera!.view!.offsetY).toBeGreaterThan(0);
    run(120);
    expect(runtime.camera!.view?.enabled).toBe(false);
  });

  it('is simply there under reduced motion', () => {
    mount(PORTRAIT, { viewOffset: { x: 0, y: 90 }, reducedMotion: true });
    run(1);
    expect(runtime.camera!.view!.offsetY).toBe(90);
  });

  it('keeps the full view the canvas\'s size when the canvas turns', () => {
    const { props, view } = mount(PORTRAIT, { viewOffset: { x: 0, y: 90 } });
    run(120);
    view.rerender(<CameraFraming {...props} frame={LANDSCAPE} viewOffset={{ x: 180, y: 0 }} />);
    run(120, { width: 852, height: 393 });
    expect(runtime.camera!.view).toMatchObject({
      enabled: true, fullWidth: 852, fullHeight: 393, offsetX: 180, offsetY: 0, width: 852, height: 393,
    });
    expect(runtime.camera!.aspect).toBeCloseTo(852 / 393, 12);
  });

  it('takes no ownership of the camera: an unowned camera is still refitted to a new frame', () => {
    const { props, view, target } = mount(PORTRAIT, { viewOffset: { x: 0, y: 166.5 } });
    run(120);
    const next: HudCameraFrame = { ...PORTRAIT, hole: { ...PORTRAIT.hole, bottom: 560 } };
    view.rerender(<CameraFraming {...props} frame={next} viewOffset={{ x: 0, y: 166.5 }} />);
    const fit = fitCameraToHole({ hole: next.hole, viewportWidth: next.width, viewportHeight: next.height, fov: 50 });
    expect(runtime.camera!.position.x).toBeCloseTo(fit.position[0], 9);
    expect(runtime.camera!.position.z).toBeCloseTo(fit.position[2], 9);
    expect(target.x).toBeCloseTo(fit.targetX, 9);
  });

  it('costs nothing with no sheet: no view is ever made', () => {
    mount(PORTRAIT);
    run(30);
    expect(runtime.camera!.view).toBeNull();
  });
});

describe('CameraFraming — a selection\'s slide follows its Cell (T12)', () => {
  it('takes the follow channel over the sheet\'s offset while it is active, and eases into it', () => {
    const follow = { active: true, x: 0, y: -120 };
    const { target } = mount(PORTRAIT, { follow });
    const position = runtime.camera!.position.clone();
    const aim = target.clone();
    run(1);
    expect(runtime.camera!.view!.offsetY).toBeLessThan(0);
    expect(runtime.camera!.view!.offsetY).toBeGreaterThan(-120);
    run(120);
    expect(runtime.camera!.view).toMatchObject({ enabled: true, offsetX: 0, offsetY: -120 });
    // A slide is not a pose (D-7, D-8).
    expect(runtime.camera!.position.equals(position)).toBe(true);
    expect(target.equals(aim)).toBe(true);
  });

  it('reads the channel once a frame, so a target the colony keeps moving is followed without a render', () => {
    const follow = { active: true, x: 0, y: -120 };
    mount(PORTRAIT, { follow });
    run(120);
    // The anchor writes the channel in place, every frame; nothing re-renders.
    for (let frame = 0; frame < 60; frame += 1) {
      follow.y -= 0.075;
      follow.x += 0.04;
      run(1);
    }
    run(120);
    expect(runtime.camera!.view!.offsetY).toBeCloseTo(-124.5, 6);
    expect(runtime.camera!.view!.offsetX).toBeCloseTo(2.4, 6);
  });

  it('never lets the picture alias the channel: a target that jumps is eased into, not copied', () => {
    const follow = { active: true, x: 0, y: 40 };
    mount(PORTRAIT, { follow });
    run(200);
    expect(runtime.camera!.view!.offsetY).toBe(40);
    follow.y = 200;
    run(1);
    expect(runtime.camera!.view!.offsetY).toBeGreaterThan(40);
    expect(runtime.camera!.view!.offsetY).toBeLessThan(200);
  });

  it('goes home when the channel goes inactive, and the sheet\'s branch stands when it is handed none', () => {
    const follow = { active: true, x: 0, y: -120 };
    const { props, view } = mount(PORTRAIT, { follow });
    run(120);
    follow.active = false;
    run(120);
    expect(runtime.camera!.view?.enabled).toBe(false);
    // The app hands no channel while a sheet is open: the sheet's offset rules.
    follow.active = true;
    view.rerender(<CameraFraming {...props} follow={null} viewOffset={{ x: 0, y: 90 }} />);
    run(120);
    expect(runtime.camera!.view!.offsetY).toBe(90);
  });
});
