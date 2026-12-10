import { describe, it, expect } from 'vitest';
import {
  ECG_NOW_EDGE_ALPHA,
  ECG_NOW_EDGE_PX,
  ECG_PAPER_HEIGHT_PX,
  alignedFracs,
  beatProfile,
  drawStripChart,
  ecgCanvasSize,
  ecgPaperRatio,
  ecgSampleGrid,
  ECG_SPAN_BEATS,
  reconstructArrivals,
  windowMax,
} from '../../../src/components/hud/ecgTrace';

describe('reconstructArrivals', () => {
  it('returns [] when there is no last arrival', () => {
    expect(reconstructArrivals([100, 200], null)).toEqual([]);
    expect(reconstructArrivals([], undefined)).toEqual([]);
  });
  it('reverse-cumsums intervals back from the last arrival (ascending)', () => {
    expect(reconstructArrivals([], 1000)).toEqual([1000]);
    expect(reconstructArrivals([100, 200], 1000)).toEqual([700, 800, 1000]);
  });
  it('skips invalid intervals', () => {
    expect(reconstructArrivals([NaN, 200], 1000)).toEqual([800, 1000]);
  });
});

describe('beatProfile', () => {
  it('is zero outside the beat window', () => {
    expect(beatProfile(-1)).toBe(0);
    expect(beatProfile(5)).toBe(0);
  });
  it('peaks at the R deflection', () => {
    expect(beatProfile(0.17)).toBeGreaterThan(0.9);
    expect(beatProfile(0.17)).toBeGreaterThan(beatProfile(0.02));
  });
  it('has a small positive P bump', () => {
    expect(beatProfile(0.02)).toBeGreaterThan(0);
    expect(beatProfile(0.02)).toBeLessThan(0.3);
  });
});

describe('windowMax', () => {
  it('returns the max with a floor of 1', () => {
    expect(windowMax([100, 500, 200])).toBe(500);
    expect(windowMax([])).toBe(1);
    expect(windowMax([0, 0])).toBe(1);
    expect(windowMax([NaN, 300])).toBe(300);
  });
});

describe('alignedFracs', () => {
  it('aligns newest-first and normalizes by window max', () => {
    // sizes/txCounts newest LAST; result newest FIRST
    const r = alignedFracs([100, 200, 400], [1, 5, 10], 3);
    expect(r[0]).toEqual({ sizeFrac: 1, txFrac: 1 });            // newest: 400/400, 10/10
    expect(r[1].sizeFrac).toBeCloseTo(0.5);                       // 200/400
    expect(r[2].sizeFrac).toBeCloseTo(0.25);                      // 100/400
  });
  it('defaults to 0.5 when arrays are shorter than nBeats', () => {
    const r = alignedFracs([400], [10], 3);
    expect(r[0]).toEqual({ sizeFrac: 1, txFrac: 1 });
    expect(r[1]).toEqual({ sizeFrac: 0.5, txFrac: 0.5 });
    expect(r[2]).toEqual({ sizeFrac: 0.5, txFrac: 0.5 });
  });
});

describe('ecgPaperRatio — the paper under a phone sheet\'s zoom', () => {
  it('is the display\'s ratio wherever nothing is zoomed', () => {
    expect(ecgPaperRatio(2, 1)).toBe(2);
    expect(ecgPaperRatio(1.5, undefined)).toBe(1.5);
  });

  it('draws the bitmap as many pixels as the zoomed box stands in', () => {
    // ECG·04 in a 393 px phone's sheet: ×1.265 at dpr 2. Its canvas reports
    // 170 unzoomed CSS px and stands in 217 — 434 device pixels.
    const paper = ecgCanvasSize(170, ecgPaperRatio(2, 1.265));
    expect(paper.bitmapWidth).toBe(430);
    expect(paper.cssWidth).toBe(170);
    expect(paper.scale).toBeCloseTo(2.53, 9);
  });

  it('counts a zoom that is not a size as none', () => {
    expect(ecgPaperRatio(2, 0)).toBe(2);
    expect(ecgPaperRatio(2, Number.NaN)).toBe(2);
    expect(ecgPaperRatio(2, -1)).toBe(2);
  });
});

describe('ecgCanvasSize', () => {
  it('takes the paper from the element and the bitmap from the display', () => {
    // The box the rail leaves this canvas at 1920, on an ordinary display.
    expect(ecgCanvasSize(242, 1)).toEqual({
      cssWidth: 242, cssHeight: 46, bitmapWidth: 242, bitmapHeight: 46, scale: 1,
    });
    // …and the same paper on a 2× one: twice the bitmap, the SAME CSS box, so
    // every number in `drawStripChart` stays a CSS pixel.
    expect(ecgCanvasSize(242, 2)).toEqual({
      cssWidth: 242, cssHeight: 46, bitmapWidth: 484, bitmapHeight: 92, scale: 2,
    });
  });

  it('never asks for a zero bitmap, and never for an unbounded one', () => {
    // A canvas that has not been laid out yet reports 0.
    expect(ecgCanvasSize(0, 2).bitmapWidth).toBeGreaterThan(0);
    expect(ecgCanvasSize(242, 0).scale).toBe(1);
    expect(ecgCanvasSize(242, Number.NaN).scale).toBe(1);
    // A ratio of 8 would be a 1,936 px bitmap redrawn ten times a second.
    expect(ecgCanvasSize(242, 8).scale).toBe(4);
  });

  it('rounds the paper to whole pixels — a hairline is a pixel or it is a blur', () => {
    const paper = ecgCanvasSize(241.6, 1.5);
    expect(paper.cssWidth).toBe(242);
    expect(paper.bitmapWidth).toBe(363);
  });
});

