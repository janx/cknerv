import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { HUD_COLORS, HUD_FONTS, HUD_MOTION, HUD_RAIL, HUD_TYPE } from './hudTheme';
import { focusIsVisible } from './primitives';

// ——— EXPLANATIONS SET BY THE HUD (B-1, D-9) ——————————————————————————————
//
// A segmented bar answered the pointer with one OS tooltip for the whole bar —
// after the browser's delay, in the system's font, never on touch, never by
// keyboard, and on the right rail never at all. COUNTRIES draws twenty-odd
// slivers and its legend names four; the rest existed only in that bubble.
//
// So the bar answers in its own ink. Each segment is a leaf that answers a
// pointer (`data-hud-answers`, T34a's rule), and the line the bar already
// prints under itself — its legend — is a GLOSS LINE: under a pointer, a
// keyboard focus or a tap it reads `NAME count · share` for the segment in that
// segment's hue, and on leaving it returns to the legend. The line costs no
// room: the legend and the gloss stand in one grid cell, both laid out all the
// time, and only their ink crosses, on `flip` (a DOM fade, kept under reduced
// motion; nothing travels). The segment itself brightens, its neighbours dim —
// ink again, never its measure.
//
// A sliver one pixel wide cannot be pointed at comfortably, so the BAR is one
// keyboard stop and the arrow keys walk its segments (←/→, Home/End): one stop
// per bar rather than one per segment, because a tab through PEER·02 should not
// cost two dozen presses. Focus on the bar itself reads the bar's own gloss —
// what used to be its title (its provenance, the count that is not a segment).
// Its caption answers a pointer with the same gloss.

/** What is lit: a segment by its index, the bar as a whole, or nothing. */
export type GlossHot = number | 'bar' | null;

/** The next lit thing for a key, walking bar → segment 0 → … → last. Pure:
 *  `null` is a key the bar does not answer. */
