import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { HudHole } from '../hudOcclusion';

/** The camera's frame, in the CANVAS's coordinates: `width`/`height` are the
 *  stage's box (the full-bleed host the canvas fills) and the hole's edges are
 *  offsets inside it. The fit projects against exactly this viewport. */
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
 * height, which is what an absent `top` means to it.
 *
 * ⭐ IN THE CANVAS'S COORDINATES, NOT THE HUD ROOT'S. Given `stageRef` — the
 * full-bleed box the canvas fills — the frame's `width`/`height` are THAT box
 * and every edge of the hole is an offset inside it. The HUD root stands inside
 * the safe area (`HudOverlay`'s `ROOT_STYLE`) and the canvas does not, and the
 * fit projects against the frame as if it were the canvas's viewport: on a
 * notched phone (393×852, insets 59/34) the root is 393×759, so the fit used to
 * solve against a viewport 11 % too short, centred 12.5 px too high. The root
 * still bounds the hole — the camera owes nothing to the strips a system
 * surface covers — so an edge no rail or bar claims is the root's edge, and
 * `hole.bottom` is the root's bottom: the home indicator stays clear.
 *
 * Where the root IS the stage (every inset 0: a desktop, jsdom) each number is
 * the one it always was. A stage with no box — no ref, or a host that lays
 * nothing out — is measured as the root, which is the same statement.
 *
 * ⭐ AND A FLOOR, ON A PHONE. Given `bottomRef` — the phone's module tabs — the
 * hole's `bottom` is the ribbon's top edge rather than the root's floor: the
 * tabs stand across the whole width under the stage, and a galaxy fitted to
 * the root's floor would sit with its near side behind them. Read under the
 * same rule as the bar: a ribbon with no box yet claims nothing. */
export function useHudCameraFrame(
  rootRef: RefObject<HTMLElement>,
  leftRef: RefObject<HTMLElement>,
  rightRef: RefObject<HTMLElement>,
  layoutKey: string,
  onFrame: ((frame: HudCameraFrame) => void) | undefined,
  topRef?: RefObject<HTMLElement>,
  stageRef?: { readonly current: HTMLElement | null },
  bottomRef?: RefObject<HTMLElement>,
): void {
  const lastInput = useRef<{
    width: number;
    height: number;
    rootWidth: number;
    rootHeight: number;
    layoutKey: string;
  } | null>(null);
  const lastFrame = useRef<HudCameraFrame | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !onFrame) return;
    const measure = () => {
      const box = root.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const stageBox = stageRef?.current?.getBoundingClientRect();
      const stage = stageBox && stageBox.width > 0 && stageBox.height > 0 ? stageBox : box;
      const { width, height } = stage;
      const previous = lastInput.current;
      if (previous?.width === width && previous.height === height
        && previous.rootWidth === box.width && previous.rootHeight === box.height
        && previous.layoutKey === layoutKey) return;

      // The root's own edges, as offsets inside the stage: what the hole is
      // bounded by where nothing narrower claims it. A root that is its own
      // stage spans it exactly — said as the numbers it always published, not
      // re-derived by subtracting two of its edges.
      const rootIsStage = stage === box;
      const rootLeft = rootIsStage ? 0 : Math.max(0, Math.min(width, box.left - stage.left));
      const rootRight = rootIsStage
        ? width
        : Math.max(rootLeft, Math.min(width, box.right - stage.left));
      const rootBottom = rootIsStage
        ? height
        : Math.max(0, Math.min(height, box.bottom - stage.top));
      const leftBox = leftRef.current?.getBoundingClientRect();
      const rightBox = rightRef.current?.getBoundingClientRect();
      // A mounted rail with no layout is not a disabled rail. Wait for the
      // host's first nonzero layout instead of fitting to an empty stage.
      if ((leftBox && leftBox.width <= 0) || (rightBox && rightBox.width <= 0)) return;
      let left = leftBox ? Math.max(0, Math.min(width, leftBox.right - stage.left)) : rootLeft;
      let right = rightBox ? Math.max(left, Math.min(width, rightBox.left - stage.left)) : rootRight;
      if (right - left < CAMERA_MIN_HOLE_PX) {
        left = rootLeft;
        right = rootRight;
      }
      const hole: HudHole = { left, right };
      const barBox = topRef?.current?.getBoundingClientRect();
      if (barBox && barBox.height > 0) {
        hole.top = Math.max(0, Math.min(height, barBox.bottom - stage.top));
        hole.bottom = Math.max(hole.top, rootBottom);
      }
      const floorBox = bottomRef?.current?.getBoundingClientRect();
      if (floorBox && floorBox.height > 0) {
        const top = hole.top ?? (rootIsStage ? 0 : Math.max(0, Math.min(height, box.top - stage.top)));
        hole.top = top;
        hole.bottom = Math.max(top, Math.min(rootBottom, floorBox.top - stage.top));
      }
      lastInput.current = {
        width, height, rootWidth: box.width, rootHeight: box.height, layoutKey,
      };
      const frame = lastFrame.current;
      if (frame?.width === width && frame.height === height
        && frame.hole.left === hole.left && frame.hole.right === hole.right
        && frame.hole.top === hole.top && frame.hole.bottom === hole.bottom) return;
      const next = { width, height, hole };
      lastFrame.current = next;
      onFrame(next);
    };
    measure();
    // Observe only the host (and the stage it stands in): watching the panels
    // would make data arrival a camera input again. Ignore an observer's
    // initial delivery at the same size; it can arrive after a banner or a font
    // has already changed.
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(root);
      const stage = stageRef?.current;
      if (stage) observer.observe(stage);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rootRef, leftRef, rightRef, layoutKey, onFrame, topRef, stageRef, bottomRef]);
}
