import { useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { CJK_BASELINE_LIFT, COMPANION_OPACITY, DIAMOND_ROTATION, HUD_COLORS, HUD_CONTROL_FILTER_TRANSITION, HUD_COPY_CONTROL_CLASS, HUD_COPY_WORD_CLASS, HUD_FONTS, HUD_MOTION, HUD_TYPE, REVEAL_GHOST_OPACITY, rgba } from './hudTheme';
import { useReducedMotion } from './useReducedMotion';
import { useCopyAcknowledge, type CopyAcknowledgement } from '../../hooks/useCopyAcknowledge';

// ——— The shape grammar ————————————————————————————————————————————————
//
// A HUD surface announces what KIND of thing it is with its corners, before a
// reader has taken in a single word of it. Four forms, and every surface in the
// overlay belongs to exactly one:
//
//   DOCKED PANEL — two corner brackets, top-left and bottom-right. The rails
//     are furniture: bolted to an edge of the frame, present the whole session,
//     read at rest. `HudPanel` below is the only way to draw one.
//
//   FLOATING / TRANSIENT OBJECT — one cut corner at the top right, `PLATE_CUT_PX`
//     deep, over an accent left edge. Anything that arrived because something
//     happened and leaves when it stops: the scene-anchored inspection plates
//     (`spatialPlate` further down), the replay banner (`BackfillBar.tsx`). The
//     cut is the whole tell — a clipped corner reads as a card laid ON the
//     instrument, where brackets read as part of it.
//
//   LIVE VIEWPORT / RETICLE — FOUR corner brackets. Not a panel at all but a
//     viewfinder: the CELL SCAN square in `CellDetailPanel.tsx`
//     (`portraitBracket`), which frames a live render you can drag. Two brackets
//     say "this is a surface"; four say "you are looking THROUGH this at
//     something". They are two idioms on purpose — nobody should ever "fix"
//     either one into the other.
//
//   EDGE-BOUND BAR — no corner treatment at all, because it owns no corners to
//     treat: the box spans the viewport and is cut off by it. `TopBand.tsx` is
//     the only one the HUD draws, and three readouts rent it (the boot record,
//     the stage composing, the data plane unwell). Neither docked nor floating;
//     it is the frame itself raising its voice.
//
//     ⚠️ Its own bottom EDGE stops short of both rails, and that is not a
//     fourth corner dialect — it is what lets this form cost no layout. The
//     band used to push both rails down by its 30px and let them spring back
//     when it stopped speaking; now it passes OVER the top of them and the
//     rails never move. A hairline at 0.45 crossing CKB·01's bracket is the
//     one thing that arrangement cannot survive, so the rule goes out before
//     it reaches one. The GROUND still runs to both viewport edges and is
//     still cut off by them, which is where the form's claim actually lives.
//
// One cut, one number, written once. Every clipped corner in the HUD comes from
// here, so a banner and a satellite plate can never disagree about the angle.

export const PLATE_CUT_PX = 12;

export const PLATE_CUT_CLIP = `polygon(0 0,calc(100% - ${PLATE_CUT_PX}px) 0,100% ${PLATE_CUT_PX}px,100% 100%,0 100%)`;

// ——— The marks ————————————————————————————————————————————————————————
//
// The other half of the shape grammar, and the half that spent its life being
// typed instead of drawn. A lamp, a caret, a direction, a menu icon, a drag
// affordance: none of these is a word, and every one of them shipped as a
// character — `●`, `▲`, `▼`, `▦`, `↔` — inside a text run.
//
// That is not a style opinion, it is a bug. The HUD's Latin faces are Google's
// pre-built `latin`-range woff2, and that range stops before the Geometric
// Shapes block entirely: not one of `● ▲ ▼ ▦ ↔` is in any face this repo
// ships, and none of them is in the upstream faces either. Every one of them
// was resolving out of whatever the reader's machine happened to have — the
// same silent fallback the Chinese subset is inventoried against in
// `src/fonts/README.md`, arriving from the side nobody had checked. A mark
// drawn here also gets what a borrowed glyph never had: an exact size, an
// exact colour, and a baseline it sits on rather than near.
//
// Three forms, and the vocabulary is deliberately small so a reader can learn
// it once:
//
//   LAMP — a condition. Lit is a filled disc, unlit is a ring, and the colour
//     is the reading. Wherever something can be well or unwell: the cadence
//     monitor's `FINE`/`FLATLINE`, a Cell's `LIVE`/`SPENT`.
//
//   DIRECTION — which way a quantity moved, or which way a disclosure opens.
//     A triangle, never an arrow: arrows are characters and belong in
//     sentences (see `HUD_FONTS`), triangles are marks and belong here.
//
//   PANEL GRID — the one icon in the overlay, on the control that shows and
//     hides panels. It draws what it opens.
//
// All four are `aria-hidden` by construction, and that is a claim each call
// site has to keep: a mark may only carry a meaning some WORD beside it also
// carries. `BORN`/`DIED` say the direction, `FINE` says the condition,
// `aria-expanded` says the disclosure. Nothing here is the sole carrier of
// anything, which is why nothing here needs a label.

/** A condition light. `lit` fills it; unlit leaves the ring, which is the
 *  off-state of a lamp rather than a second symbol standing in for one. */
export function StatusLamp({ color, lit = true, size = 5 }: {
  color: string;
  lit?: boolean;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      data-status-lamp={lit ? 'lit' : 'unlit'}
      style={{
        flex: '0 0 auto',
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        border: lit ? undefined : `1px solid ${color}`,
        background: lit ? color : 'transparent',
        boxShadow: lit ? `0 0 ${size}px ${color}` : undefined,
        boxSizing: 'border-box',
      }}
    />
  );
}

/** Which way. A CSS triangle, so it is the size it is asked to be at 7.5px —
 *  the rung where a borrowed glyph's own optical sizing stopped agreeing with
 *  the type beside it. */
export function DirectionMark({ direction, color, size = 5 }: {
  direction: 'up' | 'down';
  color: string;
  size?: number;
}) {
  const edge = `${size / 2}px solid transparent`;
  const point = `${size * 0.82}px solid ${color}`;
  return (
    <span
      aria-hidden="true"
      data-direction-mark={direction}
      style={{
        flex: '0 0 auto',
        display: 'inline-block',
        width: 0,
        height: 0,
        borderLeft: edge,
        borderRight: edge,
        borderTop: direction === 'down' ? point : undefined,
        borderBottom: direction === 'up' ? point : undefined,
      }}
    />
  );
}

/** The panels control's icon: four cells of a grid, the first one lit, drawn
 *  in the button's own ink so it can never disagree with the word beside it. */
export function PanelGridMark({ size = 7 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      data-panel-grid-mark
      style={{
        flex: '0 0 auto',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gridTemplateRows: '1fr 1fr',
        gap: 1,
        width: size,
        height: size,
      }}
    >
      {[0, 1, 2, 3].map((cell) => (
        <span key={cell} style={{ background: 'currentColor', opacity: cell === 0 ? 1 : 0.5 }} />
      ))}
    </span>
  );
}

/** A DIAMOND. The fifth mark, and the one that was never drawn: eleven hand-cut
 *  `rotate(45deg)` spans in five files (report F, F-12), at four sizes, six
 *  glow alphas and four different ways of filling the same shape.
 *
 *  What it means, everywhere it appears: A POINT ON A LINE. The scrubber's
 *  position on its track, the locked hop on its route, a stage on the read
 *  ladder, the sync ladder's two ends. That is why it is a diamond and not a
 *  lamp: a lamp is a condition, and a condition has no place on a scale.
 *
 *  Four fills, and the fill is what the point is doing:
 *
 *    none     a marker on nothing — the outline alone.
 *    ground   a HOLE. The mark sits ON its track rather than over it, which is
 *             the same knockout the strip's scrubber beads use and the reason
 *             `HUD_COLORS.ground` exists.
 *    wash     present but not reached — the outline with a tint inside it.
 *    solid    reached.
 *
 *  ONE GLOW, sized to the mark rather than chosen per site. The eleven sites
 *  spent 0.53, 0.55, 0.65, 0.67, 0.7, 0.72 and 1.0 on the same halo; none of
 *  them is a decision, and a halo that grows with its mark is the rule the
 *  numbers were groping for. */
export function DiamondMark({ color, size = 5, fill = 'none', glow = true, centered, attrs, style }: {
  color: string;
  size?: number;
  fill?: 'none' | 'ground' | 'wash' | 'solid';
  glow?: boolean;
  /** Which axes the mark is centred on its own position. The transform is the
   *  primitive's, so a caller positions with `left`/`top` and never writes the
   *  rotation itself — that is what let eleven of these drift. */
  centered?: 'x' | 'both';
  /** The site's own `data-*` hooks, the way `TopBand` takes its tenants'. A
   *  mark that names a scrubber or a route position is queried by tests and by
   *  the capture driver, and a primitive that swallowed those hooks would make
   *  itself unusable at exactly the sites that most need one. */
  attrs?: Record<string, string>;
  style?: CSSProperties;
}) {
  const translate = centered === 'both'
    ? 'translate(-50%, -50%) '
    : centered === 'x' ? 'translateX(-50%) ' : '';
  return (
    <span
      aria-hidden="true"
      data-diamond-mark={fill}
      {...attrs}
      style={{
        flex: '0 0 auto',
        boxSizing: 'border-box',
        width: size,
        height: size,
        border: `1px solid ${color}`,
        background: fill === 'ground'
          ? HUD_COLORS.ground
          : fill === 'wash' ? rgba(color, 0.18) : fill === 'solid' ? color : 'transparent',
        boxShadow: glow ? `0 0 ${size + 2}px ${rgba(color, 0.62)}` : undefined,
        transform: `${translate}${DIAMOND_ROTATION}`,
        ...style,
      }}
    />
  );
}

/** "This drags sideways." The one mark that is a drawing rather than a form —
 *  a double-headed arrow has no CSS shorthand, and `↔` is carried by no face
 *  the HUD ships or could ship: the upstream Latin faces do not have it
 *  either. */
export function DragAxisMark({ width = 11 }: { width?: number }) {
  return (
    <svg
      aria-hidden="true"
      data-drag-axis-mark
      width={width}
      height={5}
      viewBox="0 0 11 5"
      fill="none"
      style={{ flex: '0 0 auto', display: 'inline-block', verticalAlign: 'middle' }}
    >
      <path
        d="M0.5 2.5h10M2.6 0.6 0.5 2.5l2.1 1.9M8.4 0.6 10.5 2.5 8.4 4.4"
        stroke="currentColor"
        strokeWidth={0.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HudPanel({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  return (
    <div
      data-hud-occlusion="true"
      style={{ position: 'absolute', padding: '13px 15px', background: HUD_COLORS.panel, ...style }}
    >
      <span style={bracket('tl')} /><span style={bracket('br')} />
      {children}
    </div>
  );
}

function bracket(corner: 'tl' | 'br'): CSSProperties {
  const base: CSSProperties = { position: 'absolute', width: 11, height: 11, borderColor: HUD_COLORS.orange, borderStyle: 'solid', opacity: 0.8 };
  return corner === 'tl'
    ? { ...base, top: 0, left: 0, borderWidth: '1px 0 0 1px' }
    : { ...base, bottom: 0, right: 0, borderWidth: '0 1px 1px 0' };
}

export function PanelHeader({ en, cjk, idx, accent, compact = false }: {
  en: string; cjk: string; idx: string;
  /** Mesh identity color — tints the index tag. */
  accent?: string;
  /** Tighter header-to-content gap for short instrument panels. */
  compact?: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: compact ? 6 : 11 }}>
      <span style={{ fontFamily: HUD_FONTS.display, fontWeight: 600, fontSize: HUD_TYPE.panelTitle, letterSpacing: 3, color: HUD_COLORS.orange, textTransform: 'uppercase', textShadow: `0 0 9px ${rgba(HUD_COLORS.orange, 0.45)}` }}>{en}</span>
      {/* ⚠️ `nowrap`, and it is the collapsed rail that makes it necessary: at
          CKB·01's folded 268px measure the English title takes two lines, and
          a flex line that has run out of room squeezes THIS span to a column —
          which broke 共识基 across two lines mid-word. A CJK companion is a
          name, and a name does not break. The English title beside it may
          wrap; it is words. */}
      <span style={{ ...CJK_BASELINE_LIFT, flex: '0 0 auto', whiteSpace: 'nowrap', fontFamily: HUD_FONTS.cjk, fontWeight: 400, fontSize: HUD_TYPE.section, color: HUD_COLORS.orangeDeep, opacity: COMPANION_OPACITY }}>{cjk}</span>
      <span style={{ marginLeft: 'auto', flex: '0 0 auto', whiteSpace: 'nowrap', fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.tech, color: accent ?? HUD_COLORS.moduleSlate, letterSpacing: 0.9, textShadow: accent ? `0 0 7px ${rgba(accent, 0.4)}` : undefined }}>{idx}</span>
    </div>
  );
}

/**
 * The rail's rhythm. A stat row is a fixed box with its label and its figure on
 * a shared baseline, so two rows running is 17 px of baseline-to-baseline and
 * a column of them reads as ONE instrument rather than a stack of lines.
 *
 * ⚠️ That only holds while every row's tallest ascent is the same. `alignItems:
 * 'baseline'` puts the shared baseline at the tallest ascent BELOW the row's
 * top edge, so what is left underneath it — which is what the next row's
 * baseline is measured across — is `height − ascent`. Give one row a bigger
 * numeral and that row alone pays for it: TIP → EPOCH measured **12 px** on a
 * 17 px rhythm because a 14 px numeral's ascent is 15.9 and only 1.1 px of the
 * row was left under it (report A, A-4). The lift bought size and spent the one
 * thing size needs.
 */
export const STAT_ROW_HEIGHT_PX = 17;

/** Scope qualifiers sit right after their labels, never in a third column:
 *  a trailing column of tags gives every value its own right edge, and the
 *  panel stops reading as one table. A scope tag is a companion — the same
 *  role in Latin the CJK companions play beside a title — and wears the
 *  companion opacity. Written once, here, because three surfaces draw one:
 *  the stage panel's funnel and mix rows, the taxonomy bars on both scopes,
 *  and the chain census's count. */
export const SCOPE_TAG: CSSProperties = {
  fontFamily: HUD_FONTS.tech,
  fontSize: HUD_TYPE.micro,
  letterSpacing: 1.2,
  color: HUD_COLORS.dim,
  textTransform: 'uppercase',
  opacity: COMPANION_OPACITY,
};

/** The small caps line that opens a block inside a panel. */
export const SUBHEAD: CSSProperties = {
  fontFamily: HUD_FONTS.tech,
  fontSize: HUD_TYPE.micro,
  letterSpacing: 1.4,
  color: HUD_COLORS.dim,
  textTransform: 'uppercase',
  marginBottom: 4,
};

/**
 * …so a LIFTED row is as tall as the rhythm plus the ascent its numeral adds:
 *
 *     height = STAT_ROW_HEIGHT_PX + ascent(the numeral) − ascent(a plain value)
 *
 * The ascents are facts of the faces, and these are MEASURED in the page rather
 * than computed from the metrics — a probe of zero size appended to a line sits
 * on that line's baseline, and the browser rounds where the metrics do not:
 *
 *   | the row's figure               | ascent | height        | pitch below |
 *   |--------------------------------|--------|---------------|-------------|
 *   | plain — mono at `value` 11.5   | 10     | 17            | 17          |
 *   | `emphasis` 14, `lineHeight: 1` | 12     | 17 + 12 − 10 → **19** | 17 |
 *   | `hero` 22, `lineHeight: 1`     | 18     | 17 + 18 − 10 → **25** | 17 |
 *
 * A lifted figure is display-face at `lineHeight: 1` — the HUD's own hero
 * pattern, on PULSE and on CELL·03 — which is what keeps the ascent to 18 for a
 * 22 px numeral instead of the 25 its natural leading would take.
 *
 * Two rungs, one rule, and the rule is the reason the numbers are what they
 * are; a row lifted to a rung this table does not name has no answer for how
 * much air it owes the row below, which is why the prop names the rung rather
 * than taking a height.
 */
export const STAT_ROW_LIFTED_HEIGHT_PX = { emphasis: 19, hero: 25 } as const;

export type StatRowLift = keyof typeof STAT_ROW_LIFTED_HEIGHT_PX;

/** A label and the figure it names. A rail row carries no CJK companion: it is
 *  read for its NUMBER, and a word standing between the label and the figure is
 *  one more thing to read past on every glance. The unit's Chinese name lives
 *  on the dossier's `CKBYTE` zone, where naming the unit IS the subject. */
export function StatRow({ label, children, valueColor, title, lifted }: {
  label: string; children: ReactNode; valueColor?: string;
  /** Hover-only provenance for rows whose source differs from the panel's own. */
  title?: string;
  /** The rung this row's figure is lifted to. The row grows by the ascent that
   *  rung adds, so the rows under it keep the rail's rhythm; the figure itself
   *  is still the caller's to draw, because only the caller knows whether it is
   *  tabular, coloured or breathing. */
  lifted?: StatRowLift;
}) {
  return (
    <div
      title={title}
      data-hud-stat-lift={lifted}
      style={{
        display: 'flex',
        alignItems: 'baseline',
        height: lifted === undefined ? STAT_ROW_HEIGHT_PX : STAT_ROW_LIFTED_HEIGHT_PX[lifted],
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ fontFamily: HUD_FONTS.tech, fontWeight: 500, fontSize: HUD_TYPE.tech, letterSpacing: 1.6, color: HUD_COLORS.dim, textTransform: 'uppercase' }}>{label}</span>
      <span style={{ marginLeft: 'auto', fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.value, color: valueColor ?? HUD_COLORS.ink }}>{children}</span>
    </div>
  );
}

/** Shared heading for fused domain readouts. Provenance stays in transport
 * health; the heading carries only the domain, freshness, and useful scope. */
export function ReadoutHeader({ title, meta, accent, stale = false, compact = false }: {
  title: string;
  meta?: ReactNode;
  accent: string;
  stale?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 5,
        rowGap: 1,
        fontFamily: HUD_FONTS.tech,
        fontSize: HUD_TYPE.micro,
        letterSpacing: 1.2,
        color: accent,
        textTransform: 'uppercase',
        marginBottom: compact ? 3 : 5,
      }}
    >
      <span style={{ width: 5, height: 5, flex: '0 0 auto', borderRadius: '50%', background: accent, boxShadow: `0 0 6px ${accent}` }} />
      <span data-readout-title>{title}</span>
      {meta != null ? <span data-readout-meta style={{ color: HUD_COLORS.dim }}>· {meta}</span> : null}
      {stale ? <span data-readout-stale>· STALE</span> : null}
    </div>
  );
}

/** The edge a fill moves when its reading changes: its length along the track
 *  (`width`), the height of an hour bar (`height`), or — for a mark that rides
 *  a fill's end, so the two never come apart — the `left` that end stands at. */
export type BarFillEdge = 'width' | 'height' | 'left';

/** A bar travels to its measure (report A, 1).
 *
 *  Every fill in the rails was written inline with no transition, so BORN and
 *  DIED jumped once a block, a replay and a composing stage advanced in steps,
 *  and `enter` — which the ladder defines as "a bar growing to its measure" —
 *  had no bar wearing it. One spelling now, worn by every fill the rails draw
 *  (`hudDiscipline.test.ts` finds them by the ratio in their measure, not by
 *  name): the edge moves on `enter`, with `enterEase`, because a bar that
 *  re-measures is a thing arriving at a new length and the distance is what
 *  there is to read.
 *
 *  It costs nothing on the first paint. A transition runs from the style an
 *  element HAD, and a fill that has just mounted had none — so a panel that
 *  opens on a reading shows it at its measure, and only a reading that changes
 *  under the eye travels. A fill that mounts at zero and then measures (CELL·03
 *  before its first block) travels from empty, because that is what the data
 *  did.
 *
 *  ⚠️ AND UNDER REDUCED MOTION IT LANDS. `MOTION_POLICY` lets a DOM surface
 *  FADE, and a fade is ink changing in place: nothing in the field of view
 *  moves. A width is not that — the end of the bar travels across the panel,
 *  which is the movement the visitor asked to be spared, and the policy's own
 *  word for an event under reduced motion is its END STATE. So the fill is
 *  written at its measure in the frame the reading changes, which is exactly
 *  what it showed before this rule existed: nothing is withheld, only the
 *  journey. The identity plate's route-progress diamond makes the same call
 *  (its `left`, off when reduced) for the same reason. */
export function barFillStyle(edge: BarFillEdge, reducedMotion: boolean, answers = false): CSSProperties {
  // A fill that answers a pointer (a segment with a gloss, `glossLine.tsx`)
  // also brightens and dims on `flip` — ink, never its measure — and keeps
  // that fade under reduced motion, where only the travel stops.
  const travel = reducedMotion ? null : `${edge} ${HUD_MOTION.enter}ms ${HUD_MOTION.enterEase}`;
  const ink = answers ? `filter ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}` : null;
  return { transition: [travel, ink].filter(Boolean).join(', ') || 'none' };
}

/** Something already standing moves DOWN OR UP because something above it
 *  claimed or gave back room — the rails under a raised alarm, the alarm under
 *  a band, the replay plate under both (report A, 10 · C-6). It is the ladder's
 *  `seat`, "a thing already here moving", on `enterEase`; under reduced motion
 *  it has no transition at all (a travel shows its end), and `undefined` rather
 *  than `none` so it can stand in a transition LIST beside a fade. */
export function topSeatTransition(reducedMotion: boolean): string | undefined {
  return reducedMotion ? undefined : `top ${HUD_MOTION.seat}ms ${HUD_MOTION.enterEase}`;
}

/** The track is derived from the fill, so a REORG-red or rebuild-violet gauge
 *  stops sitting inside a green frame — the hardcoded surround was a second,
 *  contradictory reading of the same bar. */
export function Gauge({ ratio, color }: { ratio: number; color: string }) {
  const reduced = useReducedMotion();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div style={{ height: 5, background: HUD_COLORS.trackGround, border: `1px solid ${rgba(color, 0.2)}`, position: 'relative', margin: '2px 0 3px' }}>
      <span data-fill style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, background: color, boxShadow: `0 0 8px ${color}`, ...barFillStyle('width', reduced) }} />
    </div>
  );
}

