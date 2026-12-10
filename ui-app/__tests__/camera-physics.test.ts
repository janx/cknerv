import { describe, expect, it } from 'vitest';

import {
  CAMERA_MAX_STEP_SECONDS,
  ORBIT_DAMPING_PER_60HZ_FRAME,
  ORBIT_PHYSICS_FRAME_PRIORITY,
  orbitDampingForDelta,
} from '../src/camera-physics';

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
