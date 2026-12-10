import { useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { HUD_COLORS, HUD_RAIL, SCROLL_GAUGE } from './hudTheme';
import { ScrollGauge, useScrollGauge } from './ScrollGauge';

// ——— A RAIL PANE: A VIEWPORT, AND A SCROLLER INSIDE IT ———————————————————
//
// Every place a rail can scroll — CKB·01, STAGE·07, RENDER·08, DAO·05 on the
// left, the whole mesh rail on a narrow right — is one of these. The VIEWPORT
// stands in the rail where the panel used to (it carries the panel's id, its
// count-off ghost and its presence); the SCROLLER inside it holds the panel and
// is the only thing that scrolls. Two boxes because the overflow reading is
// written on a box that does not scroll (`useScrollGauge`: `data-scrollable`,
// `data-scroll-before|after`, `--scroll-progress`), and that one reading decides
// both whether the pane takes the pointer (`HUD_RAIL_POINTER_RULES`, T34a) and
// whether its gauge shows (T35). Written by the scroller's own events and
// observers, never through React state: a pane that starts or stops
// overflowing re-renders nothing.
//
// ⭐ AND IT WEARS THE GAUGE (T35, B-4). These were the desktop's browser bars —
// thin orange native thumbs, drawn by whatever the engine draws — beside a
// phone whose every scroller already wears the designed one (the user's
// ruling: an unavoidable scroller's affordance is a designed element). The
// viewport is the gauge's (`data-scroll-gauge-viewport`, the rails' orange in
// `--scroll-accent`), the scroller hides the native bar under it, and the
// gauge's parts stand OVER the scroller's right edge, so the pane's content
// keeps its whole width: the native bar used to take it.

/** The viewport in a row of panes (the chain cluster): it keeps the panel's
 *  own width and gives way in height to the cluster's. */
export const RAIL_PANE_VIEWPORT_STYLE: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  flex: '0 0 auto',
  minHeight: 0,
  maxHeight: '100%',
};

/** …and in the bottom stack, where DAO·05's pane is the part that gives way. */
export const RAIL_PANE_SHRINKING_VIEWPORT_STYLE: CSSProperties = {
  ...RAIL_PANE_VIEWPORT_STYLE,
  flex: '0 1 auto',
};

/** The scroller: the viewport's whole height at most, its own overflow, and
 *  the scroll kept to itself. */
export const RAIL_PANE_SCROLLER_STYLE: CSSProperties = {
  flex: '0 1 auto',
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
};

/** The rails' gauge ink: the chrome's warm, which their native bars wore. */
export const RAIL_PANE_ACCENT = HUD_COLORS.orange;

export function RailPane({
  attributes,
  style,
  scrollerClassName,
  scrollerAttributes,
  scrollerStyle,
  viewportRef,
  children,
}: {
  /** The viewport's attributes: the panel's id, its presence, its inertness. */
  attributes?: Record<string, string | boolean | undefined>;
  /** The viewport's style: its place in the rail, and the count-off's dress. */
  style?: CSSProperties;
  scrollerClassName?: string;
  scrollerAttributes?: Record<string, string | boolean | undefined>;
  /** The scroller's own, over `RAIL_PANE_SCROLLER_STYLE`. */
  scrollerStyle?: CSSProperties;
  /** A ref the rail's owner measures the viewport by (the mesh rail's). */
  viewportRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  useScrollGauge(scroller, { viewportRef: viewport });
  const setViewport = (element: HTMLDivElement | null) => {
    viewport.current = element;
    if (typeof viewportRef === 'function') viewportRef(element);
    else if (viewportRef) (viewportRef as { current: HTMLDivElement | null }).current = element;
  };
  return (
    <div
      ref={setViewport}
      {...{ [HUD_RAIL.pane]: true, [SCROLL_GAUGE.viewport]: true }}
      {...attributes}
      style={{ ...style, [SCROLL_GAUGE.accent]: RAIL_PANE_ACCENT } as CSSProperties}
    >
      <div
        ref={scroller}
        {...{ [HUD_RAIL.scroller]: true }}
        className={[scrollerClassName, SCROLL_GAUGE.scroller].filter(Boolean).join(' ')}
        {...scrollerAttributes}
        style={{ ...RAIL_PANE_SCROLLER_STYLE, ...scrollerStyle }}
      >
        {children}
      </div>
      <ScrollGauge />
    </div>
  );
}
