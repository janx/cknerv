import { useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba, SCROLL_GAUGE, TOUCH_TARGET_MIN_PX } from './hudTheme';
import { PlateModuleCode, REVEAL_GHOST_OPACITY } from './primitives';
import { ScrollGauge, useScrollGauge } from './ScrollGauge';

// ——— Paged plates (a phone's reading) —————————————————————————————————————
//
// On a phone a plate stands at the height the stage leaves it — the Cell's
// reading plate is 171 px in portrait — and a reading taller than that used to
// run down a scroller with a fact cut through the middle at every stop. The
// user's ruling (R5) was that the detail plates be RE-EDITED for a phone, and
// the shape of that edit is pages: the plate's head becomes a row of tags a
// thumb can press, and each tag opens one page that fits the room under it.
//
// Four pieces, and a phone plate wears them together:
//
//   `PlatePageTags` — the head. 44 px tags (a hand's reach) over a rule; the
//     open one marked by an underline in the plate's accent, the open page's
//     module code (`PlateModuleCode`) at the right end when the row has room.
//     It REPLACES a plate's head rather than standing under one: a 31 px title
//     bar over a 45 px tag row is 76 px of a 171 px plate spent before a fact.
//
//   `PlatePage` — one page's body. It fills what the plate has left under the
//     tags and DECLARES whether it scrolls (`data-plate-page-scroll`, `none` or
//     `auto`): a page that fits says so and clips nothing it was promised; a
//     page that may outgrow its room scrolls plainly, and the one scroll
//     affordance the phone layout dresses its scrollers with finds every one of
//     them by that attribute.
//
//   `PlateFactGrid` — two facts to a row (`PlateFact`, in `primitives.tsx`: a
//     label over a value on the register's rail), each row a third of the
//     page and never taller than 48 px. A fact may take the whole row.
//
//   `PlateFactBlank` — an empty cell that keeps a column's place.

/** The tag row's height: a hand's reach, and the plate's whole head. */
export const PLATE_PAGE_TAG_PX = TOUCH_TARGET_MIN_PX;
/** …and the rule under it. */
export const PLATE_PAGE_RULE_PX = 1;

/** A page holds three rows of facts before it scrolls, each a third of the
 *  page — and a row is never taller than 48 px (a phone on its side gives a
 *  page 172 px, and 57 px rows read as gaps between facts) nor shorter than
 *  the 38 px its two lines and their air need. */
export const PLATE_FACT_ROWS_PER_PAGE = 3;
export const PLATE_FACT_ROW_MAX_PX = 48;
export const PLATE_FACT_ROW_MIN_PX = 38;

/** The grid row, as CSS: a third of the page it stands on (the page is a size
 *  container, so `100cqh` IS the page), clamped to the two bounds above. */
export const PLATE_FACT_ROW_HEIGHT =
  `clamp(${PLATE_FACT_ROW_MIN_PX}px, calc(100cqh / ${PLATE_FACT_ROWS_PER_PAGE}), ${PLATE_FACT_ROW_MAX_PX}px)`;

/** …and the same rule as arithmetic, for whoever has to argue a page fits. */
export function plateFactRowPx(pageHeightPx: number): number {
  const height = Number.isFinite(pageHeightPx) ? Math.max(0, pageHeightPx) : 0;
  return Math.min(
    PLATE_FACT_ROW_MAX_PX,
    Math.max(PLATE_FACT_ROW_MIN_PX, height / PLATE_FACT_ROWS_PER_PAGE),
  );
}

/** The room a paged plate leaves its pages: its height less its two edge
 *  pixels (`spatialPlate` draws a top and a bottom edge), the tag row and the
 *  rule under it. */
export function platePageHeightPx(plateHeightPx: number): number {
  const height = Number.isFinite(plateHeightPx) ? plateHeightPx : 0;
  return Math.max(0, height - 2 - PLATE_PAGE_TAG_PX - PLATE_PAGE_RULE_PX);
}

export interface PlatePageTag {
  id: string;
  tag: string;
  /** Held for a record on its way: shown, dim, and not pressable yet. */
  pending?: boolean;
}

/**
 * A paged plate's head: its tags, and the open page's module code.
 *
 * Tags share the row's width (each at least a hand's reach), so four stand
 * wide apart and six still fit a 344 px plate (327 px of tags, from the
 * shipped face's advance widths). The code is optional because a row with no
 * room for it is better without it than with half of it.
 */