/** The one control every card carries, and for the life of the file the one
 *  control no keyboard could reach: a `<span role="button">` with no
 *  `tabIndex` and no key handler, so a visitor who had tabbed into a card's
 *  facts had no way out of it but the mouse (report E, E-13).
 *
 *  A real `<button>` is the whole fix — it is focusable, it fires on Enter and
 *  Space, and it takes the theme's `button:focus-visible` ring with every
 *  other button in the overlay. What it also brings is a user-agent stylesheet
 *  that would give it a border, a grey ground and the OS font, so the reset
 *  below is not decoration: `appearance:none`, no border, no padding, the
 *  ground transparent. `type="button"` because a bare button inside a form
 *  submits it. */
/** Where the `×` stands: clear px from the card's top and right edges. It was
 *  `top`/`right` on the button itself, and now it is the button's own padding,
 *  because the glyph's POSITION and the button's REACH stopped being the same
 *  measurement (see {@link CLOSE_BUTTON_HIT_PX}). */
const CLOSE_GLYPH_TOP_PX = 6;
const CLOSE_GLYPH_RIGHT_PX = 11;

/**
 * How big the control is to a HAND, which is not how big the glyph is.
 *
 * `×` at `HUD_TYPE.emphasis` in the mono face measures 7.6 x 14 px — 1.5 x
 * 2.7 mm on an 11" iPad, where a fingertip covers 8-10 mm. It is the one
 * control every card carries and it was the smallest target in the entire
 * instrument (measured: 20 of 20 targets under Apple's 44 pt minimum with a
 * card open, this one by a factor of five).
 *
 * The fix cannot move the glyph — the card's corner is composed — so the
 * offsets that used to hold it there became padding inside a 44 px box
 * anchored to the corner: `border-box` width and height, the glyph pinned to
 * its top-right by flex, and the reach growing INWARD over the card's own
 * empty corner rather than outward past a clip that would swallow it.
 * The `×` lands on exactly the pixel it did before.
 */
