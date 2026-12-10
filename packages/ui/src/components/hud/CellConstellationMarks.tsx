import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import {
  CONSTELLATION_RETICLE_PX,
  type ConstellationSlot,
} from '../../derives/cellConstellation.derive';
import {
  CONSTELLATION_SLOTS,
  invalidateConstellationFrame,
  type CellConstellationHandles,
} from './cellConstellationFrame';
import {
  CELL_CARD_ACCENT,
  CJK_BASELINE_LIFT,
  COMPANION_OPACITY,
  HUD_COLORS,
  HUD_FONTS,
  HUD_MOTION,
  HUD_TYPE,
  rgba,
} from './hudTheme';
import { CloseButton, CopyText, StatusLamp } from './primitives';
import { formatAge, formatAgeTierChars } from './cellFormat';
import { useHudClockSelector } from './hudClock';

/** What each leader says about itself. The module tag rides the LINE now and
 *  not the panel's head (the user's direction of 2026-09-10: 「有提示连接线连到
 *  三个panel」) — the tag names a relationship, and the line IS the
 *  relationship, so it is said once on the thing it is about. A reader who
 *  follows a line knows what is at the end of it before arriving. */
export const CONSTELLATION_TAG: { [slot: string]: string } = {
  specimen: 'CELL SCAN',
  analysis: 'SCAN·01',
  reader: 'SCAN·02',
  trace: 'SCAN·03',
};

/**
 * The selected fact's colour, as the overlay's root writes it (`--cell-accent`
 * and its three alphas, `CellInspectionOverlay`), read by the marks that tie
 * the SELECTED fact to the Cell on stage (D-7, M-5): the analysis leader — its
 * stroke, its dot, its tag — and the reticle. A fact pressed in SCAN·01 used to
 * re-tint that plate alone while the line from it to the Cell stayed rose; the
 * gesture "this fact → that thing" stopped at the plate's edge. The leaders to
 * the other instruments stay rose: they tie the Cell to CELL SCAN and SCAN·02,
 * not to the fact. Each falls back to the rose it wears at rest where no root
 * writes the variable (a lab, a test of the bare marks).
 */
export const CELL_ACCENT_VAR = {
  accent: `var(--cell-accent, ${CELL_CARD_ACCENT})`,
  line: `var(--cell-accent-line, ${rgba(CELL_CARD_ACCENT, 0.72)})`,
  chip: `var(--cell-accent-chip, ${rgba(CELL_CARD_ACCENT, 0.4)})`,
  glow: `var(--cell-accent-glow, ${rgba(CELL_CARD_ACCENT, 0.35)})`,
} as const;

/** A re-tint is a state change: it crosses on `flip`, a DOM fade that reduced
 *  motion keeps (`MOTION_POLICY`). */
function accentFade(...properties: string[]): string {
  return properties.map((property) => `${property} ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`).join(', ');
}

/**
 * The leaders that carry their module tag. On a phone the reading plate prints
 * its code once, in its own tag row, where it follows the open page (`SCAN·01`
 * on the register's pages, `SCAN·02` on BYTES — O-22): the leader to it carries
 * none, or the code would stand twice and disagree on BYTES. Everywhere else
 * every leader carries its tag, as it always has.
 *
 * Only the tag goes: the leader keeps its line, and the solver is handed the
 * label room it was always handed, so where a phone's plates stand does not
 * move by a pixel.
 */
export function taggedLeaderSlots(
  present: readonly ConstellationSlot[],
  phone: boolean,
): readonly ConstellationSlot[] {
  return phone ? present.filter((slot) => slot !== 'analysis') : present;
}

