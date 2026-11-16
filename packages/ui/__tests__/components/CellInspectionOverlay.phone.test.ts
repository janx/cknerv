// A PHONE'S HALF OF THE CELL ANCHOR'S FRAME (T12): the reading plate's height
// written from the stage, the walk's verdict deciding whether the stage
// slides, the slide's target, its flight and its arrival. The frame loop
// itself is R3F's and does not run in jsdom; this is the function it calls.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createCellInspectionHandles,
  createPhoneSeatMemo,
  phoneMeasuresOf,
  seatPhoneConstellation,
  type CellInspectionHandles,
} from '../../src/components/CellInspectionOverlay';
import {
  PHONE_SLIDE_ARRIVED_PX,
  choosePhoneSeatBand,
  phoneReadingPlateHeight,
  phoneSeatBands,
  phoneSeatOffset,
} from '../../src/components/hud/phoneConstellation';
import { writeInspectionStage, type InspectionStage } from '../../src/components/sceneInspection';

/** 393 × 659, no insets: the mock's portrait. */
const STAGE: InspectionStage = writeInspectionStage(
  { width: 0, height: 0, safeTop: 0, edge: 0 }, 393, 659,
  { layer: { width: 393, height: 659 }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, layoutClass: 'phone', dock: 'bottom' },
);

/** The channel as the two plates and the chip leave it once they have
 *  registered and measured at 393 × 659: the braid at its O-17 measure, 158 +
 *  its 33 px head, the reading plate at 377 with no height of its own yet, the
 *  chip 368 × 25. */
function measuredHandles(): CellInspectionHandles {
  const handles = createCellInspectionHandles();
  handles.panels.specimen.present = true;
  handles.panels.specimen.width = 158;
  handles.panels.specimen.height = 191;
  handles.panels.analysis.present = true;
  handles.panels.analysis.width = 377;
  handles.chipWidth = 368;
  handles.chipHeight = 25;
  return handles;
}

/** The walk's last answer, as `applyLayout` leaves it. */
function walkAnswered(handles: CellInspectionHandles, status: 'normal' | 'compressed' | 'unavailable', x: number, y: number): void {
  handles.layoutKey = 'answered';
  handles.lastLayout = { status, template: null, placements: [], masks: [], leaders: 'clean' };
  handles.appliedAnchorX = x;
  handles.appliedAnchorY = y;
}

const camera = () => new THREE.PerspectiveCamera(50, 393 / 659, 1, 3000);