const CLOSE_BUTTON_HIT_PX = 44;

export function CloseButton({ onClose, title }: { onClose: () => void; title?: string }) {
  const tint = (event: { currentTarget: EventTarget & HTMLElement }, lit: boolean) => {
    event.currentTarget.style.color = lit ? HUD_COLORS.danger : HUD_COLORS.dim;
  };
  return (
    <button
      type="button"
      aria-label="close"
      title={title}
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      // A finger has no hover, so the press IS the feedback — without this the
      // control answered a touch with nothing at all until the card vanished.
      onPointerDown={(e) => { e.stopPropagation(); tint(e, true); }}
      onPointerUp={(e) => tint(e, false)}
      onPointerCancel={(e) => tint(e, false)}
      onMouseOver={(e) => tint(e, true)}
      onMouseOut={(e) => tint(e, false)}
      onBlur={(e) => tint(e, false)}
      style={{
        appearance: 'none', border: 0, background: 'transparent',
        position: 'absolute', top: 0, right: 0, cursor: 'pointer', pointerEvents: 'auto',
        boxSizing: 'border-box',
        width: CLOSE_BUTTON_HIT_PX, height: CLOSE_BUTTON_HIT_PX,
        padding: `${CLOSE_GLYPH_TOP_PX}px ${CLOSE_GLYPH_RIGHT_PX}px 0 0`,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end',
        fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.emphasis, lineHeight: 1, color: HUD_COLORS.dim,
      }}
    >×</button>
  );
}

