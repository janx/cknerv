// A SELECTED CELL ON A PHONE (T12): the two instruments' measures, the seat
// bands, and — the part that matters — that every seat this module names is
// SOLVED by the real constellation solver: two plates, at the heights they
// asked, inside the phone's stage, clear of the chip. The grid at the end is
// the plan's argument for D-8 in numbers: without the slide, most of a phone's
// stage cannot seat both instruments.
import { describe, expect, it } from 'vitest';
import {
  CONSTELLATION_RETICLE_PX,
  CONSTELLATION_ROUTE_CLEARANCE_PX,
  constellationChip,
  constellationPlacement,
  type ConstellationInput,
  type ConstellationPanel,
  type ConstellationPlacement,
} from '../../../src/derives/cellConstellation.derive';
import {
  PHONE_CHIP_HEIGHT_PX,
  PHONE_READING_PLATE_PX,
  PHONE_SPECIMEN_MIN_PX,
  PHONE_SEAT_MARGIN_PX,
  PHONE_SEAT_SLACK_PX,
  PHONE_SPECIMEN_HEAD_PX,
  choosePhoneSeatBand,
  phoneConstellationMeasures,
  phoneReadingPlateHeight,
  phoneSeatBandOpen,
  phoneSeatBands,
  phoneSeatOffset,
  type PhoneSeatBand,
} from '../../../src/components/hud/phoneConstellation';
import {
  inspectionStageBox,
  writeInspectionStage,
  type InspectionStage,
} from '../../../src/components/sceneInspection';
import type { PhoneDock } from '../../../src/components/hud/hudLayoutClass';

/** The chip as measured live on 2026-11-16 (`CELL // #… 细胞 0x…#0 ● AGE …
 *  ×`, one line): 368 wide, 25 tall — and on a phone no wider than the stage
 *  (O-21), so 344 at 360. */
const CHIP_NATURAL_PX = 368;

const PHONES = [
  { name: 'tall portrait 393×852', width: 393, height: 852,
    insets: { top: 59, right: 0, bottom: 34, left: 0 }, dock: 'bottom' as PhoneDock },
  { name: 'portrait 393×659', width: 393, height: 659,
    insets: { top: 0, right: 0, bottom: 0, left: 0 }, dock: 'bottom' as PhoneDock },
  { name: 'small portrait 360×668', width: 360, height: 668,
    insets: { top: 0, right: 0, bottom: 0, left: 0 }, dock: 'bottom' as PhoneDock },
  { name: 'landscape 852×393', width: 852, height: 393,
    insets: { top: 0, right: 59, bottom: 21, left: 59 }, dock: 'right' as PhoneDock },
];
type Phone = (typeof PHONES)[number];

const rulerOf = (phone: Phone) => ({
  width: phone.width - phone.insets.left - phone.insets.right,
  height: phone.height - phone.insets.top - phone.insets.bottom,
});

function stageOf(phone: Phone): InspectionStage {
  return writeInspectionStage({ width: 0, height: 0, safeTop: 0, edge: 0 }, phone.width, phone.height, {
    layer: rulerOf(phone), insets: phone.insets, layoutClass: 'phone', dock: phone.dock,
  });
}

function chipOf(phone: Phone) {
  const measures = phoneConstellationMeasures(rulerOf(phone), phone.dock);
  return { width: Math.min(CHIP_NATURAL_PX, measures.chipMaxWidth), height: PHONE_CHIP_HEIGHT_PX };
}

/** The two plates as the walk is handed them on this phone: the measures,
 *  the braid's height as its head makes it, the reading plate's height as
 *  the frame loop writes it. */
function platesOf(phone: Phone) {
  const stage = stageOf(phone);
  const measures = phoneConstellationMeasures(rulerOf(phone), phone.dock);
  const specimen = { width: measures.specimenWidth, height: measures.specimenWidth + PHONE_SPECIMEN_HEAD_PX };
  const reading = {
    width: measures.readingWidth,
    height: phoneReadingPlateHeight(stage, phone.dock, specimen.height, PHONE_CHIP_HEIGHT_PX),
  };
  return { stage, measures, specimen, reading };
}

/** One solve exactly as the frame writer asks it: both panels with their
 *  leader tags, the chip reserved at its preferred position. */