function LeaderLabel({ handles, slot }: {
  handles: CellConstellationHandles;
  slot: ConstellationSlot;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const handle = handles.leaders[slot];
    handle.label = node;
    if (!node) return undefined;
    if (handles.motionSuspended) node.style.visibility = 'hidden';
    const measure = () => {
      const box = node.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      if (Math.abs(box.width - handle.labelWidth) < 0.5
        && Math.abs(box.height - handle.labelHeight) < 0.5) return;
      handle.labelWidth = box.width;
      handle.labelHeight = box.height;
      invalidateConstellationFrame(handles);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return () => { handle.label = null; };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => { observer.disconnect(); handle.label = null; };
  }, [handles, slot]);
  // The analysis tag names the leader to the selected fact's plate: it wears
  // the fact's colour with its line (`CELL_ACCENT_VAR`).
  const tied = slot === 'analysis';
  return (
    <span
      ref={ref}
      data-cell-leader-label={slot}
      aria-hidden="true"
      style={{
        position: 'absolute', left: 0, top: 0, zIndex: 2, padding: '1px 6px',
        pointerEvents: 'none', willChange: 'transform', whiteSpace: 'nowrap',
        background: rgba(HUD_COLORS.stageGround, 0.92),
        border: `1px solid ${tied ? CELL_ACCENT_VAR.chip : rgba(CELL_CARD_ACCENT, 0.4)}`,
        fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.label, letterSpacing: 1.2,
        color: tied ? CELL_ACCENT_VAR.accent : CELL_CARD_ACCENT,
        ...(tied ? { transition: accentFade('border-color', 'color') } : null),
      }}
    >
      {CONSTELLATION_TAG[slot]}
    </span>
  );
}

const BRACKET_PX = 16;

function bracket(corner: 'tl' | 'tr' | 'bl' | 'br'): CSSProperties {
  const top = corner === 'tl' || corner === 'tr';
  const left = corner === 'tl' || corner === 'bl';
  return {
    position: 'absolute',
    width: BRACKET_PX,
    height: BRACKET_PX,
    [top ? 'top' : 'bottom']: 0,
    [left ? 'left' : 'right']: 0,
    [top ? 'borderTop' : 'borderBottom']: `2px solid ${CELL_ACCENT_VAR.accent}`,
    [left ? 'borderLeft' : 'borderRight']: `2px solid ${CELL_ACCENT_VAR.accent}`,
    transition: accentFade('border-color'),
  };
}

/**
 * The mark on the cell itself.
 *
 * Until now the only thing saying THIS cell was selected was a tether running
 * off to a card that was routinely standing on the cell's own neighbourhood.
 * Four brackets is the viewfinder idiom the CELL SCAN square has always worn,
 * turned on the specimen instead of on the window that magnifies it, and the
 * shadow under it is what lets a 2 px mark read over the galaxy's brightest
 * nebula — the same reason a map label is set with a halo.
 */
export function CellReticle({ handles }: { handles: CellConstellationHandles }) {
  const reticleRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    handles.reticle = reticleRef.current;
    invalidateConstellationFrame(handles);
    return () => { handles.reticle = null; };
  }, [handles]);
  return (
    <div
      ref={reticleRef}
      data-cell-selection-reticle="true"
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: CONSTELLATION_RETICLE_PX,
        height: CONSTELLATION_RETICLE_PX,
        pointerEvents: 'none',
        willChange: 'transform',
        filter: `drop-shadow(0 0 3px ${rgba(HUD_COLORS.ground, 0.95)}) drop-shadow(0 0 7px ${CELL_ACCENT_VAR.glow})`,
        transition: accentFade('filter'),
        zIndex: 4,
      }}
    >
      <span style={bracket('tl')} />
      <span style={bracket('tr')} />
      <span style={bracket('bl')} />
      <span style={bracket('br')} />
    </div>
  );
}

/** The tracking of the chip's state line — the lamp and the AGE beside it —
 *  read in ONE place by the letters and by the room reserved for them, so the
 *  two cannot disagree about how wide a character is. */
const CHIP_STATE_TRACKING = { letterSpacing: 0.9 } as const;

const CHIP_AGE_PREFIX = 'AGE ';

/** The room the chip's AGE stands in: the widest age of its tier (see
 *  `formatAgeTierChars`) after `AGE `, in the mono face the chip prints in —
 *  one `ch` per character, plus the tracking every character carries. */
export function chipAgeReserve(chars: number): string {
  return `calc(${CHIP_AGE_PREFIX.length + chars} * (1ch + ${CHIP_STATE_TRACKING.letterSpacing}px))`;
}

