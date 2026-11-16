import { useMediaQuery } from './useMediaQuery';

/**
 * WHICH HUD A PAGE WEARS: THE RAILS, OR THE PHONE'S.
 *
 * One predicate, asked once, by `HudOverlay`, and everything that differs
 * between the two follows from its answer. Two rails pinned to opposite edges
 * need 566 px between them at their collapsed measures before they stop
 * standing on each other, and a phone has 360–430 of it in portrait; on its
 * side it has the width and not the height — a 393 px tall page gave CKB·01 no
 * height at all. So below these numbers the page is not a narrow desktop: it is
 * a phone, and it gets a bar, a row of module tabs and one instrument at a
 * time.
 *
 * The numbers (the plan's D-1):
 *
 *   — 560 wide is the width that already drew the phone bar
 *     (`(max-width: 560px)`), so a portrait phone, and nothing wider than the
 *     widest of them, is in;
 *   — 500 tall separates every phone on its side (≤ 440 CSS px) from every
 *     tablet on its side (≥ 744), so a landscape phone is in and an iPad is
 *     not. A desktop window dragged under 500 px tall is in too, and that is
 *     the price of a threshold that is a number and not a measurement.
 */
export const HUD_PHONE_MAX_WIDTH_PX = 560;
export const HUD_PHONE_MAX_HEIGHT_PX = 500;

/** The one query: a phone in portrait OR a phone on its side. */
export const HUD_PHONE_QUERY = `(max-width: ${HUD_PHONE_MAX_WIDTH_PX}px), (max-height: ${HUD_PHONE_MAX_HEIGHT_PX}px)`;

export type HudLayoutClass = 'rails' | 'phone';

/** The query's own answer, for a page of a given size — what a table test
 *  holds, and what anything without `matchMedia` to ask can still say. Both
 *  bounds are inclusive, as `max-*` is. */
export function hudLayoutClassAt(width: number, height: number): HudLayoutClass {
  return width <= HUD_PHONE_MAX_WIDTH_PX || height <= HUD_PHONE_MAX_HEIGHT_PX
    ? 'phone'
    : 'rails';
}

/** Reactive, and right on the first committed frame (`useMediaQuery`): a
 *  phone never paints one frame of rails. */
export function useHudLayoutClass(): HudLayoutClass {
  return useMediaQuery(HUD_PHONE_QUERY) ? 'phone' : 'rails';
}

/**
 * WHERE A PHONE'S SHEET DOCKS: under the stage in portrait, beside it on its
 * side (the user's R2). Square counts as landscape, as `min-aspect-ratio: 1/1`
 * does: a page as wide as it is tall has no height to spare for a sheet.
 */
export type PhoneDock = 'bottom' | 'right';

export const PHONE_DOCK_RIGHT_QUERY = '(min-aspect-ratio: 1/1)';

export function phoneDockAt(width: number, height: number): PhoneDock {
  return width >= height ? 'right' : 'bottom';
}

export function usePhoneDock(): PhoneDock {
  return useMediaQuery(PHONE_DOCK_RIGHT_QUERY) ? 'right' : 'bottom';
}
