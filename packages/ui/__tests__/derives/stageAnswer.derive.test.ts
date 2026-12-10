import { describe, expect, it } from 'vitest';
import {
  STAGE_ANSWER_RATE,
  makeStageHoverSlots,
  stageAnswerEase,
  stepStageHover,
} from '../../src/derives/stageAnswer.derive';
import { HUD_MOTION } from '../../src/components/hud/hudTheme';

const FRAME = 1 / 60;

/** Run the ease from `from` toward `to` at a fixed frame, returning every value. */
function walk(from: number, to: number, dt: number, frames: number): number[] {
  const out = [from];
  let v = from;
  for (let i = 0; i < frames; i += 1) {
    v = stageAnswerEase(v, to, dt);
    out.push(v);
  }
  return out;
}

describe('a stage mark answers on one clock', () => {
  it('moves monotonically toward its target and never passes it', () => {
    for (const [from, to] of [[0, 1], [1, 0], [0.52, 0.92], [1.85, 0.52]] as const) {
      const values = walk(from, to, FRAME, 90);
      for (let i = 1; i < values.length; i += 1) {
        const before = Math.abs(to - values[i - 1]);
        const after = Math.abs(to - values[i]);
        expect(after).toBeLessThanOrEqual(before);
        // Never overshoots: every value stays on the side it started.
        expect(Math.sign(to - values[i]) * Math.sign(to - from)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('reaches its target, exactly, in a bounded number of frames', () => {
    const values = walk(0, 1, FRAME, 60);
    expect(values.at(-1)).toBe(1);
    // …and stays there: a converged mark is not written again.
    expect(stageAnswerEase(1, 1, FRAME)).toBe(1);
  });

  it('does not step: the first frame of an answer is a small part of it', () => {
    // The defect: `uHover.w` went 0 → 1 between two frames. One 60 Hz frame of
    // the answer is under a fifth of it, and one 120 Hz frame under a tenth.
    expect(stageAnswerEase(0, 1, FRAME)).toBeLessThan(0.2);
    expect(stageAnswerEase(0, 1, 1 / 120)).toBeLessThan(0.1);
    expect(stageAnswerEase(1, 0, FRAME)).toBeGreaterThan(0.8);
  });

  it('is the ladder\'s flip, on the stage: three quarters there when a flip has passed', () => {
    const frames = Math.round(HUD_MOTION.flip / 1000 / FRAME);
    const atFlip = walk(0, 1, FRAME, frames).at(-1)!;
    expect(atFlip).toBeGreaterThan(0.7);
    expect(atFlip).toBeLessThan(0.9);
    expect(STAGE_ANSWER_RATE).toBe(12);
  });

  it('answers on the same clock at every refresh rate', () => {
    // Two frames of dt land where one frame of 2·dt does — 60 Hz and 120 Hz
    // reach the same weight at the same wall time.
    const at60 = walk(0, 1, 1 / 60, 9).at(-1)!;
    const at120 = walk(0, 1, 1 / 120, 18).at(-1)!;
    const at30 = walk(0, 1, 1 / 30, 6).at(-1)!;
    const at60b = walk(0, 1, 1 / 60, 12).at(-1)!;
    expect(Math.abs(at60 - at120)).toBeLessThan(1e-9);
    expect(Math.abs(at30 - at60b)).toBeLessThan(1e-9);
  });

  it('shows the end under reduced motion, and takes no step on a bad delta', () => {
    expect(stageAnswerEase(0, 1, FRAME, true)).toBe(1);
    expect(stageAnswerEase(0.7, 0, FRAME, true)).toBe(0);
    expect(stageAnswerEase(0.3, 1, Number.NaN)).toBe(0.3);
    expect(stageAnswerEase(0.3, 1, -1)).toBe(0.3);
    // A backgrounded tab's first frame back is a bounded step, not a jump.
    expect(stageAnswerEase(0, 1, 30)).toBe(stageAnswerEase(0, 1, 0.1));
  });
});

describe('a tier hands its hover from one mark to the next without a step', () => {
  const A: [number, number, number] = [10, 0, 4];
  const B: [number, number, number] = [-6, 0, 9];

  it('lights the mark under the pointer from zero', () => {
    const slots = makeStageHoverSlots();
    expect(stepStageHover(slots, 'A', A, FRAME)).toBe(true);
    expect(slots.on.key).toBe('A');
    expect([slots.on.x, slots.on.y, slots.on.z]).toEqual(A);
    expect(slots.on.w).toBeGreaterThan(0);
    expect(slots.on.w).toBeLessThan(0.2);
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'A', A, FRAME);
    expect(slots.on.w).toBe(1);
    // Converged and unmoved: nothing for a draw to re-read.
    expect(stepStageHover(slots, 'A', A, FRAME)).toBe(false);
  });

  it('lets the mark it left fall from where it was, at its own position', () => {
    const slots = makeStageHoverSlots();
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'A', A, FRAME);
    stepStageHover(slots, 'B', B, FRAME);
    expect(slots.on.key).toBe('B');
    expect(slots.on.w).toBeLessThan(0.2);
    expect(slots.off.key).toBe('A');
    expect([slots.off.x, slots.off.y, slots.off.z]).toEqual(A);
    expect(slots.off.w).toBeGreaterThan(0.8);
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'B', B, FRAME);
    expect(slots.off.w).toBe(0);
    expect(slots.off.key).toBeNull();
    expect(slots.on.w).toBe(1);
  });

  it('lets the last mark fall when the pointer leaves every mark', () => {
    const slots = makeStageHoverSlots();
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'A', A, FRAME);
    stepStageHover(slots, null, null, FRAME);
    expect(slots.on.key).toBeNull();
    expect(slots.on.w).toBe(0);
    expect(slots.off.key).toBe('A');
    expect(slots.off.w).toBeGreaterThan(0.8);
    expect(slots.off.w).toBeLessThan(1);
  });

  it('a mark the pointer returns to rises from where it had fallen, never from zero', () => {
    const slots = makeStageHoverSlots();
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'A', A, FRAME);
    for (let i = 0; i < 3; i += 1) stepStageHover(slots, 'B', B, FRAME);
    const aLeft = slots.off.w;
    const bHad = slots.on.w;
    stepStageHover(slots, 'A', A, FRAME);
    expect(slots.on.key).toBe('A');
    expect(slots.on.w).toBeGreaterThan(aLeft);
    expect(slots.off.key).toBe('B');
    expect(slots.off.w).toBeLessThan(bHad);
    expect(slots.off.w).toBeGreaterThan(0);
  });

  it('keeps the brighter of two falling marks when a third is reached', () => {
    const slots = makeStageHoverSlots();
    for (let i = 0; i < 60; i += 1) stepStageHover(slots, 'A', A, FRAME);
    stepStageHover(slots, 'B', B, FRAME); // A falls from ~1, B barely risen
    stepStageHover(slots, 'C', [0, 0, 0], FRAME);
    expect(slots.on.key).toBe('C');
    expect(slots.off.key).toBe('A');
  });

  it('treats a hovered mark with no place as no hover', () => {
    const slots = makeStageHoverSlots();
    stepStageHover(slots, 'gone', null, FRAME);
    expect(slots.on.key).toBeNull();
    expect(slots.on.w).toBe(0);
  });

  it('shows the end under reduced motion', () => {
    const slots = makeStageHoverSlots();
    stepStageHover(slots, 'A', A, FRAME, true);
    expect(slots.on.w).toBe(1);
    stepStageHover(slots, 'B', B, FRAME, true);
    expect(slots.on.w).toBe(1);
    expect(slots.off.w).toBe(0);
    expect(slots.off.key).toBeNull();
  });
});