/** How long the Cell has stood, ticking (report B, B-12).
 *
 *  The age used to be taken once, when the Cell was selected, so a Cell born a
 *  block ago read `AGE 7S` beside a lit LIVE lamp and still read `AGE 7S` two
 *  minutes later — a frozen second-count next to a live lamp reads as a stalled
 *  instrument. It is a leaf on the HUD's one wall clock now: this span, and
 *  nothing else of the card, renders when the second turns.
 *
 *  ⚠️ AND IT TICKS IN A BOX THAT DOES NOT. The chip is an obstacle the
 *  constellation walks around, measured by a ResizeObserver; an age whose
 *  width followed its digits would re-ask the walk every time `9S` became
 *  `10S`. The span reserves the widest age of the tier it is in, so the chip
 *  keeps one width for a whole tier and grows once, at the turn into the
 *  next.
 *
 *  ⚠️ A SPENT CELL'S AGE STOPS AT ITS DEATH. The chip says how long the Cell
 *  STOOD; a count still running beside a dark lamp says something there is
 *  still alive. A spent Cell prints the span from its birth to its death and
 *  never asks the clock — the same word, in the same tier's room. */
export function CellChipAge({ bornAtMs, deathAtMs }: {
  bornAtMs: number;
  /** When the Cell was spent; `null`, absent or 0 for a Cell still live. */
  deathAtMs?: number | null;
}) {
  if (deathAtMs && deathAtMs > 0) {
    return (
      <ChipAgeSpan
        age={formatAge(bornAtMs, deathAtMs)}
        chars={formatAgeTierChars(bornAtMs, deathAtMs)}
      />
    );
  }
  return <TickingChipAge bornAtMs={bornAtMs} />;
}

function TickingChipAge({ bornAtMs }: { bornAtMs: number }) {
  const age = useHudClockSelector((clock) => formatAge(bornAtMs, clock));
  const chars = useHudClockSelector((clock) => formatAgeTierChars(bornAtMs, clock));
  return <ChipAgeSpan age={age} chars={chars} />;
}

function ChipAgeSpan({ age, chars }: { age: string; chars: number }) {
  return (
    <span data-cell-chip-age style={{ minWidth: chipAgeReserve(chars) }}>
      {`${CHIP_AGE_PREFIX}${age}`}
    </span>
  );
}

/**
 * The cell's own name, on the cell.
 *
 * LAW 4, and it is what makes three instruments read as three readings of one
 * thing rather than as three windows that happen to be open. The identity used
 * to title the register — one of the three — which was defensible while they
 * were one card and is not while they are not: a Cell's id is a fact about the
 * specimen, not about the dossier.
 */