export function PlatePageTags({ pages, open, onOpen, code, accent, label }: {
  pages: readonly PlatePageTag[];
  open: string;
  onOpen: (id: string) => void;
  /** The open page's module code — `SCAN·01`, `LINK·02` — or none. */
  code?: string | null;
  accent: string;
  /** What the row is, for a reader who arrives by assistive technology. */
  label: string;
}) {
  // A tab list is one stop for the keyboard, and the arrows walk it — the
  // pattern a screen reader announces a tab list by.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const live = pages.filter((page) => !page.pending);
    const index = live.findIndex((page) => page.id === open);
    if (index < 0 || live.length < 2) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = live[(index + step + live.length) % live.length];
    onOpen(next.id);
    const row = event.currentTarget;
    queueMicrotask(() => row.querySelector<HTMLElement>(`[data-plate-page-tag="${next.id}"]`)?.focus());
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      data-plate-page-tags="true"
      onKeyDown={onKeyDown}
      style={{
        display: 'flex',
        alignItems: 'stretch',
        minWidth: 0,
        boxSizing: 'content-box',
        height: PLATE_PAGE_TAG_PX,
        // The plate's zone break: the tags are the instrument's chrome, the
        // page under them is its reading.
        borderBottom: `${PLATE_PAGE_RULE_PX}px solid ${rgba(accent, 0.32)}`,
      }}
    >
      {pages.map((page) => {
        const on = page.id === open;
        return (
          <button
            key={page.id}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            disabled={page.pending === true}
            data-plate-page-tag={page.id}
            data-plate-page-tag-state={on ? 'open' : page.pending ? 'pending' : 'closed'}
            onClick={() => onOpen(page.id)}
            style={{
              flex: '1 1 auto',
              minWidth: TOUCH_TARGET_MIN_PX,
              height: PLATE_PAGE_TAG_PX,
              margin: 0,
              padding: '0 6px',
              border: 0,
              background: 'transparent',
              // The open page is marked where the mock marks it: an underline
              // in the plate's accent, drawn inside the tag so the rule under
              // the row stays one line.
              boxShadow: on ? `inset 0 -2px 0 ${accent}` : undefined,
              color: on ? accent : HUD_COLORS.dim,
              opacity: page.pending ? REVEAL_GHOST_OPACITY : 1,
              fontFamily: HUD_FONTS.tech,
              fontWeight: 700,
              fontSize: HUD_TYPE.section,
              letterSpacing: 1.4,
              lineHeight: 1,
              whiteSpace: 'nowrap',
              cursor: page.pending ? 'default' : 'pointer',
            }}
          >
            {page.tag}
          </button>
        );
      })}
      {code ? <PlateModuleCode code={code} /> : null}
    </div>
  );
}

/**
 * One page of a paged plate: the room under the tags, and whether it scrolls.
 *
 * `scroll="none"` is a promise that the page fits — FACTS makes it — and the
 * page clips rather than growing a scrollbar nobody designed. `scroll="auto"`
 * is a page that may outgrow its room; it scrolls, says so in
 * `data-plate-page-scroll`, and wears the scroll gauge (`ScrollGauge.tsx`):
 * edge fades and a diamond on a gutter line, drawn OVER the page's right edge
 * in the plate's accent, with the native bar hidden under them. The gauge
 * takes no room: the page is exactly as wide and as tall as it was counted to
 * be.
 *
 * The page stands in a viewport (`data-plate-page-viewport`) that does not
 * scroll and holds the gauge beside it — the box the gauge's state is written
 * on. It is there for a page that fits too, so a page whose room changes
 * between fitting and not keeps its element (and its reader's place).
 *
 * The page is a SIZE container: a fact row is a third of `100cqh`, which is
 * this box, so the rows divide whatever height the plate was given without
 * anybody measuring it.
 */
export function PlatePage({ id, scroll, accent, attributes, children }: {
  id: string;
  scroll: 'none' | 'auto';
  /** The plate's accent, which its gauge wears. */
  accent?: string;
  attributes?: Record<string, string | number | undefined>;
  children: ReactNode;
}) {
  const pageRef = useRef<HTMLDivElement>(null);
  const gauged = scroll === 'auto';
  useScrollGauge(pageRef, { enabled: gauged });
  return (
    <div
      data-plate-page-viewport={id}
      data-scroll-gauge-viewport={gauged ? 'true' : undefined}
      style={{
        position: 'relative',
        height: '100%',
        minHeight: 0,
        minWidth: 0,
        ...(accent ? { [SCROLL_GAUGE.accent]: accent } : {}),
      } as CSSProperties}
    >
      <div
        ref={pageRef}
        role="tabpanel"
        data-plate-page={id}
        data-plate-page-scroll={scroll}
        {...attributes}
        className={gauged ? SCROLL_GAUGE.scroller : undefined}
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          height: '100%',
          minHeight: 0,
          minWidth: 0,
          containerType: 'size',
          overflowX: 'hidden',
          overflowY: gauged ? 'auto' : 'hidden',
          overscrollBehavior: 'contain',
        }}
      >
        {children}
      </div>
      {gauged ? <ScrollGauge /> : null}
    </div>
  );
}

/** Two facts to a row, each row a third of the page — or, for a page that
 *  stands as many rows as it holds (an entity card's), each row the height it
 *  is given. */
export function PlateFactGrid({ children, rowHeight = PLATE_FACT_ROW_HEIGHT }: {
  children: ReactNode;
  rowHeight?: string;
}) {
  return (
    <div
      data-plate-fact-grid="true"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gridAutoRows: rowHeight,
        minWidth: 0,
      }}
    >
      {children}
    </div>
  );
}

/** An empty cell that keeps a column's place in a fact grid: the row's rule
 *  runs under it, and nothing else does. */
export function PlateFactBlank({ span = 1 }: { span?: 1 | 2 }) {
  return (
    <span
      aria-hidden="true"
      data-plate-fact-blank="true"
      style={{
        gridColumn: span === 2 ? '1 / -1' : undefined,
        borderBottom: `1px solid ${rgba(HUD_COLORS.dim, 0.16)}`,
      }}
    />
  );
}