function solveAt(phone: Phone, x: number, y: number): {
  placements: ConstellationPlacement[];
  chip: { left: number; top: number; right: number; bottom: number };
} {
  const { stage, specimen, reading } = platesOf(phone);
  const CHIP = chipOf(phone);
  const panels: ConstellationPanel[] = [
    { slot: 'analysis', width: reading.width, height: reading.height, labelWidth: 62, labelHeight: 20 },
    { slot: 'specimen', width: specimen.width, height: specimen.height, labelWidth: 78, labelHeight: 20 },
  ];
  const chip = constellationChip({
    anchorX: x, anchorY: y, stageWidth: stage.width, stageHeight: stage.height, edge: stage.edge,
    chipWidth: CHIP.width, chipHeight: CHIP.height,
  }, []);
  const input: ConstellationInput = {
    anchorX: x, anchorY: y, stageWidth: stage.width, stageHeight: stage.height,
    panels, obstacles: [], safeTop: stage.safeTop, edge: stage.edge,
    reserved: [{ left: chip.left, top: chip.top, right: chip.right, bottom: chip.bottom }],
  };
  return { placements: constellationPlacement(input), chip };
}

/** Both instruments stand, at the heights they asked, inside the stage, off
 *  the chip and outside the reticle's clearance. */
function seatsBoth(phone: Phone, x: number, y: number): boolean {
  const { placements, chip } = solveAt(phone, x, y);
  if (placements.length !== 2 || placements.some((plate) => plate.capped)) return false;
  const box = inspectionStageBox(stageOf(phone));
  return placements.every((plate) => (
    plate.x >= box.left - 0.5 && plate.y >= box.top - 0.5
    && plate.x + plate.width <= box.right + 0.5 && plate.y + plate.height <= box.bottom + 0.5
    && (plate.x >= chip.right || plate.x + plate.width <= chip.left
      || plate.y >= chip.bottom || plate.y + plate.height <= chip.top)
    && Math.hypot(
      Math.max(plate.x, Math.min(x, plate.x + plate.width)) - x,
      Math.max(plate.y, Math.min(y, plate.y + plate.height)) - y,
    ) >= CONSTELLATION_RETICLE_PX / 2 + CONSTELLATION_ROUTE_CLEARANCE_PX - 0.5
  ));
}

function bandsOf(phone: Phone): PhoneSeatBand[] {
  const { stage, specimen, reading } = platesOf(phone);
  return phoneSeatBands(stage, phone.dock, specimen, reading, chipOf(phone));
}

describe('a phone\'s two instruments — the measures (T12)', () => {
  it.each([
    // Under the stage the braid yields to a 171 px reading plate (O-17): not
    // at all on the tall phone, to its 158 floor at the mock's 393 × 659, by
    // 13 px at 360 × 668. The chip may be as wide as the stage (O-21).
    [PHONES[0], { specimenWidth: 197, readingWidth: 377, chipMaxWidth: 377 }],
    [PHONES[1], { specimenWidth: 158, readingWidth: 377, chipMaxWidth: 377 }],
    [PHONES[2], { specimenWidth: 167, readingWidth: 344, chipMaxWidth: 344 }],
    // On its side the braid is held to what its band allows (186 under the
    // 0.5 × 372 rule it equals), the reading plate is the mock's 377.
    [PHONES[3], { specimenWidth: 186, readingWidth: 377, chipMaxWidth: 718 }],
  ])('measures the braid and the reading plate for the stage — %#', (phone, expected) => {
    expect(phoneConstellationMeasures(rulerOf(phone), phone.dock)).toEqual(expected);
  });

  it.each([
    // Under the stage: the mock's 171 at every portrait phone (O-17).
    [PHONES[0], 171],
    [PHONES[1], 171],
    [PHONES[2], 171],
    // Beside it: as tall as the braid it stands opposite.
    [PHONES[3], 186 + PHONE_SPECIMEN_HEAD_PX],
  ])('gives the reading plate the room its seat leaves — %#', (phone, expected) => {
    expect(platesOf(phone).reading.height).toBe(expected);
  });

  it('lets the braid give no more than its 158 px floor, and never grow past the plan\'s half-width', () => {
    // A stage shorter than the mock's: the braid stops at 158, and the
    // reading plate takes what is then left.
    const short = { ...PHONES[1], height: 620 };
    expect(phoneConstellationMeasures(rulerOf(short), 'bottom').specimenWidth).toBe(PHONE_SPECIMEN_MIN_PX);
    expect(platesOf(short).reading.height).toBeLessThan(PHONE_READING_PLATE_PX.height);
    // A tall one: the half-width rule is the ceiling, the room is not.
    expect(phoneConstellationMeasures(rulerOf({ ...PHONES[1], height: 1000 }), 'bottom').specimenWidth).toBe(197);
    // On its side O-17 does not apply.
    expect(phoneConstellationMeasures(rulerOf(PHONES[3]), 'right').specimenWidth).toBe(186);
  });

  it('never hands the reading plate more than the mock drew', () => {
    const huge = { ...PHONES[0], height: 1400 };
    expect(platesOf(huge).reading.height).toBe(PHONE_READING_PLATE_PX.height);
    expect(phoneConstellationMeasures({ width: 900, height: 2000 }, 'bottom').readingWidth).toBe(440);
  });
});

