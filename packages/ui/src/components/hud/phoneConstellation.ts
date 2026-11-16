import {
  CONSTELLATION_FIELD_MIN_STAGE_PX,
  CONSTELLATION_MIN_GAP_PX,
  CONSTELLATION_RETICLE_PX,
  CONSTELLATION_ROUTE_CLEARANCE_PX,
  CONSTELLATION_STACK_MIN_PX,
  constellationKeepoutPx,
} from '../../derives/cellConstellation.derive';
import { CONSTELLATION_WIDTH } from './cellConstellationFrame';
import type { PhoneDock } from './hudLayoutClass';
import { MODULE_TABS_HEIGHT_PX } from './ModuleTabs';
import { STATUS_STRIP_HEIGHTS } from './StatusStrip';
import type { InspectionCardSize, InspectionStage } from '../sceneInspection';

/**
 * A SELECTED CELL ON A PHONE (the plan's T12, the user's R4, D-8, D-9, O-15).
 *
 * The desktop's instruments, re-seated for a narrow stage: two of them — the
 * braid (CELL SCAN, at a compact measure) and one reading plate in the
 * register's slot — standing around the Cell on leaders, seated by the same
 * solver that seats them on a desktop (`cellConstellation.derive.ts`). Nothing
 * here decides WHERE a plate stands; that is still the solver's, and nothing
 * here relaxes what it requires. What is decided here is what the solver is
 * handed — two measures it can seat on a phone's stage — and where the Cell
 * has to be for it to seat them, which is the one thing a phone's stage
 * cannot promise: a 393 × 659 stage has 539 px between its bar and its tabs,
 * and a braid, the reticle's clearance, the name chip and a reading plate
 * stacked through it leave a handful of pixels of choice. So the stage slides
 * (a view offset, never a pose: D-7, D-8) until the Cell stands where both
 * instruments can.
 *
 * Every number below is the solver's own arithmetic stated in the other
 * direction — "where must the anchor be for this candidate to pass
 * `hardValid`" — and `phoneConstellation.test.ts` holds it to the solver: the
 * seats this module names are solved by the real thing.
 */

/** The narrowest a seat band is allowed to be: twice
 *  {@link PHONE_SEAT_MARGIN_PX}, so a Cell can be stood strictly inside it. */
export const PHONE_SEAT_SLACK_PX = 8;

/**
 * How far inside its band the Cell is stood, on each side.
 *
 * The slide is eased, and the walk is held off until it arrives
 * ({@link PHONE_SLIDE_ARRIVED_PX}); a Cell asked to stand exactly ON a band's
 * edge would be solved for two pixels outside it on the frame the walk is let
 * go, and a stage that had "no room" is not asked again until the Cell has
 * moved 24 px (`CONSTELLATION_UNAVAILABLE_RESOLVE_PX`) — which a Cell the
 * slide is holding still never does. Four pixels inside is two past that.
 */
export const PHONE_SEAT_MARGIN_PX = 4;

/** Within this of its target, the slide has arrived and the walk may solve.
 *  The camera's own rest drift (`CONSTELLATION_CAMERA_REST_PX`), for the same
 *  reason: under two pixels a frame the drift path carries the leaders. */
export const PHONE_SLIDE_ARRIVED_PX = 2;

/**
 * The mock's reading plate (`Chosen.dc.html`, the cell-selected state): 377
 * wide — the whole stage of a 393 px phone — and 171 tall, a row of page tags
 * and three rows of facts. Caps, not targets: a stage with less room gives the
 * plate less (and says so), a wider one does not stretch the landscape plate
 * past what the mock drew.
 */
export const PHONE_READING_PLATE_PX = { width: 377, height: 171 } as const;

/** The braid's measure has a ceiling (the desktop's square) and is half the
 *  phone's short side under it (the plan's `min(280, round(0.5 × width))`,
 *  stated on the short side so a phone on its side reads its height). */
export const PHONE_SPECIMEN_MAX_PX = 280;