/**
 * A `title` only where the text it repeats cannot be seen (B-3).
 *
 * A native tooltip over text that is already printed in full is a grey
 * system-font bubble saying the same words again, on top of whatever is under
 * the pointer — over the Cell card it opened on the braid, the card's first
 * focus. So text that is fully visible gets none, and text cut by its own
 * ellipsis gets its whole self. Pure: the box's two widths in, the title or
 * nothing out.
 */
export function clippedTitle(scrollWidth: number, clientWidth: number, text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  return scrollWidth > clientWidth ? text : undefined;
}

/** The wiring: asked on pointer enter, when the box's widths are real, and
 *  written on the element itself — no state, no render. Spread it on the
 *  element that clips. `null` asks for no title at all (a value not yet
 *  read). */
export function titleWhenClipped(text: string | null | undefined): {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
} {
  return {
    onPointerEnter: (event) => {
      const element = event.currentTarget;
      const title = clippedTitle(element.scrollWidth, element.clientWidth, text);
      if (title) element.setAttribute('title', title);
      else element.removeAttribute('title');
    },
  };
}

// ——— A value a reader can take away (B-2) ————————————————————————————————
//
// The press copies the WHOLE value — the printed one is shortened — and the
// word the press landed on reads `COPIED` (or `BLOCKED`) for one `hold`
// (`useCopyAcknowledge`), as a phone's reading plate already did. One grammar
// on both layouts, and no new mark at rest (D-10).
//
// ⚠️ A COPY CONTROL IS NOT A `<button>`. A button's text cannot be dragged
// over, and the reader who wants PART of a value — the head of a hash to
// search for — must still be able to select it. So the control is the element
// that was already there, given a role, a tab stop, Enter and Space, the
// HUD's focus ring and the press answer every control gives
// (`HUD_COPY_CONTROL_CLASS`, `hudTheme.ts`); and a press that ENDS a drag-
// select copies nothing (`selectionHeldIn`).

/** Whether the reader is holding a selection that ends inside this element: a
 *  press that finished a drag-select is someone taking part of a value, and
 *  replacing it on the clipboard with the whole would undo what they did.
 *  Pure: a selection and an element in, yes or no out. */
export function selectionHeldIn(selection: Selection | null, element: Node): boolean {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;
  const inside = (node: Node | null) => node !== null && element.contains(node);
  return inside(selection.anchorNode) || inside(selection.focusNode);
}

/** The accessible name of a copy control: what pressing it puts on the
 *  clipboard, whole. */
export function copyControlLabel(what: string, value: string): string {
  return `Copy ${what.toLowerCase()}: ${value}`;
}

/**
 * What makes an element a copy control, and the word it is saying. `value`
 * `undefined` is an element that copies nothing (a value not yet read): the
 * same element, no role, no stop, no press — so arming it later adds
 * attributes and never replaces the subtree a walk is lighting.
 */
export function useCopyControl(value: string | undefined, what: string): {
  said: CopyAcknowledgement | null;
  armed: boolean;
  control: {
    role?: 'button';
    tabIndex?: number;
    'aria-label'?: string;
    className?: string;
    'data-hud-copy'?: string;
    onClick?: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  };
} {
  const { said, copy } = useCopyAcknowledge();
  if (value === undefined) return { said, armed: false, control: {} };
  return {
    said,
    armed: true,
    control: {
      role: 'button',
      tabIndex: 0,
      'aria-label': copyControlLabel(what, value),
      className: HUD_COPY_CONTROL_CLASS,
      'data-hud-copy': said ?? 'ready',
      onClick: (event) => {
        if (selectionHeldIn(window.getSelection(), event.currentTarget)) return;
        void copy(value);
      },
      onKeyDown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        // Space would scroll the page under a control that is not a button.
        event.preventDefault();
        if (!event.repeat) void copy(value);
      },
    },
  };
}

/**
 * A value printed in a line that is not a row — a masthead's id, a
 * transaction's head — that a press copies whole. It has no rail to light, so
 * it answers a pointer the way every other control in the HUD does: the
 * control class's brightening hover, and the press.
 */
export function CopyText({ value, what, clip = false, style, attributes, children }: {
  /** The whole value, or `undefined` while there is nothing to take. */
  value: string | undefined;
  /** What the accessible name calls it (`peer id`, `origin transaction`). */
  what: string;
  clip?: boolean;
  style?: CSSProperties;
  attributes?: Record<string, string | undefined>;
  /** The value as printed: the word the answer stands in for. */
  children: ReactNode;
}) {
  const { said, armed, control } = useCopyControl(value, what);
  return (
    <span
      {...attributes}
      {...control}
      className={armed ? `${HUD_COPY_CONTROL_CLASS} cknerv-hud-control-button` : undefined}
      style={{
        ...style,
        cursor: armed ? 'pointer' : style?.cursor,
        transition: [style?.transition, HUD_CONTROL_FILTER_TRANSITION].filter(Boolean).join(', '),
      }}
    >
      <AcknowledgedWord said={said} clip={clip}>{children}</AcknowledgedWord>
    </span>
  );
}

/**
 * The word a copy control says it on: its own word at rest, `COPIED` or
 * `BLOCKED` for a `hold` after a press, crossed on `flip` in INK — never in
 * layout. Both answers stand in the same grid cell as the word, reserved by
 * the stylesheet (`HUD_COPY_WORD_CLASS`'s `::before` and `::after` — painted
 * nothing, read by no selection and no `textContent`), so the box is the
 * widest of the three from the first frame and the answer moves nothing.
 *
 * `clip`: the word is the one item allowed to give way (the name chip's
 * outpoint on a phone) — it keeps its ellipsis inside the cell. `active`
 * false is a word that answers no copy: printed as it is, with no cell.
 * `after` stands after the word inside the cell (a row's gloss mark, U-42) and
 * crosses with it.
 */