describe('a phone\'s seat bands are seats the solver gives (T12)', () => {
  it.each(PHONES)('leaves every arrangement at least the slack — $name', (phone) => {
    for (const band of bandsOf(phone)) {
      expect(phoneSeatBandOpen(band)).toBe(true);
      // The constrained axis is at least the slack wide; the free one wider.
      expect(Math.min(band.right - band.left, band.bottom - band.top))
        .toBeGreaterThanOrEqual(PHONE_SEAT_SLACK_PX);
    }
  });

  it.each(PHONES)('solves both instruments at every seat a slide can stand a Cell on — $name', (phone) => {
    for (const band of bandsOf(phone)) {
      const xs = [band.left + PHONE_SEAT_MARGIN_PX, (band.left + band.right) / 2, band.right - PHONE_SEAT_MARGIN_PX];
      const ys = [band.top + PHONE_SEAT_MARGIN_PX, (band.top + band.bottom) / 2, band.bottom - PHONE_SEAT_MARGIN_PX];
      for (const x of xs) for (const y of ys) {
        expect({ arrangement: band.arrangement, x, y, seats: seatsBoth(phone, x, y) })
          .toEqual({ arrangement: band.arrangement, x, y, seats: true });
      }
    }
  });

  it('seats the mock\'s arrangement where the mock drew it: braid over the Cell in portrait, beside it on its side', () => {
    const portrait = bandsOf(PHONES[1]).find((band) => band.arrangement === 'braid-above')!;
    const { placements } = solveAt(PHONES[1], 196, (portrait.top + portrait.bottom) / 2);
    const braid = placements.find((plate) => plate.slot === 'specimen')!;
    const reading = placements.find((plate) => plate.slot === 'analysis')!;
    expect(braid.y + braid.height).toBeLessThan(reading.y);
    const side = bandsOf(PHONES[3]).find((band) => band.arrangement === 'braid-left')!;
    const beside = solveAt(PHONES[3], (side.left + side.right) / 2, (side.top + side.bottom) / 2).placements;
    const braidL = beside.find((plate) => plate.slot === 'specimen')!;
    const readingL = beside.find((plate) => plate.slot === 'analysis')!;
    expect(braidL.x + braidL.width).toBeLessThan(readingL.x);
  });
});

describe('the slide carries the Cell to the nearest seat (O-15)', () => {
  const band: PhoneSeatBand = { arrangement: 'braid-above', left: 54, right: 339, top: 352, bottom: 360 };

  it('asks a seated Cell for no slide at all', () => {
    expect(phoneSeatOffset(200, 356, band, { x: NaN, y: NaN })).toEqual({ x: 0, y: 0 });
  });

  it('lifts or lowers the picture by the least distance, a margin inside the band', () => {
    // A Cell high on the stage: the picture slides DOWN (negative y) until
    // the Cell stands 4 px inside the band's top.
    expect(phoneSeatOffset(200, 120, band, { x: 0, y: 0 })).toEqual({ x: 0, y: 120 - 356 });
    // …and a Cell low on it is lifted to 4 px inside the bottom.
    expect(phoneSeatOffset(200, 560, band, { x: 0, y: 0 })).toEqual({ x: 0, y: 560 - 356 });
    // A Cell at the stage's side is brought in until the reticle is on it.
    expect(phoneSeatOffset(20, 356, band, { x: 0, y: 0 }).x).toBe(20 - (54 + PHONE_SEAT_MARGIN_PX));
  });

  it('takes the nearest open arrangement, and holds the one a selection took', () => {
    const above: PhoneSeatBand = { ...band };
    const below: PhoneSeatBand = { ...band, arrangement: 'braid-below', top: 254, bottom: 262 };
    expect(choosePhoneSeatBand(196, 200, [above, below], null)?.arrangement).toBe('braid-below');
    expect(choosePhoneSeatBand(196, 340, [above, below], null)?.arrangement).toBe('braid-above');
    // Held while it is offered, wherever the colony has turned the Cell to.
    expect(choosePhoneSeatBand(196, 200, [above, below], 'braid-above')?.arrangement).toBe('braid-above');
    // A band with no room is never taken over one that has it.
    const shut = { ...below, top: 300, bottom: 290 };
    expect(choosePhoneSeatBand(196, 295, [above, shut], 'braid-below')?.arrangement).toBe('braid-above');
  });
});

