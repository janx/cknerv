import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { HUD_MOTION, HUD_RAIL } from './hudTheme';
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

/**
 * The line under a bar: its legend at rest, the lit thing's gloss otherwise,
 * in one grid cell so the line's box is the larger of the two at all times.
 * `lineStyle` is the legend's own type (face, size, line height, margin), worn
 * by the gloss too, so the two are one line of the same height.
 */
export function GlossLine({ id, gloss, lineStyle, children }: {
  id: string;
  /** What the lit thing says, or `null` at rest. */
  gloss: ReactNode | null;
  lineStyle: CSSProperties;
  /** The legend: what the line says at rest. */
  children: ReactNode;
}) {
  // The last gloss stays standing at nothing while it fades out, so the way
  // back is a fade too and not an empty line. Before the first there is none,
  // and the line's box is the legend's (they share the cell): no text at rest.
  const shown = useRef<ReactNode>(null);
  if (gloss !== null) shown.current = gloss;
  const fade = `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
  return (
    <div data-hud-gloss={gloss === null ? 'rest' : 'gloss'} style={{ display: 'grid', minWidth: 0 }}>
      <div style={{ gridArea: '1 / 1', minWidth: 0, opacity: gloss === null ? 1 : 0, transition: fade }}>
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
          transition: fade,
        }}
      >
        {shown.current}
      </div>
    </div>
  );
}