export function CellNameChip({
  handles,
  id,
  outpoint,
  outpointWhole,
  live,
  lifetime,
  onClose,
  maxWidth,
}: {
  handles: CellConstellationHandles;
  id: number | string;
  outpoint: string;
  /** The outpoint the chip prints shortened, whole: a press on it copies
   *  this (B-2). Absent, the outpoint is printed and copies nothing. */
  outpointWhole?: string;
  live: boolean;
  /** What stands after the lamp: the overlay hands it `CellChipAge`, a leaf on
   *  the HUD clock, or nothing for a Cell born before the retained window. */
  lifetime: ReactNode;
  onClose: () => void;
  /** A phone's stage width (O-21): the chip stands no wider, its outpoint —
   *  the long middle, and the one fact the reading plate also carries — gives
   *  way first, and its close stands inside its own box. Absent everywhere
   *  that wears rails, where the chip is exactly what it was. */
  maxWidth?: number;
}) {
  const fitted = typeof maxWidth === 'number';
  const chipRef = useRef<HTMLDivElement>(null);
  // The chip is an obstacle to the walk, so its measure has to reach the walk.
  // It is one line of text whose width is the Cell's own id and outpoint, which
  // is to say it changes per selection and never per frame.
  useLayoutEffect(() => {
    const chip = chipRef.current;
    handles.chip = chip;
    if (!chip) return undefined;
    const measure = () => {
      const box = chip.getBoundingClientRect();
      if (Math.abs(box.width - handles.chipWidth) < 0.5
        && Math.abs(box.height - handles.chipHeight) < 0.5) return;
      handles.chipWidth = box.width;
      handles.chipHeight = box.height;
      invalidateConstellationFrame(handles);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(chip);
    return () => observer.disconnect();
  }, [handles, id, outpoint, lifetime]);
  return (
    <div
      ref={chipRef}
      data-cell-name-chip="true"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 8,
        padding: '3px 9px',
        whiteSpace: 'nowrap',
        pointerEvents: 'auto',
        willChange: 'transform',
        background: rgba(HUD_COLORS.stageGround, 0.92),
        border: `1px solid ${rgba(CELL_CARD_ACCENT, 0.34)}`,
        zIndex: 4,
        ...(fitted ? { boxSizing: 'border-box' as const, maxWidth } : null),
      }}
    >
      <span
        style={{
          fontFamily: HUD_FONTS.display,
          fontWeight: 600,
          fontSize: HUD_TYPE.section,
          letterSpacing: 1.6,
          color: CELL_CARD_ACCENT,
          textShadow: `0 0 9px ${rgba(CELL_CARD_ACCENT, 0.45)}`,
        }}
      >
        {`CELL // #${id}`}
      </span>
      <span
        style={{
          ...CJK_BASELINE_LIFT,
          fontFamily: HUD_FONTS.cjk,
          fontWeight: 400,
          fontSize: HUD_TYPE.label,
          // A phone's chip reads at the plates' floor (D-11); its outpoint
          // gives way first, so the chip still fits the stage (O-21).
          ...(fitted ? { fontSize: HUD_TYPE.section } : null),
          color: CELL_CARD_ACCENT,
          opacity: COMPANION_OPACITY,
        }}
      >
        细胞
      </span>
      {/* A press copies the outpoint whole, and the outpoint reads COPIED for
        * a hold, in a box reserved at its own width — the chip is an obstacle
        * the walk measures, and an answer that changed its width would move
        * every plate (B-2). Its `title` stays: on a phone the outpoint is the
        * item that gives way, so there the title is the clipped text's whole
        * self (and the phone's tripwire finds the outpoint by it). */}
      <CopyText
        value={outpointWhole}
        what="outpoint"
        clip={fitted}
        attributes={{ title: outpoint }}
        style={{
          fontSize: fitted ? HUD_TYPE.section : HUD_TYPE.label,
          letterSpacing: 0.9,
          color: HUD_COLORS.dim,
          // The only item that may shrink: everything else keeps its text.
          ...(fitted ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : null),
        }}
      >
        {outpoint}
      </CopyText>
      <span
        title={live ? 'LIVE' : 'SPENT'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          color: live ? HUD_COLORS.nominal : HUD_COLORS.ember, fontSize: HUD_TYPE.section,
          ...CHIP_STATE_TRACKING,
        }}
      >
        <StatusLamp color={live ? HUD_COLORS.nominal : HUD_COLORS.ember} lit={live} size={5.5} />
        {lifetime}
      </span>
      {/* The chip's own close is the whole constellation's — the instruments
        * each carry theirs, and this one dismisses the selection they are all
        * readings of. */}
      <span
        style={{
          position: 'relative',
          width: 14,
          height: 0,
          // Hung from the line's top, not its baseline, so the glyph stands
          // inside the chip rather than under its right end.
          ...(fitted ? { alignSelf: 'flex-start', flex: '0 0 auto' } : null),
        }}
      >
        <CloseButton onClose={onClose} title="Close · ESC or click outside" />
      </span>
    </div>
  );
}

/**
 * The lines, and the tags that ride them.
 *
 * Two strokes per leader: a near-black one under a rose one. A single hairline
 * disappears over the nebula's bright patches, which is the same problem — and
 * the same answer — as a caption set over a photograph.
 *
 * The SVG has no `viewBox`: it is inset over the layer, so one user unit is one
 * CSS pixel and the frame writer can put the anchor's own screen coordinates
 * straight onto the lines with no transform in between.
 */
