// The stage's held word, and the cursor every writer resolves through it.
//
// The cursor over the stage is decided on the CANVAS — OrbitControls takes no
// pointer capture, so the element under the pointer answers for it through a
// drag — and four words publish there now: the Cell picker's hover, the causal
// lens's, the network marks', and the held stage. A hover that changes while
// the stage is held must not write the hand back over it.
import { beforeEach, describe, expect, it } from 'vitest';
import { applyCellPickerHover } from '../../src/components/cellPickerHoverWord';
import { applyStageHeld, stageHeld } from '../../src/components/stageHeldWord';

let canvas: HTMLCanvasElement;

beforeEach(() => {
  document.body.innerHTML = '';
  canvas = document.createElement('canvas');
  document.body.append(canvas);
});

describe('the stage says it is held', () => {
  it('reads grabbing while held, and the arrow again after the release', () => {
    expect(canvas.style.cursor).toBe('');
    expect(applyStageHeld(canvas, true)).toBe(true);
    expect(stageHeld(canvas)).toBe(true);
    expect(canvas.style.cursor).toBe('grabbing');
    expect(applyStageHeld(canvas, false)).toBe(true);
    expect(stageHeld(canvas)).toBe(false);
    expect(canvas.style.cursor).toBe('');
  });

  it('keeps grabbing when a Cell passes under the held pointer, and hands it back at release', () => {
    applyStageHeld(canvas, true);
    applyCellPickerHover(canvas, 42);
    expect(canvas.style.cursor).toBe('grabbing');
    // Released over a Cell: rest is what it always was over one.
    applyStageHeld(canvas, false);
    expect(canvas.style.cursor).toBe('pointer');
  });

  it('writes nothing when the canvas already says it', () => {
    applyStageHeld(canvas, true);
    const observer = new MutationObserver(() => undefined);
    observer.observe(canvas, { attributes: true });
    expect(applyStageHeld(canvas, true)).toBe(false);
    expect(observer.takeRecords()).toEqual([]);
    applyStageHeld(canvas, false);
    observer.takeRecords();
    // A release with nothing held — a click on the HUD — touches nothing.
    expect(applyStageHeld(canvas, false)).toBe(false);
    expect(observer.takeRecords()).toEqual([]);
  });
});