describe('a phone\'s half of the Cell anchor\'s frame (T12)', () => {
  it('writes the reading plate the room its seat leaves, once', () => {
    const handles = measuredHandles();
    const memo = createPhoneSeatMemo();
    seatPhoneConstellation(handles, STAGE, 'bottom', 196, 320, camera(), memo);
    expect(handles.panels.analysis.height).toBe(phoneReadingPlateHeight(STAGE, 'bottom', 191, 25));
    expect(handles.panels.analysis.height).toBe(171);
  });

  it('does not slide a Cell the solver already seats, at full height, where it stands', () => {
    // (196, 317) is inside the braid-above band; (196, 110) inside the band
    // where both plates stack under the Cell.
    for (const [x, y] of [[196, 317], [196, 110]]) {
      const handles = measuredHandles();
      const memo = createPhoneSeatMemo();
      expect(seatPhoneConstellation(handles, STAGE, 'bottom', x, y, camera(), memo)).toBe(false);
      expect(memo.mode).toBe('standing');
      expect(handles.slide.active).toBe(false);
    }
  });

  it('slides a Cell the solver has no full-height seat for to the nearest seat, and holds the walk until it arrives', () => {
    const handles = measuredHandles();
    const memo = createPhoneSeatMemo();
    const view = camera();
    // A seat the walk has already painted where the Cell was tapped (a
    // squeezed one) must not be carried to the seat.
    handles.lock.template = 'fold-above';
    expect(seatPhoneConstellation(handles, STAGE, 'bottom', 196, 180, view, memo)).toBe(true);
    expect(memo.mode).toBe('sliding');
    expect(handles.slide.active).toBe(true);
    const bands = phoneSeatBands(STAGE, 'bottom', { width: 158, height: 191 }, { width: 377, height: 171 }, { width: 368, height: 25 });
    const expected = phoneSeatOffset(196, 180, choosePhoneSeatBand(196, 180, bands, null)!, { x: 0, y: 0 });
    expect({ x: handles.slide.x, y: handles.slide.y }).toEqual(expected);
    expect(Math.hypot(expected.x, expected.y)).toBeGreaterThan(PHONE_SLIDE_ARRIVED_PX);

    // The camera carries the slide: the Cell now projects at its seat, and
    // its unslid position is still where it was tapped.
    handles.layoutKey = 'painted-where-tapped';
    view.setViewOffset(393, 659, expected.x, expected.y, 393, 659);
    expect(seatPhoneConstellation(handles, STAGE, 'bottom', 196 - expected.x, 180 - expected.y, view, memo)).toBe(false);
    // Arrival asks the walk again, here, and composes afresh.
    expect(handles.layoutKey).toBe('');
    expect(handles.lock.template).toBeNull();
    expect({ x: handles.slide.x, y: handles.slide.y }).toEqual(expected);
  });

  it('slides a standing Cell once the walk finds no full-height room for it any more', () => {
    const handles = measuredHandles();
    const memo = createPhoneSeatMemo();
    seatPhoneConstellation(handles, STAGE, 'bottom', 196, 317, camera(), memo);
    expect(memo.mode).toBe('standing');
    // The colony has carried it 40 px and the walk re-composed it squeezed.
    walkAnswered(handles, 'compressed', 196, 277);
    expect(seatPhoneConstellation(handles, STAGE, 'bottom', 196, 277, camera(), memo)).toBe(true);
    expect(memo.mode).toBe('sliding');
  });

  it('keeps the held arrangement while the colony turns the Cell, following it every frame', () => {
    const handles = measuredHandles();
    const memo = createPhoneSeatMemo();
    const view = camera();
    seatPhoneConstellation(handles, STAGE, 'bottom', 196, 180, view, memo);
    const held = memo.arrangement;
    const seatY = 180 - handles.slide.y;
    view.setViewOffset(393, 659, handles.slide.x, handles.slide.y, 393, 659);
    // Ten seconds of the colony turning the Cell 4.5 px a second: its unslid
    // position drifts 45 px, and the seat it is held on does not move.
    for (let frame = 1; frame <= 600; frame += 1) {
      const unslidY = 180 + frame * 0.075;
      const slidY = unslidY - view.view!.offsetY;
      seatPhoneConstellation(handles, STAGE, 'bottom', 196, slidY, view, memo);
      view.setViewOffset(393, 659, handles.slide.x, handles.slide.y, 393, 659);
      expect(memo.arrangement).toBe(held);
      expect(unslidY - handles.slide.y).toBeCloseTo(seatY, 9);
    }
  });

  it('lets the slide go home when the plates are not measured or not there', () => {
    const handles = createCellInspectionHandles();
    handles.slide.active = true;
    expect(seatPhoneConstellation(handles, STAGE, 'bottom', 196, 180, camera(), createPhoneSeatMemo())).toBe(false);
    expect(handles.slide.active).toBe(false);
  });

  it('measures a phone\'s plates from the ruler and the dock, and nothing on a page that wears rails', () => {
    expect(phoneMeasuresOf({ layer: { width: 393, height: 659 }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, layoutClass: 'phone', dock: 'bottom' }))
      .toEqual({ specimenWidth: 158, readingWidth: 377, chipMaxWidth: 377 });
    expect(phoneMeasuresOf({ layer: { width: 1280, height: 800 }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, layoutClass: 'rails', dock: 'right' }))
      .toBeNull();
    expect(phoneMeasuresOf({ layer: null, insets: { top: 0, right: 0, bottom: 0, left: 0 }, layoutClass: 'phone', dock: 'bottom' }))
      .toBeNull();
  });
});