export function glossStep(hot: GlossHot, key: string, count: number): GlossHot | null {
  if (count <= 0) return null;
  const at = typeof hot === 'number' ? hot : -1;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.min(count - 1, at + 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return at <= 0 ? 'bar' : at - 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** A segment's ink while something is lit: the lit one brighter, its
 *  neighbours dimmer, nothing at rest. */
export function glossSegmentFilter(hot: GlossHot, index: number): string | undefined {
  if (typeof hot !== 'number') return undefined;
  return hot === index ? 'brightness(1.5)' : 'brightness(0.55)';
}

/** How long a finger's tap holds a gloss: a finger has no hover to keep it. */
export const GLOSS_TAP_HOLD_MS = HUD_MOTION.hold;

type Answer = {
  [HUD_RAIL.answers]: true;
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
};

/**
 * One bar's lit thing, and the props that light it. A LEAF's state: only the
 * bar that is pointed at re-renders.
 */
export function useGloss(count: number, label: string): {
  hot: GlossHot;
  glossId: string;
  barProps: {
    role: 'group';
    tabIndex: number;
    'aria-label': string;
    'aria-describedby': string;
    'data-hud-gloss-bar': string;
    onFocus: (event: FocusEvent<HTMLElement>) => void;
    onBlur: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  captionProps: Answer;
  segmentProps: (index: number) => Answer & { 'data-hud-hot'?: 'true' };
} {
  const [hot, setHot] = useState<GlossHot>(null);
  const glossId = useId();
  const tap = useRef<number | null>(null);
  useEffect(() => () => { if (tap.current !== null) window.clearTimeout(tap.current); }, []);
  const answer = useCallback((target: GlossHot): Answer => ({
    [HUD_RAIL.answers]: true,
    onPointerEnter: (event) => { if (event.pointerType === 'mouse') setHot(target); },
    onPointerLeave: (event) => {
      if (event.pointerType === 'mouse') setHot((current) => (current === target ? null : current));
    },
    onPointerDown: (event) => {
      if (event.pointerType === 'mouse') return;
      if (tap.current !== null) window.clearTimeout(tap.current);
      setHot(target);
      tap.current = window.setTimeout(() => {
        tap.current = null;
        setHot((current) => (current === target ? null : current));
      }, GLOSS_TAP_HOLD_MS);
    },
  }), []);
  return {
    hot,
    glossId,
    barProps: {
      role: 'group',
      tabIndex: 0,
      'aria-label': label,
      'aria-describedby': glossId,
      'data-hud-gloss-bar': label,
      // A keyboard's focus lights the bar's own gloss; a pointer's press on a
      // segment focuses the bar too, and must not take the segment's away.
      onFocus: (event) => { if (focusIsVisible(event.currentTarget)) setHot('bar'); },
      onBlur: () => setHot(null),
      onKeyDown: (event) => {
        const next = glossStep(hot, event.key, count);
        if (next === null) return;
        event.preventDefault();
        setHot(next);
      },
    },
    captionProps: answer('bar'),
    segmentProps: (index) => ({
      ...answer(index),
      ...(hot === index ? { 'data-hud-hot': 'true' as const } : null),
    }),
  };
}

/** The crossing every gloss makes, both ways: a DOM fade, kept under reduced
 *  motion (`MOTION_POLICY`), and nothing travels. */
const GLOSS_FADE = `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;

/**
 * What a gloss surface shows: the lit gloss, or — for one `flip` after it went
 * out — the last one, standing at nothing while it fades, so the way back is a
 * fade too and not an empty line. Then it is let go, so at rest the surface
 * holds no text at all and a sentence read once is not left in the page.
 */
function useHeldGloss<T>(gloss: T | null): T | null {
  const shown = useRef<T | null>(null);
  if (gloss !== null) shown.current = gloss;
  const [, letGo] = useState(0);
  const resting = gloss === null;
  useEffect(() => {
    if (!resting || shown.current === null) return undefined;
    const timer = window.setTimeout(() => { shown.current = null; letGo((n) => n + 1); }, HUD_MOTION.flip);
    return () => window.clearTimeout(timer);
  }, [resting]);
  return shown.current;
}

/**
 * The line under a bar: its legend at rest, the lit thing's gloss otherwise,
 * in one grid cell so the line's box is the larger of the two at all times.
 * `lineStyle` is the legend's own type (face, size, line height, margin), worn
 * by the gloss too, so the two are one line of the same height. A gloss here
 * is a reading, one line long: it clips, never wraps (a gloss of sentences
 * stands in a plate of its own — `GlossPlate`).
 */
export function GlossLine({ id, gloss, lineStyle, children }: {
  id: string;
  /** What the lit thing says, or `null` at rest. */
  gloss: ReactNode | null;
  lineStyle: CSSProperties;
  /** The legend: what the line says at rest. */
  children: ReactNode;
}) {
  const shown = useHeldGloss(gloss);
  return (
    <div data-hud-gloss={gloss === null ? 'rest' : 'gloss'} style={{ display: 'grid', minWidth: 0 }}>
      <div style={{ gridArea: '1 / 1', minWidth: 0, opacity: gloss === null ? 1 : 0, transition: GLOSS_FADE }}>
        {children}
      </div>
      <div
        id={id}
        aria-live="polite"
        data-hud-gloss-line="true"
        style={{
          ...lineStyle,
          gridArea: '1 / 1',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          opacity: gloss === null ? 0 : 1,
          transition: GLOSS_FADE,
        }}
      >
        {shown}
      </div>
    </div>
  );
}

// ——— A PLATE'S GLOSS, OVER THE PLATE (U-40) ——————————————————————————————
//
// A card's footer that glosses its rows cannot do it in a line: the sentences
// are paragraphs, and a cell reserved as tall as the longest of them stood the
// cohort card 31.5 px taller AT REST — two printed lines over three empty ones,
// the first thing the eye lands on, in a card decluttered over many rounds.
// So a lit gloss is INK, never layout: it stands in a plate of its own laid OVER
// the footer — the footer's own ground, edge, cut and type, so it reads as the
// footer speaking — on its left, right and top edge, as tall as its sentence
// and never shorter than the footer, and it may hang below the card. Out of
// flow, it moves nothing and nothing the scene-card solver measures (the card's
// border box) changes; it takes no pointer, so the row under a hand keeps it.
//
// A card clamped into the bottom band stands 14 px off the viewport's foot,
// and a plate hanging from it would lose its last lines. So when its bottom
// would pass the viewport's bottom it anchors by its BOTTOM to the footer's
// bottom and grows upward over the plates above instead — decided once, when a
// gloss lights (`glossPlateAnchor`), never per frame.

/** Which way a gloss plate grows from the footer it stands over. */
export type GlossPlateAnchor = 'below' | 'above';

/**
 * Where a lit gloss plate stands. Pure: the footer's box in viewport
 * coordinates, the plate's height (its sentence's, never less than the
 * footer's) and the viewport's in, a side out. It hangs from the footer's TOP
 * while its bottom stays inside the viewport; otherwise it rises from the
 * footer's BOTTOM — and where neither side holds the whole of it, it takes the
 * side that shows more of the sentence.
 */
export function glossPlateAnchor(
  footer: { top: number; bottom: number },
  plateHeight: number,
  viewportHeight: number,
): GlossPlateAnchor {
  const height = Math.max(plateHeight, footer.bottom - footer.top);
  if (footer.top + height <= viewportHeight) return 'below';
  if (footer.bottom - height >= 0) return 'above';
  const shownBelow = Math.max(0, viewportHeight - footer.top);
  const shownAbove = Math.max(0, footer.bottom);
  return shownBelow >= shownAbove ? 'below' : 'above';
}

/**
 * A plate that glosses: its own sentence at rest, a lit row's sentence in a
 * plate laid over it otherwise. `plateStyle` is the plate's whole look — ground,
 * edge, cut, padding, type — worn by the rest and by the gloss alike.
 * `attributes` stamp the plate's box (the seat), which is exactly the rest
 * plate's box in every state: the gloss is out of flow.
 */
export function GlossPlate({ id, gloss, plateStyle, attributes, children }: {
  id: string;
  /** The lit row's sentence, or `null` at rest. */
  gloss: string | null;
  plateStyle: CSSProperties;
  attributes?: Record<string, string | boolean>;
  /** What the plate says at rest. */
  children: ReactNode;
}) {
  const shown = useHeldGloss(gloss);
  const seatRef = useRef<HTMLDivElement | null>(null);
  const glossRef = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<GlossPlateAnchor>('below');
  // Read once per gloss that lights — the footer's box, the plate's height,
  // the viewport's — before the frame paints it; never per frame.
  useLayoutEffect(() => {
    const seat = seatRef.current;
    const plate = glossRef.current;
    if (gloss === null || !seat || !plate) return;
    const box = seat.getBoundingClientRect();
    setAnchor(glossPlateAnchor(box, plate.offsetHeight, window.innerHeight));
  }, [gloss]);
  return (
    <div
      ref={seatRef}
      {...attributes}
      style={{
        position: 'relative',
        zIndex: 1,
        minWidth: 0,
        boxSizing: 'border-box',
        pointerEvents: 'auto',
      }}
    >
      <div data-hud-gloss={gloss === null ? 'rest' : 'gloss'} style={plateStyle}>
        <div style={{ opacity: gloss === null ? 1 : 0, transition: GLOSS_FADE }}>{children}</div>
      </div>
      <div
        ref={glossRef}
        id={id}
        aria-live="polite"
        data-hud-gloss-line="true"
        data-hud-gloss-plate={anchor}
        style={{
          ...plateStyle,
          position: 'absolute',
          left: 0,
          right: 0,
          ...(anchor === 'below' ? { top: 0 } : { bottom: 0 }),
          zIndex: 2,
          minHeight: '100%',
          boxSizing: 'border-box',
          color: HUD_COLORS.ink,
          pointerEvents: 'none',
          userSelect: 'none',
          opacity: gloss === null ? 0 : 1,
          transition: GLOSS_FADE,
        }}
      >
        {shown}
      </div>
    </div>
  );
}

// ——— A CARD'S ROWS, GLOSSED IN ITS FOOTER (T34c) ——————————————————————————
//
// The cohort card keeps its explanations off its face — rightly: a paragraph
// between a reader and the next number — and put them in ten OS tooltips,
// which on this dialect, whose whole subject is the precision of its claims,
// was the one text in the instrument not set by the instrument (report C, 6).
// They are glosses now: a row that carries one wears the proof's dim `◇`
// (`GlossMark`), and under a pointer, a keyboard's focus or a tap the card's
// footer plate reads the row's sentence in place of its own, then returns.

/** What a row that carries a gloss spreads: it answers a pointer, takes a
 *  keyboard stop and is described by the line its sentence appears in. */
export interface RowAnswer {
  tabIndex: number;
  'aria-describedby': string;
  [HUD_RAIL.answers]: true;
  'data-hud-hot'?: 'true';
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: (event: FocusEvent<HTMLElement>) => void;
}

/** One card's lit row, and what each glossed row spreads. A row's focus — a
 *  keyboard's or a press's — lights it, since a row has only one thing to say. */
export function useGlossRows<K extends string>(): {
  hot: K | null;
  glossId: string;
  rowAnswer: (key: K) => RowAnswer;
} {
  const [hot, setHot] = useState<K | null>(null);
  const glossId = useId();
  const tap = useRef<number | null>(null);
  useEffect(() => () => { if (tap.current !== null) window.clearTimeout(tap.current); }, []);
  const release = (key: K) => setHot((current) => (current === key ? null : current));
  return {
    hot,
    glossId,
    rowAnswer: (key) => ({
      tabIndex: 0,
      'aria-describedby': glossId,
      [HUD_RAIL.answers]: true,
      ...(hot === key ? { 'data-hud-hot': 'true' as const } : null),
      onPointerEnter: (event) => { if (event.pointerType === 'mouse') setHot(key); },
      onPointerLeave: (event) => { if (event.pointerType === 'mouse') release(key); },
      onPointerDown: (event) => {
        if (event.pointerType === 'mouse') return;
        if (tap.current !== null) window.clearTimeout(tap.current);
        setHot(key);
        tap.current = window.setTimeout(() => { tap.current = null; release(key); }, GLOSS_TAP_HOLD_MS);
      },
      onFocus: () => setHot(key),
      onBlur: () => release(key),
    }),
  };
}

/** The mark a row that carries a gloss wears beside its label: the identity
 *  proof's unread `◇`, dim — "there is more here", never a word at rest. */
export function GlossMark() {
  return (
    <span
      aria-hidden="true"
      data-hud-gloss-mark="true"
      style={{ flex: '0 0 auto', fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.micro, color: HUD_COLORS.dim }}
    >
      ◇
    </span>
  );
}