export function CellConstellationLeaders({
  handles,
  slots,
  phone = false,
}: {
  handles: CellConstellationHandles;
  slots: readonly ConstellationSlot[];
  /** The phone class: the reading plate's leader rides untagged (O-22). */
  phone?: boolean;
}) {
  const present = CONSTELLATION_SLOTS.filter((slot) => slots.includes(slot));
  const rawMaskId = useId();
  const maskId = `cell-constellation-${rawMaskId.replace(/:/g, '')}`;
  const maskGroupRef = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    handles.maskGroup = maskGroupRef.current;
    invalidateConstellationFrame(handles);
    return () => { handles.maskGroup = null; };
  }, [handles]);
  return (
    <>
      <svg
        data-cell-constellation-leaders="true"
        aria-hidden="true"
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', zIndex: 1 }}
      >
        <defs>
          <mask id={maskId} x="0" y="0" width="100%" height="100%" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            <g ref={maskGroupRef} data-cell-constellation-mask-cuts="true" />
          </mask>
        </defs>
        {present.map((slot) => (
          <ConstellationLeader key={slot} handles={handles} slot={slot} maskId={maskId} />
        ))}
      </svg>
      {taggedLeaderSlots(present, phone).map((slot) => <LeaderLabel key={slot} handles={handles} slot={slot} />)}
    </>
  );
}

/** Keep the three SVG refs stable across ordinary parent renders. React calls
 * an inline callback ref with `null` and then the same node whenever that
 * callback gets a new identity. Treating those calls as geometry changes used
 * to cancel a partially advanced layout on quality/HUD renders and leave the
 * entire constellation hidden until another full solve landed. */
function ConstellationLeader({ handles, slot, maskId }: {
  handles: CellConstellationHandles;
  slot: ConstellationSlot;
  maskId: string;
}) {
  const groupRef = useRef<SVGGElement>(null);
  const underRef = useRef<SVGPathElement>(null);
  const overRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    const leader = handles.leaders[slot];
    leader.group = groupRef.current;
    leader.under = underRef.current;
    leader.over = overRef.current;
    leader.dot = dotRef.current;
    if (handles.motionSuspended) {
      if (leader.under) leader.under.style.visibility = 'hidden';
      if (leader.over) leader.over.style.visibility = 'hidden';
      if (leader.dot) leader.dot.style.visibility = 'hidden';
    }
    invalidateConstellationFrame(handles);
    return () => {
      leader.group = null;
      leader.under = null;
      leader.over = null;
      leader.dot = null;
    };
  }, [handles, slot]);
  // The leader to SCAN·01 ties the selected fact to the Cell, so its stroke and
  // its dot wear the fact's colour (`CELL_ACCENT_VAR`); the rest stay rose. The
  // attributes stay as they were: a style over a presentation attribute wins,
  // and the attribute is what a reader with no root sees.
  const tied = slot === 'analysis';
  return (
    <g
      ref={groupRef}
      data-cell-leader={slot}
      data-cell-leader-degraded="false"
      mask={`url(#${maskId})`}
    >
      <path
        ref={underRef}
        data-cell-leader-stroke="under"
        fill="none"
        strokeLinejoin="round"
        stroke={rgba(HUD_COLORS.ground, 0.85)}
        strokeWidth={3.5}
      />
      {/* The rose stroke is the one that says the leader is a leader, so it is
        * the one that says when it is only a fallback: the injected sheet
        * dashes it on `data-cell-leader-degraded`, while the near-black stroke
        * under it stays solid and keeps the line legible over the nebula. */}
      <path
        ref={overRef}
        data-cell-leader-stroke="over"
        fill="none"
        strokeLinejoin="round"
        stroke={rgba(CELL_CARD_ACCENT, 0.72)}
        strokeWidth={1.2}
        style={tied ? { stroke: CELL_ACCENT_VAR.line, transition: accentFade('stroke') } : undefined}
      />
      <circle
        ref={dotRef}
        r={3}
        fill={CELL_CARD_ACCENT}
        style={tied ? { fill: CELL_ACCENT_VAR.accent, transition: accentFade('fill') } : undefined}
        stroke={rgba(HUD_COLORS.ground, 0.85)}
        strokeWidth={1.5}
      />
    </g>
  );
}