export function AcknowledgedWord({ said, clip = false, active = true, after, children: word }: {
  said: CopyAcknowledgement | null;
  clip?: boolean;
  active?: boolean;
  /** What follows the word in its cell, standing and going with it. */
  after?: ReactNode;
  /** The word itself, as the surface prints it at rest. */
  children: ReactNode;
}) {
  // The last answer stays mounted at nothing after its hold, so the way back
  // fades as the way in did; before the first press there is none at all.
  const shown = useRef<CopyAcknowledgement | null>(null);
  if (said !== null) shown.current = said;
  if (!active) return <>{word}{after}</>;
  const fade = `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
  return (
    <span
      className={HUD_COPY_WORD_CLASS}
      data-hud-copy-word={said ?? 'rest'}
      style={{ display: 'inline-grid', justifyItems: 'start', minWidth: 0, maxWidth: '100%' }}
    >
      <span
        style={{
          gridArea: '1 / 1',
          opacity: said === null ? 1 : 0,
          transition: fade,
          ...(clip ? { minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const } : null),
        }}
      >
        {word}
        {after}
      </span>
      {shown.current !== null ? (
        <span
          aria-hidden="true"
          data-hud-copy-said={shown.current}
          style={{
            gridArea: '1 / 1',
            color: shown.current === 'COPIED' ? HUD_COLORS.cyanInk : HUD_COLORS.dim,
            opacity: said === null ? 0 : 1,
            userSelect: 'none',
            pointerEvents: 'none',
            transition: fade,
          }}
        >
          {shown.current}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A reading whose EXACT form is a tap away rather than a hover away.
 *
 * The HUD prints figures at the size a glance wants — `8.35 G·CKB` — and put
 * the twenty significant digits behind `title`. On a desktop that is a fair
 * trade; on a tablet it is a deletion. Measured on an 11" iPad: nineteen
 * `title` attributes were on screen at once and the DAO's three CKB totals
 * existed NOWHERE else, so the exact number was simply not in the
 * application for a reader holding one.
 *
 * So the compact reading becomes a button and the exact one appears under it,
 * in the mono voice a long numeral belongs in. `title` stays: a mouse already
 * had a good way to ask and there is no reason to take it away.
 *
 * ⭐ IT OPENS DOWNWARD AND DOES NOT REPLACE. Swapping the hero's `8.35 G·CKB`
 * for `8,347,536,893.24923471 CKB` in place would blow a composed column
 * apart — the hero is set at 22 px with the HUD's only negative tracking
 * precisely to keep twelve digits inside that measure.
 *
 * ⚠️ …AND IT OPENS OVER, NOT INTO. The exact line used to be a block in the
 * flow under the button, costing the panel one rung of height while open. In
 * a top-anchored sheet that is "downward"; on the desktop rail — the only
 * place a mouse meets it — DAO·05 sits in a stack pinned to the floor, so the
 * panel grew UPWARD: the header, the hero and the very figure that was
 * clicked jumped 15 px from under the pointer, and a second click in place
 * landed on the exact line, which is not the button, and closed nothing
 * (M-1, measured live: the toggle 775.8 → 761). So the exact reading is laid
 * OVER the row beneath the figure, on the stage's own ground, and takes no
 * room: the figure never moves, the panel never grows in either anchoring,
 * and the same spot closes what it opened.
 */
/** Where the exact reading stands: under the figure, over the row beneath it,
 *  on the stage's own ground — positioned, so it takes no room in the flow
 *  (`ExactOnTap`). Its own pointer contract: a press on it closes nothing
 *  and reaches nothing under it. */
export const EXACT_READING_OVERLAY: CSSProperties = {
  position: 'absolute',
  top: '100%',
  left: 0,
  right: 0,
  zIndex: 1,
  marginTop: 3,
  padding: '1px 0 2px',
  background: rgba(HUD_COLORS.stageGround, 0.96),
};

export function ExactOnTap({
  exact,
  label,
  children,
  style,
}: {
  /** The full-precision reading, and the `title` a mouse still gets. */
  exact: string;
  /** What the figure IS, for the reader who arrives by keyboard. */
  label?: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ minWidth: 0, position: 'relative' }}>
      <button
        type="button"
        data-exact-toggle
        title={exact}
        aria-expanded={open}
        aria-label={label ? `${label}, exactly ${exact}` : exact}
        onClick={(event) => { event.stopPropagation(); setOpen((it) => !it); }}
        onPointerDown={(event) => event.stopPropagation()}
        style={{
          // A button's user-agent chrome is a border, a grey ground and the
          // OS font; the figure has to look exactly as it did.
          appearance: 'none',
          display: 'block',
          width: '100%',
          margin: 0,
          padding: 0,
          border: 0,
          background: 'transparent',
          font: 'inherit',
          color: 'inherit',
          textAlign: 'left',
          cursor: 'pointer',
          pointerEvents: 'auto',
          ...style,
        }}
      >
        {children}
      </button>
      {open ? (
        <div
          data-exact-reading
          style={{
            ...EXACT_READING_OVERLAY,
            color: HUD_COLORS.dim,
            fontFamily: HUD_FONTS.mono,
            fontSize: HUD_TYPE.tech,
            letterSpacing: 0.35,
            lineHeight: 1.4,
            overflowWrap: 'anywhere',
          }}
        >
          {exact}
        </div>
      ) : null}
    </div>
  );
}

// ——— Spatial instrument grammar ————————————————————————————————————————
// The scene-anchored inspection satellites speak a directional-plate dialect
// of the floating form above: the house cut corner, plus a leading accent edge
// and a ~100° near-opaque gradient. Single-sourced so every plate agrees — and
// so the trailing edge can never thin out enough to let a full-brightness HUD
// panel print through the plate (the tail alpha floor is the load-bearing part:
// the rails no longer dim for an open card, so a plate may sit directly over
// lit text). A floating object that is NOT anchored in the scene wears the cut
// without the gradient — see `BackfillBar.tsx`.

/** Dark tail tinted faintly toward the accent — directional, never sheer.
 *
 *  ⚠️ The base is `stageGround`, READ, and that is the whole of the fix here:
 *  it was the arithmetic literal (4, 8, 14), a thirteenth spelling of the
 *  near-black this palette says is spelled once (report F, F-15) and 6.7 from
 *  the token. A value assembled by arithmetic is still a value, and it is the
 *  one shape the ink jurisdiction's sweep could not see — which is exactly why
 *  it survived the round that deleted the other twelve. */
export function spatialPlateTail(accent: string): string {
  const channels = (hex: string) => [0, 2, 4]
    .map((offset) => parseInt(hex.replace('#', '').slice(offset, offset + 2), 16));
  const [r, g, b] = channels(accent);
  const [gr, gg, gb] = channels(HUD_COLORS.stageGround);
  return `rgba(${Math.round(gr + r * 0.055)},${Math.round(gg + g * 0.055)},${Math.round(gb + b * 0.055)},0.95)`;
}

export function spatialPlateBackground(accent: string): string {
  return `linear-gradient(100deg,${rgba(HUD_COLORS.stageGround, 0.985)},${rgba(HUD_COLORS.stageGround, 0.965)} 72%,${spatialPlateTail(accent)})`;
}

/**
 * A PLATE'S OWN EDGE, and it is three numbers because the edge is lit.
 *
 * The plate is a surface catching light from the left: a bright rail, a top
 * that reads as the lit face turning away, an underside barely there. The
 * three were literals inside `spatialPlate` and the alpha ladder exempted them
 * on the grounds that a single-sourced edge cannot drift — true of this
 * function, and untrue of the overlay, because `ConsensusIdentityPlate` and
 * `CellCausalLensReadout` build plates of the same shape BY HAND and invented
 * seven more alphas between 0.102 and 0.478 doing it (report F, F-1).
 *
 * So the numbers are named and the hand-drawn plates read them. Nothing about
 * `spatialPlate` changes; what changes is that a second plate dialect can no
 * longer disagree with the first about which way the light comes from — two of
 * those seven had the top edge brighter than the left rail, which is the
 * lighting reversed.
 */
export const PLATE_EDGE_ALPHA = { rail: 0.46, top: 0.15, bottom: 0.09 } as const;

export function spatialPlate(accent: string): CSSProperties {
  return {
    borderLeft: `1px solid ${rgba(accent, PLATE_EDGE_ALPHA.rail)}`,
    borderTop: `1px solid ${rgba(accent, PLATE_EDGE_ALPHA.top)}`,
    borderBottom: `1px solid ${rgba(accent, PLATE_EDGE_ALPHA.bottom)}`,
    background: spatialPlateBackground(accent),
    clipPath: PLATE_CUT_CLIP,
  };
}

/** Base box for one plate of a scene-anchored card. The cell card's plates
 *  are siblings in a grid and stack in source order; the peer dialects lift
 *  theirs onto a paint layer of their own. */
export const satelliteBase: CSSProperties = {
  position: 'relative',
  minWidth: 0,
  boxSizing: 'border-box',
  pointerEvents: 'auto',
};

/** The same plate, one layer up — kept property-for-property as the peer
 *  dialects wrote it so a shared base cannot re-order their inline style. */
export const stackedSatelliteBase: CSSProperties = {
  position: 'relative',
  zIndex: 1,
  minWidth: 0,
  boxSizing: 'border-box',
  pointerEvents: 'auto',
};

/** The same word with the color behind it instead of around it: at warning and
 *  above, a severity inverts into a solid block and reads the panel ground back
 *  out through its letters. Severity is the only thing allowed to fill (see the
 *  layer rule in `hudTheme.ts`) — chrome and identity wear the outline chip
 *  below. Type is left to the caller so the block can sit inside a strip's
 *  `tech` register or a banner's `panelTitle` one without changing its voice. */
export function severityChip(color: string): CSSProperties {
  return {
    padding: '1px 6px',
    background: color,
    color: HUD_COLORS.ground,
    letterSpacing: 1.4,
  };
}

/** The bordered state word a card sets beside an identity — MINER, INBOUND,
 *  NOT LINKED, ACTIVE, DEPRECATED. One chip grammar, tinted by the caller. */
export function plateStateChip(color: string): CSSProperties {
  return {
    padding: '1px 5px',
    border: `1px solid ${rgba(color, 0.55)}`,
    color,
    fontFamily: HUD_FONTS.tech,
    fontSize: HUD_TYPE.micro,
    fontWeight: 700,
    letterSpacing: 1.4,
  };
}

/** The same chip at a phone's floor (`HUD_TYPE.section`): a phone's entity
 *  card wears its evidence class (LINKED · SELF · NAMED · CHAIN ATTESTED) at
 *  the size its reading plates set every label in. */
export function phoneStateChip(color: string): CSSProperties {
  return {
    ...plateStateChip(color),
    flex: '0 0 auto',
    padding: '3px 6px',
    fontSize: HUD_TYPE.section,
    lineHeight: 1,
    whiteSpace: 'nowrap',
  };
}

// ——— Rail-hung readout rows ——————————————————————————————————————————
// Every floating card states a fact the same way: a hairline rail in the
// plate's accent, a micro label at the left, the value pushed all the way to
// the right edge of the measure, and an optional micro caption underneath.
// The self probe, the crawler dossier, the sighted-node card and the Cell
// register all speak this one row — it is the house's readout sentence.

/** Rail alpha the probe dialects draw; the dossier goes one step fainter. */
export const PLATE_ROW_RAIL_ALPHA = 0.34;

/**
 * …and the one rail in the overlay that is deliberately louder than the plate
 * around it.
 *
 * The dossier's composition blocks hang on a 2px rail in the tier's own
 * colour, and the block's own comment says why: "this is a card among rows,
 * and the edge is what says so before the type does". A block that announced
 * itself at the row rung would be a row with a thick line, which is a
 * different sentence.
 *
 * It is a rung and not a literal because it was 0.55 in one file and nothing
 * anywhere said whether that was the row rail rounded up, the plate edge
 * rounded down, or a number. It is none of those: it is the one weight a rail
 * takes when the thing hanging on it is a BLOCK rather than a row.
 */
export const PLATE_ROW_RAIL_LIT_ALPHA = 0.55;

/**
 * …and what a rail on a PRESSABLE row does when the pointer reaches it.
 *
 * A register fact is a button — it tints the tether, re-weights the braid,
 * opens the knowledge ring and reads an identity proof — and it looked like a
 * readout: a rail at the rung above, a dim label, a value, and a cursor. The
 * selected state had a wash and a shadow; hover had nothing (report E, E-12).
 *
 * So the rail is the affordance, and this is its second rung: under the
 * pointer or a keyboard focus it takes the fact's OWN accent at full strength,
 * the label ink comes up, and the selected wash appears at half its weight — a
 * preview of what pressing does, in the language pressing speaks.
 *
 * ⚠️ Three numbers, one idea, so they are stated together: a card that lit its
 * rail without the wash would say something different from the card next to
 * it. `HOT` is 1 rather than a fourth alpha because a rail at its own accent
 * IS the full-strength statement the selected state makes.
 */
export const PLATE_ROW_RAIL_HOT_ALPHA = 1;
/** The selected row's wash, and half of it for a row merely pointed at. */
export const PLATE_ROW_SELECTED_WASH_ALPHA = 0.17;
export const PLATE_ROW_HOT_WASH_ALPHA = PLATE_ROW_SELECTED_WASH_ALPHA / 2;

/**
 * A wash that can fade — how a row in this overlay lights under a hand.
 *
 * The rows used to flip `background` between `'transparent'` and a
 * `linear-gradient(…)` and declare a `background` transition over `flip`. A
 * gradient is an IMAGE, and an image does not interpolate: `none ↔ gradient`
 * and one gradient to another are both discrete, so the ease the row asked
 * for never ran. Wash, rail and label all changed in the frame the pointer
 * crossed the row, and a sweep down five stacked facts 21 px apart strobed
 * (report C, 2).
 *
 * So the gradient STANDS, painted at full strength in a child that fills the
 * row, and what moves is that child's `opacity`, which does interpolate. The
 * host is `position: relative` (the child's frame) and `isolation: isolate`
 * (so the child's `z-index: -1` lands under the host's own ink and not under
 * the plate the host stands on). The child is out of flow and pointer-inert:
 * the row's height and its hit box are exactly what they were.
 */
export const FADING_WASH_HOST: CSSProperties = { position: 'relative', isolation: 'isolate' };

/** The standing wash itself, the host's LAST child: it paints under the host's
 *  ink by its `z-index`, not by its place, and every reader that counts a
 *  row's children from the front finds what it always found. `still` drops
 *  its ease, for a host whose own reduced-motion rule turns its transitions
 *  off. */
export function FadingWash({ paint, opacity, still = false }: {
  /** The wash at full strength — every alpha it is shown at is `opacity`. */
  paint: string;
  opacity: number;
  still?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-hud-wash="true"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: -1,
        pointerEvents: 'none',
        background: paint,
        opacity,
        transition: still ? undefined : `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      }}
    />
  );
}

