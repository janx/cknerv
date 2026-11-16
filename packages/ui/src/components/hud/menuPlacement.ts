import { TOUCH_TARGET_MIN_PX } from './hudTheme';

/**
 * WHERE A DROPDOWN HANGS, SO THAT ALL OF IT IS ON THE SCREEN.
 *
 * The PANELS menu was hung under its toggle by `left: 0` and a `maxWidth`, and
 * nothing else: no position clamp and no height cap. On a desktop the toggle
 * stands in the left third of a wide bar and the menu has the page to fall
 * into, so it never showed. On a phone the toggle stands at x≈192 and a 244 px
 * menu ended 43 px past the right edge of a 393 px screen (76 px at 360), and in
 * landscape its last rows hung 80 px below the fold — rows nobody could reach,
 * because the HUD root clips and the page does not scroll.
 *
 * So the menu's box is a function of the anchor's box and the room, and it is
 * spelled here once, as numbers, where a test can hold it:
 *
 *   — it hangs from the anchor's LEFT edge while that fits, and flips to align
 *     its RIGHT edge with the anchor's when it would pass the room's right
 *     edge; whatever is left over is clamped, left edge last, so a menu wider
 *     than the room keeps its start on screen;
 *   — it is at most as tall as the room below its own top, and scrolls the
 *     rest (`overflowY: auto` on the menu).
 *
 * "The room" is the viewport less the safe-area insets less `MENU_EDGE_PX` on
 * every side — the same 8 px the menu's `maxWidth` already reserved
 * (`viewportMinusSafeArea('width', 16)`), so the width this solves with is the
 * width the CSS will let the menu be.
 *
 * Nothing moves on a page where the menu already fitted: the anchor's left edge
 * is kept, and the cap is taller than the menu.
 */

/** The clear px between a menu and the edge of the room it stands in. */
export const MENU_EDGE_PX = 8;

export interface MenuAnchorBox {
  /** The menu's containing block, in viewport px. */
  left: number;
  top: number;
  right: number;
}

export interface MenuViewport {
  width: number;
  height: number;
}

export interface MenuInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface MenuPlacement {
  /** Where the menu's left edge stands, relative to the anchor's left edge —
   *  the value its `left` style takes inside the anchor. */
  left: number;
  /** The tallest the menu may stand before it scrolls. Never less than one
   *  row a hand can press, so a room too short to hold the menu still holds a
   *  scroller rather than nothing. */
  maxHeight: number;
}

/**
 * Place a dropdown of `menuWidth` hung `offset` px below the top of `anchor`.
 * Pure: boxes in, numbers out — the component measures, this decides.
 */
export function menuPlacement(
  anchor: MenuAnchorBox,
  menuWidth: number,
  viewport: MenuViewport,
  insets: MenuInsets,
  offset: number,
): MenuPlacement {
  const roomLeft = insets.left + MENU_EDGE_PX;
  const roomRight = viewport.width - insets.right - MENU_EDGE_PX;
  const width = Math.min(menuWidth, Math.max(0, roomRight - roomLeft));
  let x = anchor.left;
  if (x + width > roomRight) x = anchor.right - width;
  x = Math.max(roomLeft, Math.min(x, roomRight - width));
  const top = anchor.top + offset;
  const roomBottom = viewport.height - insets.bottom - MENU_EDGE_PX;
  return {
    left: x - anchor.left,
    maxHeight: Math.max(TOUCH_TARGET_MIN_PX, roomBottom - top),
  };
}

/**
 * The safe-area insets as numbers, read the only way a script can read them:
 * by asking the engine to resolve `env()` on an element and reading the
 * computed lengths back. One throwaway probe per call; the caller asks when a
 * menu opens or the viewport turns, not per frame.
 *
 * Where `env()` means nothing (a desktop browser, jsdom) every inset is 0.
 */
export function readSafeAreaInsets(doc: Document = document): MenuInsets {
  const view = doc.defaultView;
  if (!view || !doc.body) return { top: 0, right: 0, bottom: 0, left: 0 };
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;'
    + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) '
    + 'env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  doc.body.appendChild(probe);
  const style = view.getComputedStyle(probe);
  const read = (value: string) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const insets = {
    top: read(style.paddingTop),
    right: read(style.paddingRight),
    bottom: read(style.paddingBottom),
    left: read(style.paddingLeft),
  };
  probe.remove();
  return insets;
}
