import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { HudHole } from '../hudOcclusion';

export interface HudCameraFrame {
  width: number;
  height: number;
  hole: HudHole;
}

/** The camera fit's own margin, restated: `CAMERA_HOLE_MARGIN_PX` in
 *  `ui-app/src/camera-hole-fit.ts`, which this package cannot import. The
 *  ui-app test that pins the fit reads this line and fails if the two ever
 *  disagree. */
const CAMERA_HOLE_MARGIN_PX = 24;

/** The narrowest hole the frame publishes as a hole: the fit's margin on both
 *  sides and one pixel of stage between them.
 *
 *  Anything narrower is not a hole between the rails, it is rails that touch
 *  or overlap — on a 393 px phone the collapsed left rail ends at x 312 and the
 *  mesh rail starts at x 139 — and the right edge used to be clamped to the
 *  left one, which published a hole of zero width at x 312. The fit could only
 *  answer that with its far limit, aimed at a point 80 % of the way across the
 *  screen: the galaxy small and off to the right, centred on nothing. There is
 *  no hole to honour, so the frame publishes the whole stage instead. */
export const CAMERA_MIN_HOLE_PX = 2 * CAMERA_HOLE_MARGIN_PX + 1;

/** Reserve the rails' horizontal footprint for the camera. Unlike inspection
 * occlusion, this does not depend on panel heights or the top banner. Publish
 * before paint, then only for a viewport resize or an explicit panel-layout
 * change. Loading data and fonts must not recompose an already visible scene.
 * No publication means unmeasured; absent rails mean a measured full stage.
 *
 * ⭐ AND THE BAR'S, VERTICALLY. Given `topRef` — the top bar — the hole also
 * carries `top` (the bar's bottom) and `bottom` (the stage's floor, the host's
 * own height), read at the same moments and under the same rule as the rails:
 * the bar's height is a layout, and the host puts it in `layoutKey`, so a bar
 * that folds re-measures and nothing else does. A bar with no box yet reserves
 * no rows: the hole then says nothing vertical and the fit takes the whole
 * height, which is what an absent `top` means to it. */
export function useHudCameraFrame(
  rootRef: RefObject<HTMLElement>,
  leftRef: RefObject<HTMLElement>,
  rightRef: RefObject<HTMLElement>,
  layoutKey: string,
  onFrame: ((frame: HudCameraFrame) => void) | undefined,
  topRef?: RefObject<HTMLElement>,
): void {
  const lastInput = useRef<{ width: number; height: number; layoutKey: string } | null>(null);
  const lastFrame = useRef<HudCameraFrame | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !onFrame) return;
    const measure = () => {
      const box = root.getBoundingClientRect();
      const { width, height } = box;
      if (width <= 0 || height <= 0) return;
      const previous = lastInput.current;
      if (previous?.width === width && previous.height === height
        && previous.layoutKey === layoutKey) return;

      const leftBox = leftRef.current?.getBoundingClientRect();
      const rightBox = rightRef.current?.getBoundingClientRect();
      // A mounted rail with no layout is not a disabled rail. Wait for the
      // host's first nonzero layout instead of fitting to an empty stage.
      if ((leftBox && leftBox.width <= 0) || (rightBox && rightBox.width <= 0)) return;
      let left = leftBox ? Math.max(0, Math.min(width, leftBox.right - box.left)) : 0;
      let right = rightBox ? Math.max(left, Math.min(width, rightBox.left - box.left)) : width;
      if (right - left < CAMERA_MIN_HOLE_PX) {
        left = 0;
        right = width;
      }
      const hole: HudHole = { left, right };
      const barBox = topRef?.current?.getBoundingClientRect();
      if (barBox && barBox.height > 0) {
        hole.top = Math.max(0, Math.min(height, barBox.bottom - box.top));
        hole.bottom = height;
      }
      lastInput.current = { width, height, layoutKey };
      const frame = lastFrame.current;
      if (frame?.width === width && frame.height === height
        && frame.hole.left === hole.left && frame.hole.right === hole.right
        && frame.hole.top === hole.top && frame.hole.bottom === hole.bottom) return;
      const next = { width, height, hole };
      lastFrame.current = next;
      onFrame(next);
    };
    measure();
    // Observe only the host: watching the panels would make data arrival a
    // camera input again. Ignore an observer's initial delivery at the same
    // size; it can arrive after a banner or a font has already changed.
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(root);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rootRef, leftRef, rightRef, layoutKey, onFrame, topRef]);
}
