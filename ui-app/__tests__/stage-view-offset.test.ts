import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { PhoneSheetBox } from '@cknerv/ui';
import {
  applyStageViewOffset,
  easeStageViewOffset,
  NO_STAGE_VIEW_OFFSET,
  STAGE_VIEW_OFFSET_TAU_MS,
  stageViewOffset,
} from '../src/stage-view-offset';

/** The frames the HUD publishes at the review's geometries (canvas coords). */
const PORTRAIT = { width: 393, height: 659, hole: { left: 0, right: 393, top: 44, bottom: 599 } };
const TALL = { width: 393, height: 852, hole: { left: 0, right: 393, top: 103, bottom: 758 } };
const LANDSCAPE = { width: 852, height: 393, hole: { left: 59, right: 793, top: 44, bottom: 328 } };

const under = (top: number, frame = PORTRAIT): PhoneSheetBox => ({
  dock: 'bottom', left: 0, top, right: frame.width, bottom: frame.hole.bottom,
});
const beside = (left: number): PhoneSheetBox => ({
  dock: 'right', left, top: 44, right: 793, bottom: 372,
});

describe('stageViewOffset — the stage follows the sheet (T9, D-7)', () => {
  it('is no offset with no sheet open', () => {
    expect(stageViewOffset(null, PORTRAIT, PORTRAIT.hole)).toBe(NO_STAGE_VIEW_OFFSET);
    expect(stageViewOffset(null, LANDSCAPE, LANDSCAPE.hole)).toEqual({ x: 0, y: 0 });
  });

  it('lifts the picture by half of what a sheet under the stage covers (393×659)', () => {
    // CKB·01's sheet, 333 px tall on the 60 px tabs: top 266. Visible band
    // 44…266 (centre 155) against the hole's 44…599 (centre 321.5).
    expect(stageViewOffset(under(266), PORTRAIT, PORTRAIT.hole)).toEqual({ x: 0, y: 166.5 });
    // A short sheet (PEER·02, 180 px): band 44…419.
    expect(stageViewOffset(under(419), PORTRAIT, PORTRAIT.hole)).toEqual({ x: 0, y: 90 });
  });

  it('measures against the hole, not the screen, on a notched phone (393×852, 59/34)', () => {
    expect(stageViewOffset(under(458, TALL), TALL, TALL.hole)).toEqual({ x: 0, y: 150 });
  });

  it('slides the picture left by half of what a sheet beside the stage covers (852×393)', () => {
    // The 360 px sheet stands at x 433 inside the 59…793 safe area.
    expect(stageViewOffset(beside(433), LANDSCAPE, LANDSCAPE.hole)).toEqual({ x: 180, y: 0 });
  });

  it('never moves the picture across the axis the sheet does not dock on', () => {
    expect(stageViewOffset(under(266), PORTRAIT, PORTRAIT.hole).x).toBe(0);
    expect(stageViewOffset(beside(433), LANDSCAPE, LANDSCAPE.hole).y).toBe(0);
  });

  it('caps the slide at half the hole: a sheet as tall as the stage leaves no band', () => {
    expect(stageViewOffset(under(0), PORTRAIT, PORTRAIT.hole)).toEqual({ x: 0, y: (599 - 44) / 2 });
  });

  it('is no offset for a sheet that leaves the hole whole', () => {
    expect(stageViewOffset(under(599), PORTRAIT, PORTRAIT.hole)).toBe(NO_STAGE_VIEW_OFFSET);
    expect(stageViewOffset(beside(793), LANDSCAPE, LANDSCAPE.hole)).toBe(NO_STAGE_VIEW_OFFSET);
  });

  it('reads a hole with no rows as the whole height', () => {
    expect(stageViewOffset(under(359), { width: 393, height: 659 }, { left: 0, right: 393 }))
      .toEqual({ x: 0, y: 150 });
  });
});