/** A pressable row's wash: its accent at the rail, gone by 88 % of the measure.
 *  Shown at the rungs above — none at rest, half for a row pointed at, all of
 *  it for the pressed one — so `linear-gradient(accent·α …)` and this at `α`
 *  are the same pixels. */
export function plateRowWashPaint(accent: string): string {
  return `linear-gradient(90deg,${accent},transparent 88%)`;
}

export function plateRowWashOpacity(selected: boolean, hot: boolean): number {
  if (selected) return PLATE_ROW_SELECTED_WASH_ALPHA;
  return hot ? PLATE_ROW_HOT_WASH_ALPHA : 0;
}

export interface PlateReadoutRowProps {
  /** Plate accent — the rail's colour. */
  accent: string;
  railAlpha?: number;
  label: string;
  /** Right-aligned value. A node lets a row carry a chip beside its text. */
  value: ReactNode;
  valueColor?: string;
  /** House default is the probe tier; evidence rows step down to `label`. */
  valueSize?: number;
  /** Hover text, given: the whole of a value printed shortened, or what it
   *  is. Withheld, a plain-text value (or `text`) is named only when the
   *  measure actually clips it (`titleWhenClipped`) — a title that repeats
   *  printed text is a grey bubble over the card saying it again (U-38). */
  title?: string;
  /** The value's text, for a value drawn as a node: what a clipped value's
   *  title reads. */
  text?: string;
  /** State chip between the label and the value, filling the middle instead
   *  of floating off at the far edge. */
  badge?: ReactNode;
  /** `data-*` attributes this dialect stamps on the row and on its value. */
  rowAttributes?: Record<string, string>;
  valueAttributes?: Record<string, string>;
  style?: CSSProperties;
  /** Caption(s) under the value. */
  children?: ReactNode;
  /** A row that DOES something when pressed — the peer card's line facts tint
   *  the tether from here. Given, the row is a `<button>` and its rail takes
   *  the hot rung under a pointer or a keyboard focus; withheld, it is the
   *  readout it has always been. The affordance is the rail, so a readout and
   *  a control are the same sentence and only one of them lights. */
  onActivate?: () => void;
  /** Pressed state, for a row that is a control. Ignored otherwise. */
  selected?: boolean;
  /**
   * A row whose value can be TAKEN (B-2): a press, Enter or Space puts this
   * whole string on the clipboard and the label reads `COPIED` / `BLOCKED`
   * for a `hold`. `null` is a copy row whose value cannot be read yet (a walk
   * has not reached it): drawn the same, pressable never, copying nothing.
   * A row that is already a control (`onActivate`) does what it does.
   */
  copy?: string | null;
  /** What the copy control's accessible name calls the value; the label by
   *  default. */
  copyName?: string;
  /** A mark after the label's word, inside the label's cell (U-42) — a row
   *  that carries a gloss wears its `◇`. */
  mark?: ReactNode;
  /** What a row that answers a pointer with a gloss spreads (`useGlossRows`,
   *  `glossLine.tsx`): joined with the row's own handlers, never in place of
   *  them. */
  answer?: object;
}

/** The gap a readout row keeps between its label, its mark, its badge and its
 *  value — one number, so a mark that rides inside the label's cell stands
 *  exactly as far off its word as the next item stands off it. */
export const PLATE_ROW_GAP_PX = 8;

/** Several sets of props on one element, a handler in two sets called in
 *  turn — so a row that both copies and glosses answers both ways. */
export function joinProps(...sets: Array<object | null | undefined>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const set of sets) {
    if (!set) continue;
    for (const [key, value] of Object.entries(set)) {
      const prior = out[key];
      out[key] = typeof value === 'function' && typeof prior === 'function'
        ? (...args: unknown[]) => { (prior as (...a: unknown[]) => void)(...args); (value as (...a: unknown[]) => void)(...args); }
        : value;
    }
  }
  return out;
}

