import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { SCROLL_GAUGE } from './hudTheme';

// ——— THE SCROLL GAUGE ———————————————————————————————————————————————————
//
// The user's ruling (R6) on a phone: prefer no scroller, and where one cannot
// be avoided its affordance is DESIGNED — never a browser's bar, which a phone
// draws as an overlay that hides itself and no engine dresses the same way.
// The design is the one the route ledger drew first (D-4), lifted here into one
// primitive: a 14 px fade at an edge with more beyond it, a 1 px gutter line,
// and a diamond on that line at the scroll position, in the surface's accent.
//
// Three pieces:
//
//   `scrollGaugeState` — the arithmetic: is there anything to scroll, is there
//     more above, more below, and how far along the reader is (0…1).
//
//   `syncScrollGauge` / `useScrollGauge` — read a scroller and write that state
//     onto its VIEWPORT (the non-scrolling box around it): `data-scrollable`,
//     `data-scroll-before`, `data-scroll-after` and `--scroll-progress`. Written
//     from the scroll event itself, from a ResizeObserver and from a resize of
//     the window — never through React state, so a finger dragging a page, and
//     the momentum after it, move the diamond without a render per event.
//
//   `ScrollGauge` — the parts the stylesheet draws (`scrollGaugeRules` in
//     `hudTheme.ts`): two edge fades and the gutter with its diamond. They are
//     drawn OVER the scroller's right edge and take no room from the page: a
//     page counted to hold three rows still holds them. A scroller that cannot
//     scroll shows none of it.
//
// The viewport wears `data-scroll-gauge-viewport`, its accent in
// `--scroll-accent`; the scroller wears `SCROLL_GAUGE.scroller`, which hides
// the native bar under the gauge so there is one affordance, not two.

/** Less than a pixel of travel is not a scroller: subpixel layout leaves a
 *  page that fits with a fraction of overflow. The route ledger's tolerance. */
export const SCROLL_GAUGE_EDGE_EPSILON_PX = 1;

export interface ScrollGaugeState {
  scrollable: boolean;
  /** There is more above the viewport. */
  before: boolean;
  /** There is more below it. */
  after: boolean;
  /** How far along, 0 at the top and 1 at the end (0 when nothing scrolls). */
  progress: number;
}

/** A scroller's state from its three numbers. */
export function scrollGaugeState(scrollTop: number, scrollHeight: number, clientHeight: number): ScrollGaugeState {
  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
  const top = Math.min(maxScrollTop, Math.max(0, scrollTop));
  const scrollable = maxScrollTop > SCROLL_GAUGE_EDGE_EPSILON_PX;
  return {
    scrollable,
    before: scrollable && top > SCROLL_GAUGE_EDGE_EPSILON_PX,
    after: scrollable && top < maxScrollTop - SCROLL_GAUGE_EDGE_EPSILON_PX,
    progress: scrollable ? top / maxScrollTop : 0,
  };
}

/** What a gauge calls its state on the viewport: three attributes and the
 *  custom property the diamond is placed by. */
export interface ScrollGaugeNames {
  scrollable: string;
  before: string;
  after: string;
  progress: string;
}

export const SCROLL_GAUGE_NAMES: ScrollGaugeNames = {
  scrollable: SCROLL_GAUGE.scrollable,
  before: SCROLL_GAUGE.before,
  after: SCROLL_GAUGE.after,
  progress: SCROLL_GAUGE.progress,
};

/** The state, written onto a viewport. */
export function writeScrollGauge(
  viewport: HTMLElement,
  state: ScrollGaugeState,
  names: ScrollGaugeNames = SCROLL_GAUGE_NAMES,
): void {
  viewport.setAttribute(names.scrollable, String(state.scrollable));
  viewport.setAttribute(names.before, String(state.before));
  viewport.setAttribute(names.after, String(state.after));
  viewport.style.setProperty(names.progress, `${(state.progress * 100).toFixed(2)}%`);
}

/** Read a scroller and write its state onto its viewport. */
export function syncScrollGauge(
  scroller: HTMLElement,
  viewport: HTMLElement | null,
  names: ScrollGaugeNames = SCROLL_GAUGE_NAMES,
): void {
  if (!viewport) return;
  writeScrollGauge(
    viewport,
    scrollGaugeState(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight),
    names,
  );
}