describe('easeStageViewOffset — eased over HUD_MOTION', () => {
  it('covers 95 % of the way in the time the sheet takes to arrive', () => {
    let at = { x: 0, y: 0 };
    const target = { x: 0, y: 200 };
    for (let t = 0; t < STAGE_VIEW_OFFSET_TAU_MS * 3; t += 1000 / 60) {
      at = easeStageViewOffset(at, target, 1000 / 60, false);
    }
    expect(at.y).toBeGreaterThan(0.94 * 200);
    expect(at.y).toBeLessThan(200);
  });

  it('arrives exactly, and then stays put at no cost', () => {
    let at = { x: 0, y: 0 };
    const target = { x: 0, y: 200 };
    for (let i = 0; i < 600; i += 1) at = easeStageViewOffset(at, target, 1000 / 60, false);
    expect(at).toBe(target);
    expect(easeStageViewOffset(at, target, 16, false)).toBe(at);
  });

  it('follows a target that moves mid-flight from where the picture is', () => {
    const half = easeStageViewOffset({ x: 0, y: 0 }, { x: 0, y: 200 }, STAGE_VIEW_OFFSET_TAU_MS, false);
    const back = easeStageViewOffset(half, NO_STAGE_VIEW_OFFSET, STAGE_VIEW_OFFSET_TAU_MS, false);
    expect(back.y).toBeGreaterThan(0);
    expect(back.y).toBeLessThan(half.y);
  });

  it('is simply there under reduced motion', () => {
    const target = { x: 180, y: 0 };
    expect(easeStageViewOffset(NO_STAGE_VIEW_OFFSET, target, 16, true)).toBe(target);
  });
});

describe('applyStageViewOffset — a shift of the projection, nothing else (O-11)', () => {
  const camera = (aspect = 393 / 659) => {
    const cam = new PerspectiveCamera(50, aspect, 1, 3000);
    cam.position.set(0, 120, 200);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    return cam;
  };

  it('moves every point on screen by the offset, and keeps the projection\'s scale', () => {
    const cam = camera();
    const point = new Vector3(12, 3, -40);
    const before = point.clone().project(cam);
    const scaleX = cam.projectionMatrix.elements[0];
    const scaleY = cam.projectionMatrix.elements[5];
    const position = cam.position.clone();
    const quaternion = cam.quaternion.clone();
    applyStageViewOffset(cam, { x: 0, y: 166.5 }, 393, 659, null);
    const after = point.clone().project(cam);
    // NDC y is up and spans 2 over the height: lifting the picture 166.5 px
    // adds 2·166.5/659 to every point's NDC y, and leaves its x alone.
    expect(after.y - before.y).toBeCloseTo((2 * 166.5) / 659, 9);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(cam.projectionMatrix.elements[0]).toBe(scaleX);
    expect(cam.projectionMatrix.elements[5]).toBe(scaleY);
    // The pose is not part of it.
    expect(cam.position.equals(position)).toBe(true);
    expect(cam.quaternion.equals(quaternion)).toBe(true);
    expect(cam.aspect).toBeCloseTo(393 / 659, 12);
  });

  it('slides the picture left for a sheet on the right', () => {
    const cam = camera(852 / 393);
    const point = new Vector3(-30, 0, 10);
    const before = point.clone().project(cam);
    applyStageViewOffset(cam, { x: 180, y: 0 }, 852, 393, null);
    const after = point.clone().project(cam);
    expect(after.x - before.x).toBeCloseTo((-2 * 180) / 852, 9);
  });

  it('touches the camera only when something changed, and clears itself at zero', () => {
    const calls: string[] = [];
    const fake = {
      view: null as { enabled: boolean } | null,
      setViewOffset(...args: number[]) { calls.push(`set ${args.join(',')}`); this.view = { enabled: true }; },
      clearViewOffset() { calls.push('clear'); if (this.view) this.view.enabled = false; },
    };
    let last = applyStageViewOffset(fake, { x: 0, y: 90 }, 393, 659, null);
    last = applyStageViewOffset(fake, { x: 0, y: 90 }, 393, 659, last);
    // The canvas resized: the full view follows it.
    last = applyStageViewOffset(fake, { x: 0, y: 90 }, 659, 393, last);
    last = applyStageViewOffset(fake, NO_STAGE_VIEW_OFFSET, 659, 393, last);
    expect(last).toBeNull();
    applyStageViewOffset(fake, NO_STAGE_VIEW_OFFSET, 659, 393, last);
    expect(calls).toEqual(['set 393,659,0,90,393,659', 'set 659,393,0,90,659,393', 'clear']);
  });
});