export function PlateReadoutRow({
  accent,
  railAlpha = PLATE_ROW_RAIL_ALPHA,
  label,
  value,
  valueColor,
  valueSize = HUD_TYPE.value,
  title,
  text,
  badge,
  rowAttributes,
  valueAttributes,
  style,
  children,
  onActivate,
  selected = false,
  copy,
  copyName,
  mark,
  answer,
}: PlateReadoutRowProps) {
  // A LEAF's state, for `CellDetailPanel`'s reason: one row re-renders on a
  // pointer move, never the plate around it. Rows that are not controls never
  // set it, so they never re-render either.
  const [hot, setHot] = useState(false);
  const copyRow = copy !== undefined && onActivate === undefined;
  // A copy row is hot the way the facts are (`useRowHot`): under a mouse, or
  // under a keyboard's visible focus — never held after a finger's tap.
  const [copyHot, copyHand] = useRowHot();
  const { said, armed, control } = useCopyControl(
    copyRow && copy !== null ? copy : undefined,
    copyName ?? label,
  );
  const lit = (onActivate !== undefined && (selected || hot)) || (armed && copyHot);
  const answers = onActivate !== undefined || copyRow;
  const plainText = typeof value === 'string' ? value : text;
  // A MARK RIDES INSIDE THE LABEL'S CELL (U-42), one row gap after its word.
  // A copy row's label cell is as wide as `BLOCKED` so the answer moves
  // nothing — and a mark set after the CELL stood that much further off a
  // short word (KEY's `◇` 25 px further than its neighbours'). Inside the cell,
  // after the word, it stands one gap off every word; the cell reserves the
  // wider of the word-and-mark and the answers, so the answer still moves
  // nothing. It crosses WITH the word under `COPIED`: the answer is written
  // from the cell's start, over the place the mark stands, and a mark left
  // standing would sit in the answer's letters or have to move.
  const markAfter = mark === undefined ? undefined : (
    <span data-hud-fact-mark="true" style={{ marginLeft: PLATE_ROW_GAP_PX, letterSpacing: 0 }}>{mark}</span>
  );
  const body = (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: PLATE_ROW_GAP_PX, minWidth: 0 }}>
        <span
          data-hud-fact-label={answers ? 'true' : undefined}
          style={{
            flex: '0 0 auto',
            fontFamily: HUD_FONTS.tech,
            fontSize: HUD_TYPE.micro,
            letterSpacing: 1.4,
            color: lit ? HUD_COLORS.ink : HUD_COLORS.dim,
            transition: answers ? `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}` : undefined,
          }}
        >
          <AcknowledgedWord said={said} active={copyRow} after={markAfter}>{label}</AcknowledgedWord>
        </span>
        {badge}
        <span
          {...valueAttributes}
          title={title}
          {...(title === undefined ? titleWhenClipped(plainText) : null)}
          style={{
            marginLeft: 'auto',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: valueSize,
            color: valueColor ?? HUD_COLORS.ink,
          }}
        >
          {value}
        </span>
      </div>
      {children}
    </>
  );
  const frame: CSSProperties = {
    minWidth: 0,
    padding: '3px 0 4px 9px',
    borderLeft: `1px solid ${rgba(accent, lit ? PLATE_ROW_RAIL_HOT_ALPHA : railAlpha)}`,
    ...style,
  };
  if (copyRow) {
    // The same element armed or not, so a value the walk lights becomes
    // pressable by gaining attributes — never by a new subtree, which would
    // mount its ink at full and cut the reveal. The rail and the wash are the
    // facts' (T2); the press is every control's (T1), so the row's own
    // transitions keep the filter's ease beside them.
    const ownTransition = style?.transition;
    return (
      <div
        {...joinProps(rowAttributes, control, armed ? copyHand : null, answer)}
        data-hud-copy-row={armed ? 'armed' : 'held'}
        style={{
          ...FADING_WASH_HOST,
          ...frame,
          cursor: armed ? 'pointer' : undefined,
          transition: [
            ownTransition,
            `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
            HUD_CONTROL_FILTER_TRANSITION,
          ].filter(Boolean).join(', '),
        }}
      >
        {body}
        <FadingWash paint={plateRowWashPaint(accent)} opacity={plateRowWashOpacity(false, armed && copyHot)} />
      </div>
    );
  }
  if (onActivate === undefined) {
    return <div {...joinProps(rowAttributes, answer)} style={frame}>{body}</div>;
  }
  return (
    <button
      type="button"
      {...rowAttributes}
      data-hud-fact-rail={hot ? 'hot' : 'true'}
      aria-pressed={selected}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      onClick={onActivate}
      style={{
        ...FADING_WASH_HOST,
        ...frame,
        display: 'block',
        width: '100%',
        margin: 0,
        borderTop: 0,
        borderRight: 0,
        borderBottom: 0,
        background: 'transparent',
        boxShadow: selected ? `-3px 0 10px ${rgba(accent, 0.22)}` : undefined,
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        transition: `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      }}
    >
      {body}
      <FadingWash paint={plateRowWashPaint(accent)} opacity={plateRowWashOpacity(selected, hot)} />
    </button>
  );
}

/** A sentence under a value, in the micro tier — never a second number. The
 *  optional style is for PLACEMENT only (a caption that has to span its
 *  parent's columns or claim a flex line); the type stays the house's. */
export function PlateReadoutCaption({ tone, style, children }: {
  tone?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        marginTop: 2,
        fontFamily: HUD_FONTS.tech,
        fontSize: HUD_TYPE.micro,
        letterSpacing: 0.9,
        lineHeight: 1.35,
        color: tone ?? HUD_COLORS.dim,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ——— Staged reveal —————————————————————————————————————————
// A card that reveals itself does it in INK, never in layout: everything the
// walk will light is mounted at final geometry on the first frame and only
// changes opacity from there. That is what keeps the window the same size and
// in the same place while it fills — a row that mounts late is a row that
// pushed everything under it down while somebody was reading it.

/** The ghost every unreached stage wears — present, placed, and plainly not
 *  read yet. One number so no two stages can disagree about what dark means.
 *  It is DECLARED in the theme (`hudTheme.ts`), beside the other opacities,
 *  because the theme's light keyframe comes up from it and the theme cannot
 *  import this module; it is read from here, as it always was. */
export { REVEAL_GHOST_OPACITY };

/** The style of one staged reveal step. Ghosted stages are pointer-inert:
 *  nothing under the probe can be clicked before the probe reaches it. */
export function revealStageStyle(revealed: boolean): CSSProperties {
  return {
    opacity: revealed ? 1 : REVEAL_GHOST_OPACITY,
    transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`,
    pointerEvents: revealed ? 'auto' : 'none',
  };
}

/** The attributes that take a ghosted stage out of the tab order and out of
 *  the accessibility tree. `inert` does both wherever it is supported (and is
 *  spread rather than typed, since React 18's DOM types predate it);
 *  `aria-hidden` states the same thing for everything that does not. */
export function revealStageAttributes(
  revealed: boolean,
): Record<string, string> {
  return revealed ? {} : { inert: '', 'aria-hidden': 'true' };
}

/** The `LINK·05` / `SELF·04` stamp a floating card's plates count off in.
 *  Single-sourced so the two dialects and the shared dossier plate can never
 *  print their module numbers in different type. */
export function moduleTag(tag: string) {
  return (
    <span style={{ fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.micro, letterSpacing: 0.9, color: HUD_COLORS.moduleSlate }}>
      {tag}
    </span>
  );
}

/** Header row shared by the spatial plates: EN title, CJK companion, and a
 *  right-aligned live status the caller renders (keeps its data attributes). */
export function SpatialPlateHeader({ en, cjk, accent, titleColor = HUD_COLORS.cyanInk, status, marginBottom = 7 }: {
  en: string;
  cjk?: string;
  /** Plate accent — tints the CJK companion. */
  accent: string;
  titleColor?: string;
  status?: ReactNode;
  marginBottom?: number;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '3px 7px', marginBottom }}>
      <span style={{ flex: '0 0 auto', whiteSpace: 'nowrap', color: titleColor, fontFamily: HUD_FONTS.tech, fontSize: HUD_TYPE.section, fontWeight: 700, letterSpacing: 1.4 }}>
        {en}
      </span>
      {cjk ? (
        <span style={{ ...CJK_BASELINE_LIFT, flex: '0 0 auto', whiteSpace: 'nowrap', color: accent, fontFamily: HUD_FONTS.cjk, fontWeight: 400, fontSize: HUD_TYPE.label, opacity: COMPANION_OPACITY }}>
          {cjk}
        </span>
      ) : null}
      {status != null ? (
        <span style={{ marginLeft: 'auto', minWidth: 0, textAlign: 'right' }}>{status}</span>
      ) : null}
    </div>
  );
}

// ——— Paged plates: the fact, and the module code —————————————————————————
//
// A phone plate's reading turns in pages (`PlatePages.tsx`: the tag row, the
// page, the fact grid). Two of its pieces live HERE, because each is a thing
// this file already owns the grammar of: the FACT, which is the register's
// pressable fact on its side (a rail in the fact's accent that lights under a
// finger — the same treatment `PlateReadoutRow` gives a pressable row), and the
// MODULE CODE, which is the module registry's grey at the tag row's end.

/** A fact's label line and value line, each one line of type tall, and the
 *  air between them: 13 + 4 + 13 = 30 px, which a 38 px row holds with 4 px
 *  above and below. */
export const PLATE_FACT_LINE_PX = 13;
export const PLATE_FACT_LINE_GAP_PX = 4;

/** The open page's module code — `SCAN·01`, `LINK·02` — at the right end of a
 *  paged plate's tag row, in the registry's grey at the tag row's own rung. */
export function PlateModuleCode({ code }: { code: string }) {
  return (
    <span
      data-plate-page-code="true"
      style={{
        flex: '0 0 auto',
        alignSelf: 'center',
        padding: '0 10px 0 4px',
        fontFamily: HUD_FONTS.mono,
        fontSize: HUD_TYPE.section,
        letterSpacing: 0.9,
        color: HUD_COLORS.moduleSlate,
        whiteSpace: 'nowrap',
      }}
    >
      {code}
    </span>
  );
}

export interface PlateFactProps {
  /** The fact's own accent — the rail's colour. */
  accent: string;
  label: string;
  value: ReactNode;
  valueColor?: string;
  /** A reading on the LABEL line, in value type: a kind beside its label once
   *  a headline has taken the value line. */
  aside?: ReactNode;
  asideColor?: string;
  /** The label line's right end, in label type: a hash type, a state word, a
   *  share — or what a press just did (`COPIED`). */
  note?: ReactNode;
  noteColor?: string;
  /** A mark beside the label (an identity proof's ◇/◆), set by the caller. */
  mark?: ReactNode;
  /** One column, or the whole row. */
  span?: 1 | 2;
  title?: string;
  /** The value line is held for a record on its way: ghosted, never empty. */
  pending?: boolean;
  /** Ink, for a plate that reveals itself: a fact not reached yet stands at
   *  its final size, ghosted. */
  revealed?: boolean;
  /** Given, the fact is a button and its rail is the affordance. */
  onActivate?: () => void;
  selected?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  attributes?: Record<string, string | number | undefined>;
  /** Drawn after the value, on its line — a meter. */
  children?: ReactNode;
}

/** Focus a reader can see — a keyboard's, not a tap's (`:focus-visible`). An
 *  engine that cannot answer the question is taken at its word: lit. */
export function focusIsVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Whether a pressable row is being pointed at, and the four handlers that say
 * so. Hover belongs to a pointer that hovers: a finger's tap enters, focuses
 * and never leaves, and a wash held after it reads as a selection that is not
 * one. A keyboard's visible focus lights the row, as the pointer does. One
 * rule for every row that wears {@link FadingWash} under a hand — `PlateFact`,
 * the reading's segment rows, MEMORY TRACE.
 */
export function useRowHot(): [boolean, {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
}] {
  const [hot, setHot] = useState(false);
  const handlers = useMemo(() => ({
    onPointerEnter: (event: PointerEvent<HTMLElement>) => { if (event.pointerType === 'mouse') setHot(true); },
    onPointerLeave: () => setHot(false),
    onFocus: (event: FocusEvent<HTMLElement>) => { if (focusIsVisible(event.currentTarget)) setHot(true); },
    onBlur: () => setHot(false),
  }), []);
  return [hot, handlers];
}

/**
 * Label over value — a phone page's fact.
 *
 * The register's fact on its side: a rail in the fact's accent (the house row
 * rung, its hot rung under a finger or a selection), a `section` label, a
 * `title` value. Pressable or not, it is the same sentence, and only a
 * pressable one lights.
 */
export function PlateFact({
  accent,
  label,
  value,
  valueColor,
  aside,
  asideColor,
  note,
  noteColor,
  mark,
  span = 1,
  title,
  pending = false,
  revealed = true,
  onActivate,
  selected = false,
  disabled = false,
  ariaLabel,
  attributes,
  children,
}: PlateFactProps) {
  const [hot, hand] = useRowHot();
  const pressable = onActivate !== undefined;
  const lit = pressable && !disabled && (selected || hot);
  const body = (
    <>
      <span
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 8,
          minWidth: 0,
          height: PLATE_FACT_LINE_PX,
          lineHeight: `${PLATE_FACT_LINE_PX}px`,
        }}
      >
        <span
          data-hud-fact-label={pressable ? 'true' : undefined}
          style={{
            flex: '0 0 auto',
            fontFamily: HUD_FONTS.tech,
            fontWeight: 500,
            fontSize: HUD_TYPE.section,
            letterSpacing: 1.4,
            color: lit ? HUD_COLORS.ink : HUD_COLORS.dim,
            whiteSpace: 'nowrap',
            transition: pressable ? `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}` : undefined,
          }}
        >
          {label}
        </span>
        {mark}
        {aside != null ? (
          <span
            data-plate-fact-aside="true"
            style={{
              flex: '0 1 auto',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontFamily: HUD_FONTS.mono,
              fontSize: HUD_TYPE.title,
              color: asideColor ?? HUD_COLORS.ink,
            }}
          >
            {aside}
          </span>
        ) : null}
        {note != null ? (
          <span
            data-plate-fact-note="true"
            style={{
              marginLeft: 'auto',
              flex: '0 0 auto',
              fontFamily: HUD_FONTS.mono,
              fontSize: HUD_TYPE.section,
              letterSpacing: 0.6,
              color: noteColor ?? HUD_COLORS.dim,
              whiteSpace: 'nowrap',
            }}
          >
            {note}
          </span>
        ) : null}
      </span>
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minWidth: 0,
          height: PLATE_FACT_LINE_PX,
        }}
      >
        <span
          data-plate-fact-value="true"
          title={title ?? (typeof value === 'string' ? value : undefined)}
          style={{
            flex: '0 1 auto',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontFamily: HUD_FONTS.mono,
            fontSize: HUD_TYPE.title,
            lineHeight: 1,
            color: valueColor ?? HUD_COLORS.ink,
            opacity: pending ? REVEAL_GHOST_OPACITY : 1,
          }}
        >
          {value}
        </span>
        {children}
      </span>
    </>
  );
  const frame: CSSProperties = {
    gridColumn: span === 2 ? '1 / -1' : undefined,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: PLATE_FACT_LINE_GAP_PX,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    margin: 0,
    padding: '0 10px 0 11px',
    borderLeft: `1px solid ${rgba(accent, lit ? PLATE_ROW_RAIL_HOT_ALPHA : PLATE_ROW_RAIL_ALPHA)}`,
    borderBottom: `1px solid ${rgba(HUD_COLORS.dim, 0.16)}`,
    opacity: revealed ? 1 : REVEAL_GHOST_OPACITY,
    transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`,
  };
  if (!pressable) {
    return <span {...attributes} data-plate-fact="true" style={frame}>{body}</span>;
  }
  return (
    <button
      type="button"
      {...attributes}
      data-plate-fact="true"
      data-hud-fact-rail={hot ? 'hot' : 'true'}
      aria-pressed={selected}
      aria-label={ariaLabel}
      disabled={disabled}
      // Hover belongs to a pointer that hovers: a finger's tap enters, focuses
      // and never leaves, and its wash used to stay on the tapped fact until
      // something else was pressed. A keyboard's focus still lights it.
      onPointerEnter={hand.onPointerEnter}
      onPointerLeave={hand.onPointerLeave}
      onFocus={hand.onFocus}
      onBlur={hand.onBlur}
      onClick={onActivate}
      style={{
        ...FADING_WASH_HOST,
        ...frame,
        width: '100%',
        borderTop: 0,
        borderRight: 0,
        background: 'transparent',
        boxShadow: selected ? `-3px 0 10px ${rgba(accent, 0.22)}` : undefined,
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: disabled ? 'default' : 'pointer',
        transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}, border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      }}
    >
      {body}
      <FadingWash paint={plateRowWashPaint(accent)} opacity={lit ? plateRowWashOpacity(selected, hot) : 0} />
    </button>
  );
}
