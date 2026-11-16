// What stands at the stage's centre while a phone's sheet covers part of the
// stage: the band the sheet leaves (the band the picture slides into, T9), and
// the GL-loss notice standing in it rather than across the sheet's edge.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PhoneSheetBox } from '@cknerv/ui';

import { phoneSheetBand, stageViewOffset } from '../src/stage-view-offset';
import { GlContextLostNotice, StageNoticeBand, stageNoticePlacement } from '../src/StageNotice';

const APP_SOURCE = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

/** The frames the HUD publishes at the review's geometries (canvas coords). */
const PORTRAIT = { width: 393, height: 659, hole: { left: 0, right: 393, top: 44, bottom: 599 } };
const LANDSCAPE = { width: 852, height: 393, hole: { left: 59, right: 793, top: 44, bottom: 328 } };

/** The sheets as measured live (T8b): CKB·01 under the stage at 393×659, and
 *  any sheet beside it at 852×393. */
const UNDER: PhoneSheetBox = { dock: 'bottom', left: 0, top: 319, right: 393, bottom: 599 };
const BESIDE: PhoneSheetBox = { dock: 'right', left: 433, top: 44, right: 793, bottom: 372 };

afterEach(cleanup);

describe('phoneSheetBand — the stage a phone\'s sheet leaves', () => {
  it('is the whole hole with no sheet open, and the screen\'s rows where the hole states none', () => {
    expect(phoneSheetBand(null, LANDSCAPE, LANDSCAPE.hole)).toEqual(LANDSCAPE.hole);
    expect(phoneSheetBand(null, PORTRAIT, { left: 0, right: 393 })).toEqual({ left: 0, top: 0, right: 393, bottom: 659 });
  });

  it('ends at the sheet\'s top under the stage, and at its left edge beside it', () => {
    expect(phoneSheetBand(UNDER, PORTRAIT, PORTRAIT.hole)).toEqual({ left: 0, top: 44, right: 393, bottom: 319 });
    expect(phoneSheetBand(BESIDE, LANDSCAPE, LANDSCAPE.hole)).toEqual({ left: 59, top: 44, right: 433, bottom: 328 });
  });

  it('holds a sheet\'s edge to the hole, so the band is never inverted', () => {
    expect(phoneSheetBand({ ...UNDER, top: 10 }, PORTRAIT, PORTRAIT.hole).bottom).toBe(44);
    expect(phoneSheetBand({ ...UNDER, top: 640 }, PORTRAIT, PORTRAIT.hole).bottom).toBe(599);
    expect(phoneSheetBand({ ...BESIDE, left: 20 }, LANDSCAPE, LANDSCAPE.hole).right).toBe(59);
  });

  it('is the band the picture slides into: the offset is the hole\'s centre less the band\'s', () => {
    for (const [sheet, frame] of [[UNDER, PORTRAIT], [BESIDE, LANDSCAPE]] as const) {
      const band = phoneSheetBand(sheet, frame, frame.hole);
      const offset = stageViewOffset(sheet, frame, frame.hole);
      expect(offset.x).toBeCloseTo((frame.hole.left + frame.hole.right) / 2 - (band.left + band.right) / 2, 9);
      expect(offset.y).toBeCloseTo((frame.hole.top + frame.hole.bottom) / 2 - (band.top + band.bottom) / 2, 9);
    }
  });
});

describe('the GL-loss notice stands in the band a sheet leaves', () => {
  it('centres itself in the band, no wider than the band less its sides', () => {
    // Beside the stage at 852×393: the band 59…433 × 44…328.
    expect(stageNoticePlacement(phoneSheetBand(BESIDE, LANDSCAPE, LANDSCAPE.hole)))
      .toEqual({ left: 246, top: 186, maxWidth: 326 });
    // Under the stage at 393×659: the band 0…393 × 44…319.
    expect(stageNoticePlacement(phoneSheetBand(UNDER, PORTRAIT, PORTRAIT.hole)))
      .toEqual({ left: 196.5, top: 181.5, maxWidth: 345 });
    // A wide band keeps the notice's own 420 px measure.
    expect(stageNoticePlacement({ left: 0, top: 0, right: 1000, bottom: 500 }).maxWidth).toBe(420);
    expect(stageNoticePlacement({ left: 0, top: 0, right: 30, bottom: 500 }).maxWidth).toBe(0);
  });

  it('reads the band from the page that knows where its sheet stands', () => {
    const band = phoneSheetBand(BESIDE, LANDSCAPE, LANDSCAPE.hole);
    const { container } = render(
      <StageNoticeBand.Provider value={band}><GlContextLostNotice /></StageNoticeBand.Provider>,
    );
    const notice = container.querySelector('[data-gl-context="lost"]') as HTMLElement;
    expect(notice.style.left).toBe('246px');
    expect(notice.style.top).toBe('186px');
    expect(notice.style.maxWidth).toBe('326px');
    expect(notice.style.transform).toBe('translate(-50%, -50%)');
    expect(notice.style.position).toBe('fixed');
  });

  it('keeps the page\'s centre with no band, as it always did', () => {
    const { container } = render(
      <StageNoticeBand.Provider value={null}><GlContextLostNotice /></StageNoticeBand.Provider>,
    );
    const notice = container.querySelector('[data-gl-context="lost"]') as HTMLElement;
    expect(notice.style.left).toBe('50%');
    expect(notice.style.top).toBe('50%');
    // (`min(420px, calc(100vw - 48px))` — jsdom drops `calc()`; the source pins it.)
    expect(readFileSync(resolve(process.cwd(), 'src/StageNotice.tsx'), 'utf8'))
      .toContain("{ left: '50%', top: '50%', maxWidth: 'min(420px, calc(100vw - 48px))' }");
  });

  it('is handed, by App, the band the stage\'s picture slides into', () => {
    expect(APP_SOURCE).toContain('phoneSheetBand(phoneSheetBox, cameraFrame, cameraFrame.hole)');
    const notice = APP_SOURCE.slice(APP_SOURCE.indexOf('<StageNoticeBand.Provider value={stageNoticeBand}>'));
    expect(notice.indexOf('{glContextLost ? <GlContextLostNotice /> : null}')).toBeGreaterThan(0);
    expect(notice.indexOf('</StageNoticeBand.Provider>')).toBeGreaterThan(notice.indexOf('<GlContextLostNotice />'));
  });
});