/** Every anchor on a coarse grid over the stage, solved with no slide: how
 *  many seat both instruments where the Cell already is. */
function gridCensus(phone: Phone, step = 12) {
  const box = inspectionStageBox(stageOf(phone));
  const bands = bandsOf(phone);
  let total = 0; let seated = 0; let inBand = 0; let inBandSeated = 0;
  for (let y = box.top + step / 2; y < box.bottom; y += step) {
    for (let x = box.left + step / 2; x < box.right; x += step) {
      total += 1;
      const seats = seatsBoth(phone, x, y);
      if (seats) seated += 1;
      const inside = bands.some((band) => x >= band.left + PHONE_SEAT_MARGIN_PX
        && x <= band.right - PHONE_SEAT_MARGIN_PX && y >= band.top + PHONE_SEAT_MARGIN_PX
        && y <= band.bottom - PHONE_SEAT_MARGIN_PX);
      if (inside) { inBand += 1; if (seats) inBandSeated += 1; }
    }
  }
  return { total, seated, inBand, inBandSeated };
}

describe('without the slide (the argument for D-8, in numbers)', () => {
  // The census on a 12 px grid over each stage, measured 2026-11-17 with the
  // phone measures above (O-17's yielding braid). `seated` is how many taps get
  // both instruments where the Cell already stands — 80 % of the tall phone,
  // 68 % of the mock's 393 × 659, 60 % at 360 and NONE on a phone on its side
  // (before O-17: 59 % and 56 %) — and every anchor
  // a band names seats (`inBandSeated === inBand`; on its side the bands are
  // narrower than the grid, and the seat test above solves them directly).
  // The rest is what the slide is for. (The plan's arithmetic said one line
  // seats at 393 × 659; the solver also stacks both plates on one side of the
  // Cell and stands a braid column beside it, which is most of the 59 %.)
  it.each([
    [PHONES[0], { total: 1643, seated: 1311, inBand: 483, inBandSeated: 483 }],
    [PHONES[1], { total: 1395, seated: 948, inBand: 23, inBandSeated: 23 }],
    [PHONES[2], { total: 1334, seated: 802, inBand: 21, inBandSeated: 21 }],
    [PHONES[3], { total: 1320, seated: 0, inBand: 0, inBandSeated: 0 }],
  ])('counts the anchors that seat both instruments where they stand — %#', (phone, expected) => {
    expect(gridCensus(phone)).toEqual(expected);
  });

  it.each([
    // Between the portrait bands, in the middle of the stage's width: no
    // arrangement the solver has stands here, and the nearest band does.
    [PHONES[1], 196, 180],
    [PHONES[2], 180, 200],
    // On its side nothing stands anywhere a Cell usually is.
    [PHONES[3], 426, 186],
  ])('seats nothing for a Cell the stage has no room around until it is slid — %#', (phone, x, y) => {
    expect(seatsBoth(phone, x, y)).toBe(false);
    const band = choosePhoneSeatBand(x, y, bandsOf(phone), null)!;
    const slide = phoneSeatOffset(x, y, band, { x: 0, y: 0 });
    expect(Math.hypot(slide.x, slide.y)).toBeGreaterThan(0);
    expect(seatsBoth(phone, x - slide.x, y - slide.y)).toBe(true);
  });
});