describe('drawStripChart (mock 2D context)', () => {
  function fakeCtx() {
    const calls = {
      stroke: 0,
      fillRect: 0,
      ys: [] as number[],
      fills: [] as { x: number; y: number; w: number; h: number }[],
    };
    const ctx = {
      calls,
      clearRect() {}, beginPath() {},
      moveTo(_x: number, y: number) { calls.ys.push(y); },
      lineTo(_x: number, y: number) { calls.ys.push(y); },
      stroke() { calls.stroke++; },
      fillRect(x: number, y: number, w: number, h: number) {
        calls.fillRect++;
        calls.fills.push({ x, y, w, h });
      },
      setLineDash() {}, createLinearGradient() { return { addColorStop() {} }; },
      lineWidth: 0, strokeStyle: '', fillStyle: '', lineJoin: '', shadowBlur: 0, shadowColor: '',
    };
    return ctx as unknown as CanvasRenderingContext2D & { calls: typeof calls };
  }
  // ⚠️ THE PAPER, NOT THE OLD BITMAP. This fixture used to say 300 × 58 — a
  // width the canvas declared but was never shown at, and a height it never
  // had (the element was 46). The instrument is drawn in CSS pixels now, and
  // 242 × 46 is the box the rail leaves it at 1920 (report A, A-1).
  const PAPER_WIDTH = 242;
  const base = { width: PAPER_WIDTH, height: ECG_PAPER_HEIGHT_PX, color: '#27FF5A' };

  it('terminates and skips the tick loop when targetMs <= 0 (no infinite loop)', () => {
    const ctx = fakeCtx() as ReturnType<typeof fakeCtx>;
    drawStripChart(ctx, { ...base, arrivals: [1000], nowMs: 5000, targetMs: 0, gapMs: 4000 });
    // only grid + trace stroked (no ticks); proves it returned rather than hanging
    expect(ctx.calls.stroke).toBeGreaterThan(0);
    expect(ctx.calls.stroke).toBeLessThan(15);
  });

  it('does not iterate off-screen ticks during a long stall', () => {
    const ctx = fakeCtx() as ReturnType<typeof fakeCtx>;
    const now = 10_000_000;
    drawStripChart(ctx, { ...base, arrivals: [now - 3_600_000], nowMs: now, targetMs: 8000, gapMs: 3_600_000 });
    // a naive loop would stroke ~450 ticks; the windowed seed keeps it to grid + ~span beats + trace
    expect(ctx.calls.stroke).toBeLessThan(40);
  });

  it('draws on-screen target ticks once a beat is overdue', () => {
    const ctx = fakeCtx() as ReturnType<typeof fakeCtx>;
    const now = 1_000_000;
    // gap (12s) exceeds target (8s) -> one expected-beat tick falls inside the window
    drawStripChart(ctx, { ...base, arrivals: [now - 12000], nowMs: now, targetMs: 8000, gapMs: 12000 });
    expect(ctx.calls.stroke).toBeGreaterThan(10); // grid is 10 strokes; tick + trace add more
  });

  it('rules the paper across the whole window, not only ahead of the last beat', () => {
    // The reader's question is what a pixel of x is worth. Ticks drawn only
    // AHEAD of the last arrival answer it during a stall and never otherwise
    // (report A, A-10) — so a chain keeping perfect time drew none at all.
    const now = 1_000_000;
    const onTime = fakeCtx() as ReturnType<typeof fakeCtx>;
    // Four beats exactly on target, the newest one 1s old: nothing is overdue.
    drawStripChart(onTime, {
      ...base,
      arrivals: reconstructArrivals([8000, 8000, 8000], now - 1000),
      nowMs: now,
      targetMs: 8000,
      gapMs: 1000,
    });
    // 9 grid strokes + 1 baseline + 1 trace = 11 with no ticks at all; the
    // window holds eight target intervals, so a ruled one strokes more.
    expect(onTime.calls.stroke).toBeGreaterThan(15);
  });

  it('draws the now edge as a cursor: one pixel, and quieter than the ruling', () => {
    // At 0.85 over 1.5 px the paper's own edge was the loudest thing on the
    // canvas, out-shining the R peaks in area.
    expect(ECG_NOW_EDGE_PX).toBe(1);
    expect(ECG_NOW_EDGE_ALPHA).toBe(0.45);

    const ctx = fakeCtx() as ReturnType<typeof fakeCtx>;
    drawStripChart(ctx, { ...base, arrivals: [999_000], nowMs: 1_000_000, targetMs: 8000, gapMs: 1000 });
    expect(ctx.calls.fills.at(-1)).toEqual({
      x: base.width - 1, y: 0, w: 1, h: base.height,
    });
  });

  it('plots only finite, on-canvas y-coords through the divergent size/tx scaling path', () => {
    const ctx = fakeCtx() as ReturnType<typeof fakeCtx>;
    const now = 1_000_000;
    const lastTs = now - 2000;
    // four beats on-screen (8s apart in a 64s window); three carry real, wildly
    // divergent size/tx (incl. a 0 tx and a 50k-byte block) so the scaling math is
    // exercised — the mock's lineTo is a no-op, so without this a NaN y (which would
    // silently blank the real trace) would go uncaught.
    const arrivals = reconstructArrivals([8000, 8000, 8000], lastTs);
    drawStripChart(ctx, {
      ...base,
      arrivals,
      nowMs: now,
      targetMs: 8000,
      gapMs: now - lastTs,
      sizes: [200, 50_000, 1000],
      txCounts: [0, 250, 12],
    });
    expect(ctx.calls.ys.length).toBeGreaterThan(10); // grid + trace plotted
    for (const y of ctx.calls.ys) {
      expect(Number.isFinite(y)).toBe(true);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(base.height);
    }
  });
});

