import { describe, expect, it } from 'vitest';
import {
  MENU_EDGE_PX,
  menuPlacement,
  readSafeAreaInsets,
  type MenuAnchorBox,
  type MenuInsets,
  type MenuViewport,
} from '../../../src/components/hud/menuPlacement';
import { TOUCH_TARGET_MIN_PX } from '../../../src/components/hud/hudTheme';

const MENU_WIDTH = 244;
/** What the PANELS menu holds at rest: a header, eight 44 px rows and the
 *  KEYS legend — 403 px measured live on a phone at `4fb88e78`. */
const MENU_CONTENT_HEIGHT = 403;
const NO_INSETS: MenuInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The menu's box in viewport px, from where it was told to stand. */
function menuBox(
  anchor: MenuAnchorBox,
  viewport: MenuViewport,
  insets: MenuInsets,
  offset: number,
) {
  const placed = menuPlacement(anchor, MENU_WIDTH, viewport, insets, offset);
  const width = Math.min(
    MENU_WIDTH,
    viewport.width - insets.left - insets.right - 2 * MENU_EDGE_PX,
  );
  const left = anchor.left + placed.left;
  const top = anchor.top + offset;
  const height = Math.min(MENU_CONTENT_HEIGHT, placed.maxHeight);
  return { placed, left, right: left + width, top, bottom: top + height };
}

/** The room the menu may use: the viewport less the insets less the edge. */
function room(viewport: MenuViewport, insets: MenuInsets) {
  return {
    left: insets.left + MENU_EDGE_PX,
    right: viewport.width - insets.right - MENU_EDGE_PX,
    bottom: viewport.height - insets.bottom - MENU_EDGE_PX,
  };
}

/**
 * The PANELS toggle's box as the phone review measured it at `4fb88e78`: it
 * stands at x 192–270 in the three-row phone bar whatever the page's width, a
 * few px under the bar's top, and the menu hangs `barHeight − 1` below that
 * top. In landscape the bar is the two-row `compact` one (64 px) inside a
 * 59 px left inset.
 */
const PHONES = [
  {
    name: 'tall portrait 393×852 (insets 59/34)',
    viewport: { width: 393, height: 852 },
    insets: { top: 59, right: 0, bottom: 34, left: 0 },
    anchor: { left: 192, top: 63, right: 270 },
    offset: 87,
  },
  {
    name: 'portrait 393×659',
    viewport: { width: 393, height: 659 },
    insets: NO_INSETS,
    anchor: { left: 192, top: 4, right: 270 },
    offset: 87,
  },
  {
    name: 'small portrait 360×668',
    viewport: { width: 360, height: 668 },
    insets: NO_INSETS,
    anchor: { left: 192, top: 4, right: 270 },
    offset: 87,
  },
  {
    name: 'landscape 852×393 (insets 59 l/r, 21 bottom)',
    viewport: { width: 852, height: 393 },
    insets: { top: 0, right: 59, bottom: 21, left: 59 },
    anchor: { left: 281, top: 5, right: 359 },
    offset: 63,
  },
] as const;

describe('menuPlacement', () => {
  it.each(PHONES)('keeps the whole menu on the screen — $name', ({ viewport, insets, anchor, offset }) => {
    const box = menuBox(anchor, viewport, insets, offset);
    const limits = room(viewport, insets);

    expect(box.left).toBeGreaterThanOrEqual(limits.left);
    expect(box.right).toBeLessThanOrEqual(limits.right);
    expect(box.bottom).toBeLessThanOrEqual(limits.bottom);
  });

  it('flips to the toggle\'s right edge where hanging from its left would leave the screen', () => {
    // 192 + 244 = 436 on a 393 px page: the 43 px the review measured past
    // the edge. Right-aligned to the toggle it stands at 26 … 270.
    const portrait = menuPlacement(
      { left: 192, top: 4, right: 270 }, MENU_WIDTH, { width: 393, height: 659 }, NO_INSETS, 87,
    );
    expect(portrait.left).toBe(270 - MENU_WIDTH - 192);
    // 360: the same flip, and it still clears the left edge.
    const small = menuPlacement(
      { left: 192, top: 4, right: 270 }, MENU_WIDTH, { width: 360, height: 668 }, NO_INSETS, 87,
    );
    expect(192 + small.left).toBe(26);
  });

  it('caps the height at the room below it, and lets the rest scroll', () => {
    // Landscape: the menu's top stands at 68 and the room ends 8 px above the
    // 21 px home-indicator band, so 296 px of a 403 px menu show and the rest
    // scrolls — it used to hang 80 px below the fold instead.
    const landscape = menuPlacement(
      { left: 281, top: 5, right: 359 }, MENU_WIDTH, { width: 852, height: 393 },
      { top: 0, right: 59, bottom: 21, left: 59 }, 63,
    );
    expect(landscape.left).toBe(0);
    expect(landscape.maxHeight).toBe(393 - 21 - MENU_EDGE_PX - (5 + 63));
    expect(landscape.maxHeight).toBeLessThan(MENU_CONTENT_HEIGHT);
  });

  it('changes nothing on a desktop page the menu already fitted', () => {
    // The wide bar at 1920×1080: the toggle in the left third, a whole page
    // below it. Left edge kept; the cap is taller than the menu, so nothing
    // scrolls and the box is the box it always was.
    const desktop = menuPlacement(
      { left: 262, top: 7, right: 340 }, MENU_WIDTH, { width: 1920, height: 1080 }, NO_INSETS, 33,
    );
    expect(desktop.left).toBe(0);
    expect(desktop.maxHeight).toBeGreaterThan(MENU_CONTENT_HEIGHT);
  });

  it('keeps the start of a menu wider than the room on the screen', () => {
    // A 200 px page cannot hold 244 px; the CSS `maxWidth` narrows the menu to
    // the room and the menu stands at the room's left edge.
    const narrow = menuPlacement(
      { left: 120, top: 4, right: 190 }, MENU_WIDTH, { width: 200, height: 600 }, NO_INSETS, 40,
    );
    expect(120 + narrow.left).toBe(MENU_EDGE_PX);
  });

  it('never caps a menu shorter than one row a hand can press', () => {
    const cramped = menuPlacement(
      { left: 10, top: 4, right: 80 }, MENU_WIDTH, { width: 800, height: 90 }, NO_INSETS, 63,
    );
    expect(cramped.maxHeight).toBe(TOUCH_TARGET_MIN_PX);
  });
});

describe('readSafeAreaInsets', () => {
  it('reads zero where env() resolves to nothing', () => {
    // jsdom resolves no `env()` at all, which is what a desktop browser reads.
    expect(readSafeAreaInsets(document)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(document.body.children.length).toBe(0);
  });
});