const INERT: ScrollGaugeState = { scrollable: false, before: false, after: false, progress: 0 };

/** Every way a scroller's state can change without a render of its owner: a
 *  scroll (a drag, its momentum, a wheel, a key), the scroller resized, its
 *  content resized (a reading arriving), its content replaced, the window. */
function attachScrollGauge(scroller: HTMLElement, viewport: HTMLElement, names: ScrollGaugeNames): () => void {
  const sync = () => syncScrollGauge(scroller, viewport, names);
  scroller.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
  const observeAll = () => {
    if (!resize) return;
    resize.disconnect();
    resize.observe(scroller);
    for (const child of Array.from(scroller.children)) resize.observe(child);
  };
  observeAll();
  const content = typeof MutationObserver === 'undefined'
    ? null
    : new MutationObserver(() => { observeAll(); sync(); });
  content?.observe(scroller, { childList: true });
  return () => {
    scroller.removeEventListener('scroll', sync);
    window.removeEventListener('resize', sync);
    resize?.disconnect();
    content?.disconnect();
    writeScrollGauge(viewport, INERT, names);
  };
}

export interface UseScrollGaugeOptions {
  /** The box the state is written on; the scroller's parent when absent. */
  viewportRef?: RefObject<HTMLElement | null>;
  /** A scroller that is promised never to scroll needs no gauge. */
  enabled?: boolean;
}

/**
 * Keep a scroller's gauge in step with it. Re-reads after every render of its
 * owner (a page turned, a sheet handed another panel) and attaches to whatever
 * element the ref holds then — a scroller that mounts later, or is replaced,
 * is followed without a dependency list.
 */
export function useScrollGauge(
  scrollerRef: RefObject<HTMLElement | null>,
  { viewportRef, enabled = true }: UseScrollGaugeOptions = {},
): void {
  const attached = useRef<{ scroller: HTMLElement; viewport: HTMLElement; detach: () => void } | null>(null);
  useLayoutEffect(() => {
    const scroller = enabled ? scrollerRef.current : null;
    const viewport = scroller ? (viewportRef ? viewportRef.current : scroller.parentElement) : null;
    const current = attached.current;
    if (current && (current.scroller !== scroller || current.viewport !== viewport)) {
      current.detach();
      attached.current = null;
    }
    if (!scroller || !viewport) return;
    if (!attached.current) {
      attached.current = { scroller, viewport, detach: attachScrollGauge(scroller, viewport, SCROLL_GAUGE_NAMES) };
    }
    syncScrollGauge(scroller, viewport);
  });
  useEffect(() => () => {
    attached.current?.detach();
    attached.current = null;
  }, []);
}

/**
 * The gauge's parts, for a viewport to hold beside its scroller: two edge
 * fades and the gutter line with its diamond. Inert until the viewport's state
 * says there is something to scroll. The fades ease in and out by the
 * stylesheet (and not at all for a reader who asked for stillness); the
 * diamond never eases — it is where the page is.
 */
export function ScrollGauge({ afterAttributes }: {
  /** Attributes the AFTER edge carries for a surface that already named its
   *  foot fade — the Cell register's `data-cell-panel-fade`, which this edge
   *  is now (it shows only while there is more below). */
  afterAttributes?: Record<string, string>;
} = {}) {
  return (
    <>
      <span
        aria-hidden="true"
        data-scroll-gauge-edge="before"
        className={`${SCROLL_GAUGE.edge} ${SCROLL_GAUGE.edgeBefore}`}
      />
      <span
        aria-hidden="true"
        data-scroll-gauge-edge="after"
        {...afterAttributes}
        className={`${SCROLL_GAUGE.edge} ${SCROLL_GAUGE.edgeAfter}`}
      />
      <span aria-hidden="true" data-scroll-gauge-position="true" className={SCROLL_GAUGE.position}>
        <span data-scroll-gauge-marker="true" className={SCROLL_GAUGE.marker} />
      </span>
    </>
  );
}