/** The least a phone's braid gives way to in portrait (O-17): the square at
 *  which a 393 × 659 stage holds the mock's 171 px reading plate. */
export const PHONE_SPECIMEN_MIN_PX = 158;

/**
 * Two measures that are the DOM's, assumed where the measures must be decided
 * before the DOM has them: the braid plate's head with its two borders (a
 * 31 px head, measured live on 2026-11-16 at every phone geometry) and the
 * name chip's height (25 px, the same day). They decide one thing — how far
 * the braid may grow on a phone on its side before its seat band closes —
 * and the band itself is always computed from the live measures, so a drift
 * in either narrows the band and moves nothing else.
 */
export const PHONE_SPECIMEN_HEAD_PX = 33;
export const PHONE_CHIP_HEIGHT_PX = 25;

/** The name chip stands this far under the reticle's edge
 *  (`constellationChip`'s `CONSTELLATION_RETICLE_PX / 2 + 12`); restated, and
 *  held to the derive by the test that solves every seat named here. */
const CHIP_RETICLE_GAP_PX = 12;

/** What the presentation hands the two plates (`CellDetailPanel`'s `phone`). */
export interface PhoneConstellationMeasures {
  /** The braid's square, and so the plate's width. */
  specimenWidth: number;
  /** The reading plate's width. Its height is the stage's to decide
   *  (`phoneReadingPlateHeight`), in the frame loop. */
  readingWidth: number;
  /** The widest the name chip may stand: the stage's width (O-21). Its
   *  outpoint gives way first, so the Cell's id, state and close stay whole. */
  chipMaxWidth: number;
}

/** A measured plate, as the seat band needs it. */
export interface PhonePlate { width: number; height: number }

/**
 * One way the two instruments can stand, and the anchors at which the solver
 * will seat it: `[left, right] × [top, bottom]` in the layer's coordinates.
 * `left > right` or `top > bottom` is a band with no room in it.
 */
