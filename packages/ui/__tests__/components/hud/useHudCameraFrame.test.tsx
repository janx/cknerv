import { useEffect, useRef } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAMERA_MIN_HOLE_PX,
  useHudCameraFrame,
  type HudCameraFrame,
} from '../../../src/components/hud/useHudCameraFrame';

let notifyResize: () => void;
let width: number;
let height: number;
let leftWidth: number;
let rightWidth: number;
let panelTop: number;
let panelHeight: number;

function Harness({ onFrame, onEffect, layout = 'wide', left = true, right = true }: {
  onFrame: (frame: HudCameraFrame) => void;
  onEffect?: () => void;
  layout?: string;
  left?: boolean;
  right?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  useHudCameraFrame(rootRef, leftRef, rightRef, layout, onFrame);
  useEffect(() => { onEffect?.(); }, [onEffect]);
  return (
    <div ref={rootRef} data-box="root">
      {left ? <div ref={leftRef} data-box="left" /> : null}
      {right ? <div ref={rightRef} data-box="right" /> : null}
    </div>
  );
}

beforeEach(() => {
  width = 1920;
  height = 1080;
  leftWidth = 370;
  rightWidth = 332;
  panelTop = 78;
  panelHeight = 500;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notifyResize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    // An inset host proves the published coordinates are local to the stage.
    const x = 32;
    const y = 16;
    const kind = this.dataset.box;
    const w = kind === 'root' ? width : kind === 'left' ? leftWidth : rightWidth;
    const h = kind === 'root' ? height : panelHeight;
    const left = kind === 'root' ? x : kind === 'left' ? x + 14 : x + width - 14 - w;
    const top = kind === 'root' ? y : y + panelTop;
    return { x: left, y: top, left, top, width: w, height: h, right: left + w, bottom: top + h, toJSON() {} };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('HUD camera frame', () => {
  it('publishes the final horizontal reservation before passive effects', () => {
    const order: string[] = [];
    const onFrame = vi.fn(() => { order.push('frame'); });
    render(<Harness onFrame={onFrame} onEffect={() => { order.push('effect'); }} />);
    expect(order).toEqual(['frame', 'effect']);
    expect(onFrame).toHaveBeenCalledWith({
      width: 1920, height: 1080, hole: { left: 384, right: 1574 },
    });
  });

  it('does not mistake an unmeasured host or rail for a full-width stage', () => {
    width = 0;
    const onFrame = vi.fn();
    render(<Harness onFrame={onFrame} />);
    expect(onFrame).not.toHaveBeenCalled();
    width = 1920;
    leftWidth = 0;
    act(() => notifyResize());
    expect(onFrame).not.toHaveBeenCalled();
    leftWidth = 370;
    act(() => notifyResize());
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onFrame.mock.calls[0][0].hole).toEqual({ left: 384, right: 1574 });
  });

  it('treats explicitly absent rails as a measured full-width stage', () => {
    const onFrame = vi.fn();
    render(<Harness onFrame={onFrame} left={false} right={false} />);
    expect(onFrame).toHaveBeenCalledWith({
      width: 1920, height: 1080, hole: { left: 0, right: 1920 },
    });
  });

  it('keeps the frame through loading, late content and duplicate resize deliveries', () => {
    const onFrame = vi.fn();
    const view = render(<Harness onFrame={onFrame} />);
    // Boot banners disappear; a collapsed rail can now stand entirely above
    // the middle band. Even late content changing its width is not an input.
    panelTop = 48;
    panelHeight = 90;
    leftWidth = 386;
    view.rerender(<Harness onFrame={onFrame} />);
    act(() => notifyResize());
    expect(onFrame).toHaveBeenCalledTimes(1);
  });

  it('re-measures for viewport dimensions and explicit panel-layout changes', () => {
    const onFrame = vi.fn();
    const view = render(<Harness onFrame={onFrame} />);
    width = 1440;
    height = 900;
    leftWidth = 298;
    rightWidth = 240;
    view.rerender(<Harness onFrame={onFrame} layout="collapsed" />);
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 1440, height: 900, hole: { left: 312, right: 1186 },
    });
    act(() => notifyResize());
    expect(onFrame).toHaveBeenCalledTimes(2);
    height = 800;
    act(() => notifyResize());
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 1440, height: 800, hole: { left: 312, right: 1186 },
    });
    view.rerender(<Harness onFrame={onFrame} layout="right-off" right={false} />);
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 1440, height: 800, hole: { left: 312, right: 1440 },
    });
  });

  it('carries the bar\'s bottom and the stage\'s floor once the bar has a box', () => {
    // A harness of its own, with a bar: the boxes are local to an inset host,
    // so the published rows are too.
    let barHeight = 64;
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (this: HTMLElement) {
      const x = 32;
      const y = 16;
      const kind = this.dataset.box;
      const w = kind === 'root' || kind === 'bar' ? width : kind === 'left' ? leftWidth : rightWidth;
      const h = kind === 'root' ? height : kind === 'bar' ? barHeight : panelHeight;
      const left = kind === 'root' || kind === 'bar' ? x : kind === 'left' ? x + 14 : x + width - 14 - w;
      const top = kind === 'root' || kind === 'bar' ? y : y + panelTop;
      return { x: left, y: top, left, top, width: w, height: h, right: left + w, bottom: top + h, toJSON() {} } as DOMRect;
    });
    function BarHarness({ onFrame, layout }: { onFrame: (frame: HudCameraFrame) => void; layout: string }) {
      const rootRef = useRef<HTMLDivElement>(null);
      const leftRef = useRef<HTMLDivElement>(null);
      const rightRef = useRef<HTMLDivElement>(null);
      const barRef = useRef<HTMLDivElement>(null);
      useHudCameraFrame(rootRef, leftRef, rightRef, layout, onFrame, barRef);
      return (
        <div ref={rootRef} data-box="root">
          <div ref={barRef} data-box="bar" />
          <div ref={leftRef} data-box="left" />
          <div ref={rightRef} data-box="right" />
        </div>
      );
    }
    width = 852;
    height = 372;
    leftWidth = 298;
    rightWidth = 240;
    const onFrame = vi.fn();
    const view = render(<BarHarness onFrame={onFrame} layout="compact" />);
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 852, height: 372, hole: { left: 312, right: 598, top: 64, bottom: 372 },
    });

    // The bar folding is a layout, and the host keys the frame on it.
    barHeight = 36;
    view.rerender(<BarHarness onFrame={onFrame} layout="wide" />);
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 852, height: 372, hole: { left: 312, right: 598, top: 36, bottom: 372 },
    });

    // A bar with no box yet reserves no rows: the hole says nothing vertical.
    barHeight = 0;
    view.rerender(<BarHarness onFrame={onFrame} layout="unmeasured" />);
    expect(onFrame).toHaveBeenLastCalledWith({
      width: 852, height: 372, hole: { left: 312, right: 598 },
    });
    expect(onFrame).toHaveBeenCalledTimes(3);
  });

  it('publishes the whole stage when the rails leave no hole to honour', () => {
    // A 393 px phone at `4fb88e78`: the collapsed left rail ends at 312 and
    // the mesh rail starts at 139. The right edge used to be clamped to the
    // left one — a hole of zero width at x 312 — and the camera stood at its
    // far limit aimed 80 % of the way across the screen.
    width = 393;
    height = 659;
    leftWidth = 298;
    rightWidth = 240;
    const onFrame = vi.fn();
    render(<Harness onFrame={onFrame} />);
    expect(onFrame).toHaveBeenCalledWith({
      width: 393, height: 659, hole: { left: 0, right: 393 },
    });
  });

  describe('in the canvas\'s coordinates, where the root is inset inside the stage', () => {
    /** Boxes by name, in viewport px: the stage (the full-bleed canvas host)
     *  and the HUD root standing inside its safe area, with a bar and rails in
     *  the root. */
    let boxes: Record<string, { left: number; top: number; width: number; height: number }>;
    beforeEach(() => {
      vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (this: HTMLElement) {
        const b = boxes[this.dataset.box ?? ''] ?? { left: 0, top: 0, width: 0, height: 0 };
        return {
          x: b.left, y: b.top, left: b.left, top: b.top, width: b.width, height: b.height,
          right: b.left + b.width, bottom: b.top + b.height, toJSON() {},
        } as DOMRect;
      });
    });
    function StageHarness({ onFrame, layout = 'phone', left = false, right = false, stage = true }: {
      onFrame: (frame: HudCameraFrame) => void;
      layout?: string;
      left?: boolean;
      right?: boolean;
      stage?: boolean;
    }) {
      const stageRef = useRef<HTMLDivElement>(null);
      const rootRef = useRef<HTMLDivElement>(null);
      const leftRef = useRef<HTMLDivElement>(null);
      const rightRef = useRef<HTMLDivElement>(null);
      const barRef = useRef<HTMLDivElement>(null);
      useHudCameraFrame(rootRef, leftRef, rightRef, layout, onFrame, barRef, stage ? stageRef : undefined);
      return (
        <div ref={stageRef} data-box="stage">
          <div ref={rootRef} data-box="root">
            <div ref={barRef} data-box="bar" />
            {left ? <div ref={leftRef} data-box="left" /> : null}
            {right ? <div ref={rightRef} data-box="right" /> : null}
          </div>
        </div>
      );
    }

    it('publishes the canvas\'s box on a notched phone in portrait — 393×852, insets 59/34', () => {
      // The root is 393×759 from y 59; the canvas is the whole 393×852. The
      // fit used to be handed 759 as the viewport's height and solve 11 % short.
      boxes = {
        stage: { left: 0, top: 0, width: 393, height: 852 },
        root: { left: 0, top: 59, width: 393, height: 759 },
        bar: { left: 0, top: 59, width: 393, height: 44 },
      };
      const onFrame = vi.fn();
      render(<StageHarness onFrame={onFrame} />);
      expect(onFrame).toHaveBeenCalledWith({
        width: 393, height: 852, hole: { left: 0, right: 393, top: 103, bottom: 818 },
      });
    });

    it('keeps the hole inside the safe area on a phone on its side — 852×393, insets 0,59,21,59', () => {
      boxes = {
        stage: { left: 0, top: 0, width: 852, height: 393 },
        root: { left: 59, top: 0, width: 734, height: 372 },
        bar: { left: 59, top: 0, width: 734, height: 44 },
      };
      const onFrame = vi.fn();
      render(<StageHarness onFrame={onFrame} />);
      expect(onFrame).toHaveBeenCalledWith({
        width: 852, height: 393, hole: { left: 59, right: 793, top: 44, bottom: 372 },
      });
    });

    it('states the rails\' edges as offsets inside the stage', () => {
      // An iPad-like page with a 24 px top inset and rails on both sides.
      boxes = {
        stage: { left: 0, top: 0, width: 1194, height: 834 },
        root: { left: 0, top: 24, width: 1194, height: 790 },
        bar: { left: 0, top: 24, width: 1194, height: 36 },
        left: { left: 14, top: 84, width: 298, height: 500 },
        right: { left: 1194 - 14 - 240, top: 84, width: 240, height: 400 },
      };
      const onFrame = vi.fn();
      render(<StageHarness onFrame={onFrame} left right />);
      expect(onFrame).toHaveBeenCalledWith({
        width: 1194, height: 834, hole: { left: 312, right: 940, top: 60, bottom: 814 },
      });
    });

    it('falls back to the root\'s edges, not the stage\'s, when the rails leave no hole', () => {
      boxes = {
        stage: { left: 0, top: 0, width: 852, height: 393 },
        root: { left: 59, top: 0, width: 734, height: 372 },
        bar: { left: 59, top: 0, width: 734, height: 44 },
        left: { left: 73, top: 76, width: 298, height: 280 },
        right: { left: 793 - 14 - 420, top: 76, width: 420, height: 280 },
      };
      const onFrame = vi.fn();
      render(<StageHarness onFrame={onFrame} left right />);
      expect(onFrame.mock.calls[0][0].hole).toEqual({ left: 59, right: 793, top: 44, bottom: 372 });
    });

    it('measures a stage with no box, or no stage at all, as the root', () => {
      boxes = {
        stage: { left: 0, top: 0, width: 0, height: 0 },
        root: { left: 59, top: 0, width: 734, height: 372 },
        bar: { left: 59, top: 0, width: 734, height: 44 },
      };
      const unlaid = vi.fn();
      render(<StageHarness onFrame={unlaid} />);
      const none = vi.fn();
      render(<StageHarness onFrame={none} stage={false} />);
      const asRoot = { width: 734, height: 372, hole: { left: 0, right: 734, top: 44, bottom: 372 } };
      expect(unlaid).toHaveBeenCalledWith(asRoot);
      expect(none).toHaveBeenCalledWith(asRoot);
    });

    it('stands the hole\'s floor on a phone\'s module tabs, inside the safe area', () => {
      function TabsHarness({ onFrame, tabs = true }: { onFrame: (frame: HudCameraFrame) => void; tabs?: boolean }) {
        const stageRef = useRef<HTMLDivElement>(null);
        const rootRef = useRef<HTMLDivElement>(null);
        const leftRef = useRef<HTMLDivElement>(null);
        const rightRef = useRef<HTMLDivElement>(null);
        const barRef = useRef<HTMLDivElement>(null);
        const tabsRef = useRef<HTMLDivElement>(null);
        useHudCameraFrame(rootRef, leftRef, rightRef, 'phone', onFrame, barRef, stageRef, tabsRef);
        return (
          <div ref={stageRef} data-box="stage">
            <div ref={rootRef} data-box="root">
              <div ref={barRef} data-box="bar" />
              {tabs ? <div ref={tabsRef} data-box="tabs" /> : null}
            </div>
          </div>
        );
      }
      // 393×852, insets 59/34: the tabs' 60 px stand on the root's floor (818).
      boxes = {
        stage: { left: 0, top: 0, width: 393, height: 852 },
        root: { left: 0, top: 59, width: 393, height: 759 },
        bar: { left: 0, top: 59, width: 393, height: 44 },
        tabs: { left: 0, top: 758, width: 393, height: 60 },
      };
      const onFrame = vi.fn();
      render(<TabsHarness onFrame={onFrame} />);
      expect(onFrame).toHaveBeenCalledWith({
        width: 393, height: 852, hole: { left: 0, right: 393, top: 103, bottom: 758 },
      });
      cleanup();

      // On its side: a 44 px ribbon over the 21 px home-indicator inset.
      boxes = {
        stage: { left: 0, top: 0, width: 852, height: 393 },
        root: { left: 59, top: 0, width: 734, height: 372 },
        bar: { left: 59, top: 0, width: 734, height: 44 },
        tabs: { left: 59, top: 328, width: 734, height: 44 },
      };
      const side = vi.fn();
      render(<TabsHarness onFrame={side} />);
      expect(side).toHaveBeenCalledWith({
        width: 852, height: 393, hole: { left: 59, right: 793, top: 44, bottom: 328 },
      });
      cleanup();

      // A ribbon with no box yet claims nothing: the floor is the root's.
      boxes.tabs = { left: 59, top: 0, width: 0, height: 0 };
      const unlaid = vi.fn();
      render(<TabsHarness onFrame={unlaid} />);
      expect(unlaid.mock.calls[0][0].hole).toEqual({ left: 59, right: 793, top: 44, bottom: 372 });
    });

    it('re-measures when only the stage changes, and not when nothing did', () => {
      boxes = {
        stage: { left: 0, top: 0, width: 393, height: 852 },
        root: { left: 0, top: 59, width: 393, height: 759 },
        bar: { left: 0, top: 59, width: 393, height: 44 },
      };
      const onFrame = vi.fn();
      render(<StageHarness onFrame={onFrame} />);
      act(() => notifyResize());
      expect(onFrame).toHaveBeenCalledTimes(1);
      // A browser toolbar retracting: the canvas host grows, the root's box is
      // pinned by the same insets and grows with it — but a host that grows
      // alone must be read too.
      boxes.stage = { left: 0, top: 0, width: 393, height: 900 };
      act(() => notifyResize());
      expect(onFrame).toHaveBeenCalledTimes(2);
      expect(onFrame).toHaveBeenLastCalledWith({
        width: 393, height: 900, hole: { left: 0, right: 393, top: 103, bottom: 818 },
      });
    });
  });

  it('keeps a hole exactly as wide as the fit\'s margins need, and not one a pixel narrower', () => {
    // The hole is `width − 2·14 − leftWidth − rightWidth` in this harness.
    width = 1000;
    leftWidth = 400;
    rightWidth = 1000 - 28 - 400 - CAMERA_MIN_HOLE_PX;
    const kept = vi.fn();
    render(<Harness onFrame={kept} />);
    expect(kept.mock.calls[0][0].hole).toEqual({ left: 414, right: 414 + CAMERA_MIN_HOLE_PX });
    cleanup();

    rightWidth += 1;
    const dropped = vi.fn();
    render(<Harness onFrame={dropped} />);
    expect(dropped.mock.calls[0][0].hole).toEqual({ left: 0, right: 1000 });
  });
});