// N-7 (report A, 12): beats sit at fractional x and the trace was sampled at
// whole pixels, so every spike's tip was read at a different offset from its
// centre on every frame — measured live at dpr 2, R tips flickering between
// three device rows while they scrolled. The samples ride the paper now.
describe('the trace translates rigidly (ecgSampleGrid)', () => {
  it('steps a device pixel at a scale of two or more, a CSS pixel below it', () => {
    expect(ecgSampleGrid(242, 0, 72_000, 1).step).toBe(1);
    expect(ecgSampleGrid(242, 0, 72_000, 1.5).step).toBe(1);
    expect(ecgSampleGrid(242, 0, 72_000, 2).step).toBe(0.5);
    expect(ecgSampleGrid(242, 0, 72_000, 3).step).toBe(0.5);
  });

  it('starts at minus the scroll\'s fraction of a step, so the grid moves with the paper', () => {
    const now = 1_765_000_000_123;
    for (const scale of [1, 2]) {
      for (let dt = 0; dt < 3000; dt += 41) {
        const { first, step } = ecgSampleGrid(242, now + dt, 72_000, scale);
        expect(first).toBeGreaterThan(-step);
        expect(first).toBeLessThanOrEqual(0);
        // A sample position plus how far the paper has scrolled is a whole
        // number of steps: the grid is fixed to the paper.
        const onPaper = (first + (242 * (now + dt)) / 72_000) / step;
        expect(Math.abs(onPaper - Math.round(onPaper))).toBeLessThan(1e-3);
      }
    }
  });

  /** The trace's own path — the drawing with the most vertices — off a context
   *  that records every path it is given. */
  function tracePath(draw: (ctx: CanvasRenderingContext2D) => void): Array<[number, number]> {
    const paths: Array<Array<[number, number]>> = [];
    const ctx = {
      clearRect() {}, beginPath() { paths.push([]); },
      moveTo(x: number, y: number) { paths.at(-1)?.push([x, y]); },
      lineTo(x: number, y: number) { paths.at(-1)?.push([x, y]); },
      stroke() {}, fillRect() {}, setLineDash() {}, createLinearGradient() { return { addColorStop() {} }; },
      lineWidth: 0, strokeStyle: '', fillStyle: '', lineJoin: '', shadowBlur: 0, shadowColor: '',
    } as unknown as CanvasRenderingContext2D;
    draw(ctx);
    return paths.reduce((a, b) => (b.length > a.length ? b : a), []);
  }

  it('reads every beat\'s tip at one height wherever the paper has scrolled to, and still spans the paper', () => {
    const width = 242;
    const targetMs = 9_000;
    const win = ECG_SPAN_BEATS * targetMs;
    const arrival = 1_765_000_000_000;
    for (const scale of [1, 2]) {
      const tips: number[] = [];
      // Three seconds of scroll in steps that land on every sub-pixel phase.
      for (let dt = 20_000; dt < 23_000; dt += 37) {
        const path = tracePath((ctx) => drawStripChart(ctx, {
          width, height: ECG_PAPER_HEIGHT_PX, color: '#27FF5A', arrivals: [arrival],
          nowMs: arrival + dt, targetMs, gapMs: dt, sizes: [1], txCounts: [1], scale,
        }));
        expect(path[0][0]).toBeLessThanOrEqual(0);
        expect(path.at(-1)![0]).toBeGreaterThanOrEqual(width);
        tips.push(Math.min(...path.map(([, y]) => y)));
      }
      // The beat crossed ~0.8 px per step of this loop, through every phase.
      expect(Math.max(...tips) - Math.min(...tips), `scale ${scale}`).toBeLessThan(1e-6);
    }
    expect(win).toBe(72_000);
  });
});