export interface PhoneSeatBand {
  arrangement: 'braid-above' | 'braid-below' | 'both-below' | 'both-above'
    | 'braid-left' | 'braid-right';
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const RETICLE_HALF_PX = CONSTELLATION_RETICLE_PX / 2;

/** The bar and the tabs a phone's stage stands between, and the eight pixels
 *  `PHONE_INSPECTOR_EDGE_PX` keeps from each, as heights: the stage's band. */
function phoneBandHeight(layer: InspectionCardSize, dock: PhoneDock): number {
  return layer.height - STATUS_STRIP_HEIGHTS.phone - MODULE_TABS_HEIGHT_PX[dock] - 16;
}

/** The solver's clearance between the Cell and a plate it places around it,
 *  at its narrow gap: the reticle's own (54) below the stage width a keep-out
 *  field starts at, the field above it — `distributedCandidate`,
 *  `foldCandidate` and `anchorKeepoutPx` all read it this way. */
function coreGapPx(stageWidth: number, stageHeight: number): number {
  return (stageWidth >= CONSTELLATION_FIELD_MIN_STAGE_PX
    ? constellationKeepoutPx(stageWidth, stageHeight)
    : RETICLE_HALF_PX + CONSTELLATION_ROUTE_CLEARANCE_PX) + CONSTELLATION_MIN_GAP_PX;
}

/**
 * The two plates' measures on a phone, from the ruler's box (the viewport less
 * the safe area) and the dock — no live measure, so a plate is measured at its
 * phone size from its first frame.
 *
 *  - The braid: half the short side, under the desktop's 280 — 197 at 393,
 *    180 at 360. Under the stage (portrait) it then YIELDS TO THE READING
 *    PLATE (O-17): it is no larger than what the band leaves once the reading
 *    plate stands at the mock's 171 px with the solver's clearances and the
 *    seat band's slack, and no smaller than 158 — 158 at 393 × 659, 167 at
 *    360 × 668, 197 (unchanged) at 393 × 852. On its side the phone's short
 *    side is its height, and there the braid is held to what its seat band
 *    allows: a column standing beside the Cell has to clear the name chip
 *    under the reticle, and on a 268 px band that is the binding measure
 *    (186 at 852 × 393).
 *  - The reading plate: the whole stage's width under the stage in portrait,
 *    under the desktop register's 440; beside the braid on its side, the
 *    mock's 377 or what leaves the seat band its slack.
 */
export function phoneConstellationMeasures(
  layer: InspectionCardSize,
  dock: PhoneDock,
): PhoneConstellationMeasures {
  const short = Math.min(layer.width, layer.height);
  const braid = Math.min(PHONE_SPECIMEN_MAX_PX, Math.round(short * 0.5));
  const room = layer.width - 16;
  if (dock === 'bottom') {
    // The column through the band: braid, the reticle's clearance above the
    // Cell, the chip's below it, the reading plate at the mock's height, and
    // the slack the seat band keeps open. What is left is the braid's.
    const core = coreGapPx(layer.width, layer.height);
    const below = Math.max(
      core, RETICLE_HALF_PX + CHIP_RETICLE_GAP_PX + PHONE_CHIP_HEIGHT_PX + CONSTELLATION_MIN_GAP_PX,
    );
    const left = Math.floor(phoneBandHeight(layer, dock) - core - below - PHONE_SEAT_SLACK_PX
      - PHONE_READING_PLATE_PX.height - PHONE_SPECIMEN_HEAD_PX);
    return {
      specimenWidth: Math.min(braid, Math.max(PHONE_SPECIMEN_MIN_PX, left)),
      readingWidth: Math.min(CONSTELLATION_WIDTH.analysis, room),
      chipMaxWidth: room,
    };
  }
  // On its side both plates are columns above the chip line: the band is
  // `bandHeight − (gap + chip) − plate`, and it may not close below the slack.
  const fit = phoneBandHeight(layer, dock) - CONSTELLATION_MIN_GAP_PX
    - PHONE_CHIP_HEIGHT_PX - PHONE_SEAT_SLACK_PX - PHONE_SPECIMEN_HEAD_PX;
  const specimenWidth = Math.max(0, Math.min(braid, Math.floor(fit)));
  const gap = coreGapPx(layer.width, layer.height);
  return {
    specimenWidth,
    readingWidth: Math.max(0, Math.min(
      PHONE_READING_PLATE_PX.width,
      room - 2 * gap - specimenWidth - PHONE_SEAT_SLACK_PX,
    )),
    chipMaxWidth: room,
  };
}

/**
 * How tall the reading plate stands: the room its seat leaves.
 *
 * Under the stage (portrait) the braid, the reticle's clearance, the chip and
 * the reading plate are one column through the band, so the plate takes what
 * the other three leave less the band's slack — capped at the mock's 171 and
 * floored at the solver's own last-resort stack height. Beside the stage (on
 * its side) the plates are two columns and the reading plate is as tall as the
 * braid it stands opposite, as the mock drew them.
 *
 * `specimenHeight` is the braid plate as measured, or as it will measure
 * (`specimenWidth + PHONE_SPECIMEN_HEAD_PX`) — a closed braid does not hand
 * its room to the reading plate, so closing one plate never re-sizes the
 * other.
 */
export function phoneReadingPlateHeight(
  stage: InspectionStage,
  dock: PhoneDock,
  specimenHeight: number,
  chipHeight: number,
): number {
  if (dock === 'right') return Math.max(CONSTELLATION_STACK_MIN_PX, specimenHeight);
  const band = stage.height - stage.edge - stage.safeTop;
  const room = band - coreGapPx(stage.width, stage.height) - specimenHeight
    - chipClearanceBelowPx(stage, chipHeight) - PHONE_SEAT_SLACK_PX;
  return Math.max(CONSTELLATION_STACK_MIN_PX, Math.min(PHONE_READING_PLATE_PX.height, Math.floor(room)));
}

/** How far under the anchor a plate below the Cell may begin: past the core
 *  clearance, and past the chip that stands under the reticle plus a gap. */
function chipClearanceBelowPx(stage: InspectionStage, chipHeight: number): number {
  return Math.max(
    coreGapPx(stage.width, stage.height),
    RETICLE_HALF_PX + CHIP_RETICLE_GAP_PX + chipHeight + CONSTELLATION_MIN_GAP_PX,
  );
}

/**
 * Where the Cell has to stand for the solver to seat the plates that are open
 * — per arrangement, as a band of anchors (O-15).
 *
 * Under the stage (portrait), the solver's fold: one plate above the Cell and
 * one below. The plate above ends `core` over the anchor; the plate below
 * begins past the chip. Either plate may be the upper one, so there are two
 * bands, and the braid-above one is the mock's. The solver also stacks both
 * plates on ONE side of the Cell (its `distributed` shelves, `t,t` and
 * `b,b`): two more bands, for a Cell high on the stage and one low on it.
 * Across, any anchor that keeps the reticle on the stage will do — every row
 * is clamped into it.
 *
 * Beside the stage (on its side), two columns, one each side of the Cell.
 * The chip under the reticle is wider than the gap between the columns, so
 * the solver lifts both columns to end a gap above the chip (`distributed`'s
 * reserved-claim step): the Cell has to stand low enough for the taller
 * column to fit above that line, and high enough for the chip to fit under
 * it. Across, the braid's column on one side and the reading plate's on the
 * other — two bands again, braid-left the mock's.
 *
 * A plate that is closed is not in the way: its side of the band is only the
 * reticle's (or the chip's) own room. Pure arithmetic; no allocation beyond
 * the answer.
 */
export function phoneSeatBands(
  stage: InspectionStage,
  dock: PhoneDock,
  specimen: PhonePlate | null,
  reading: PhonePlate | null,
  chip: PhonePlate,
): PhoneSeatBand[] {
  const left = stage.edge; const top = stage.safeTop;
  const right = stage.width - stage.edge; const bottom = stage.height - stage.edge;
  const core = coreGapPx(stage.width, stage.height);
  const chipBelow = RETICLE_HALF_PX + CHIP_RETICLE_GAP_PX + chip.height;
  if (dock === 'bottom') {
    const below = chipClearanceBelowPx(stage, chip.height);
    const across = { left: left + RETICLE_HALF_PX, right: right - RETICLE_HALF_PX };
    const band = (
      arrangement: PhoneSeatBand['arrangement'],
      upper: number,
      lower: number,
    ): PhoneSeatBand => ({
      arrangement,
      ...across,
      top: upper > 0 ? top + core + upper : top + RETICLE_HALF_PX,
      bottom: lower > 0 ? bottom - below - lower : bottom - chipBelow,
    });
    // Two plates on one side are one shelf where they fit side by side, and
    // two shelves a gap apart where they do not (`shelfRows`).
    const plates = [specimen, reading].filter((plate): plate is PhonePlate => plate !== null);
    const shared = plates.reduce((sum, plate) => sum + plate.width, 0)
      + CONSTELLATION_MIN_GAP_PX * (plates.length - 1) <= right - left + 0.5;
    const stack = plates.length === 0
      ? 0
      : shared
        ? Math.max(...plates.map((plate) => plate.height))
        : plates.reduce((sum, plate) => sum + plate.height, 0)
          + CONSTELLATION_MIN_GAP_PX * (plates.length - 1);
    const braid = specimen?.height ?? 0;
    const page = reading?.height ?? 0;
    return [
      band('braid-above', braid, page),
      band('braid-below', page, braid),
      band('both-below', 0, stack),
      band('both-above', stack, 0),
    ];
  }
  // A column above the chip ends one gap over the chip's top.
  const rise = RETICLE_HALF_PX + CHIP_RETICLE_GAP_PX - CONSTELLATION_MIN_GAP_PX;
  const tallest = Math.max(specimen?.height ?? 0, reading?.height ?? 0);
  const rows = {
    top: tallest > 0 ? top + tallest - rise : top + RETICLE_HALF_PX,
    bottom: bottom - chipBelow,
  };
  const band = (
    arrangement: 'braid-left' | 'braid-right',
    onLeft: PhonePlate | null,
    onRight: PhonePlate | null,
  ): PhoneSeatBand => ({
    arrangement,
    left: onLeft ? left + core + onLeft.width : left + RETICLE_HALF_PX,
    right: onRight ? right - core - onRight.width : right - RETICLE_HALF_PX,
    ...rows,
  });
  return [band('braid-left', specimen, reading), band('braid-right', reading, specimen)];
}

/** One axis of a seat: the nearest point at least `margin` inside `[low,
 *  high]`, or the band's middle when it is narrower than two margins (and when
 *  it has no room at all — the least-bad place to ask). */
function seatOnAxis(value: number, low: number, high: number, margin: number): number {
  if (high - low < 2 * margin) return (low + high) / 2;
  return Math.max(low + margin, Math.min(high - margin, value));
}

/** How far a Cell at `(x, y)` is from being seated in `band`. */
export function phoneSeatDistance(x: number, y: number, band: PhoneSeatBand): number {
  const sx = seatOnAxis(x, band.left, band.right, PHONE_SEAT_MARGIN_PX);
  const sy = seatOnAxis(y, band.top, band.bottom, PHONE_SEAT_MARGIN_PX);
  return Math.hypot(sx - x, sy - y);
}

/** Does this band have room for a Cell to stand in? */
export function phoneSeatBandOpen(band: PhoneSeatBand): boolean {
  return band.right >= band.left && band.bottom >= band.top;
}

/**
 * Which arrangement a selection takes: the one held, while it is still on
 * offer, and otherwise the open band nearest the Cell — the least slide
 * (O-15). Held because the Cell keeps moving under a reading (the colony
 * turns) and the nearest band could change under it; a selection re-composes
 * only when its arrangement is no longer offered (a plate closed, the phone
 * turned). Falls back to the nearest band of all when none is open.
 */
export function choosePhoneSeatBand(
  x: number,
  y: number,
  bands: readonly PhoneSeatBand[],
  held: PhoneSeatBand['arrangement'] | null,
): PhoneSeatBand | null {
  let best: PhoneSeatBand | null = null;
  let bestDistance = Infinity;
  let bestOpen = false;
  for (const band of bands) {
    const open = phoneSeatBandOpen(band);
    if (held === band.arrangement && open) return band;
    const distance = phoneSeatDistance(x, y, band);
    if ((open && !bestOpen) || (open === bestOpen && distance < bestDistance)) {
      best = band; bestDistance = distance; bestOpen = open;
    }
  }
  return best;
}

/**
 * The view offset that carries a Cell from where it would stand with no
 * slide (`unslidX`, `unslidY`: its projected position plus the offset now on
 * the camera) to its seat in `band` — in `StageViewOffset`'s convention, `+x`
 * slides the picture left and `+y` lifts it, so the seat is the unslid point
 * less the offset. A Cell already seated asks for no slide at all.
 */
export function phoneSeatOffset(
  unslidX: number,
  unslidY: number,
  band: PhoneSeatBand,
  into: { x: number; y: number },
): { x: number; y: number } {
  into.x = unslidX - seatOnAxis(unslidX, band.left, band.right, PHONE_SEAT_MARGIN_PX);
  into.y = unslidY - seatOnAxis(unslidY, band.top, band.bottom, PHONE_SEAT_MARGIN_PX);
  return into;
}

/**
 * The channel a selection's slide reaches the camera by (App hands it to
 * `CameraFraming` as `follow`). The anchor writes it every frame it projects
 * the Cell — the target follows the Cell as the colony turns, so it cannot be
 * React state — and `CameraFraming` stays the only thing that eases it and
 * the only caller of `setViewOffset` (agent C's T9 contract).
 */
export interface StageSlide {
  active: boolean;
  x: number;
  y: number;
}

export function createStageSlide(): StageSlide {
  return { active: false, x: 0, y: 0 };
}
