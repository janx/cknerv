import { describe, expect, it } from 'vitest';
import {
  isPhoneMenuInstrumentId,
  panelSheetZoom,
  PHONE_MENU_INSTRUMENT_IDS,
  PHONE_SHEET_COMMON_MEASURE_PX,
  PHONE_SHEET_GUTTER_PX,
  PHONE_SHEET_PANEL_FRAME_PX,
  PHONE_SHEET_SIDE_WIDTH_PX,
  phoneSheetBoxInStage,
  phoneSheetContentWidth,
  phoneSheetBandPlate,
  phoneSheetPanelMeasure,
  phoneSheetPanelZoom,
  phoneSheetTakesAcrossPx,
} from '../../../src/components/hud/phoneSheet';
import { CHAIN_PANEL_DENSE_WIDTH_PX } from '../../../src/components/hud/BlockchainReadout';

/** What `HudPanel` adds around its declared measure (13px 15px of padding on
 *  a content box): the width the sheet's arithmetic divides by is the panel's
 *  OUTER width. */
const FRAME = 30;

describe('panelSheetZoom — a collapsed panel enlarged to its sheet (D-6)', () => {
  it.each([
    // [what, sheet content width, panel outer width, zoom]
    ['CKB·01 under a 393 px stage', 393 - 16, CHAIN_PANEL_DENSE_WIDTH_PX + FRAME, 1.265],
    ['a mesh panel under a 393 px stage', 393 - 16, 210 + FRAME, 1.571],
    ['CKB·01 under a 360 px stage', 360 - 16, CHAIN_PANEL_DENSE_WIDTH_PX + FRAME, 1.154],
    ['CKB·01 beside a stage on its side', PHONE_SHEET_SIDE_WIDTH_PX - 16, CHAIN_PANEL_DENSE_WIDTH_PX + FRAME, 1.154],
    ['STAGE·07 (302 + frame) under a 393 px stage', 393 - 16, 302 + FRAME, 1.136],
    ['a panel exactly the sheet\'s width', 377, 377, 1],
  ])('%s', (_what, available, panel, zoom) => {
    expect(panelSheetZoom(available, panel)).toBe(zoom);
  });

  it('lifts the rail\'s 7.5 px labels to about 9.5 at 393 px, as the plan claims', () => {
    expect(7.5 * panelSheetZoom(377, CHAIN_PANEL_DENSE_WIDTH_PX + FRAME)).toBeCloseTo(9.49, 2);
  });

  it('does not enlarge a panel that has not been laid out, or a sheet with no room', () => {
    expect(panelSheetZoom(377, 0)).toBe(1);
    expect(panelSheetZoom(0, 298)).toBe(1);
    expect(panelSheetZoom(Number.NaN, 298)).toBe(1);
  });

  it('keeps three decimals, so two measurements of one box are one style', () => {
    expect(panelSheetZoom(377, 298)).toBe(panelSheetZoom(377.0000001, 298));
  });
});

describe('every sheet reads at one scale (O-12)', () => {
  // The panels' own content measures, as the collapsed rails state them:
  // CKB·01, ECG·04 and DAO·05 the chain's dense 268; PEER·02 and CELL·03 the
  // mesh rail's dense 210; STAGE·07 its 302; GL·08 none (its content's).
  const PANELS: readonly [string, number | null][] = [
    ['CKB·01', CHAIN_PANEL_DENSE_WIDTH_PX],
    ['PEER·02', 210],
    ['CELL·03', 210],
    ['ECG·04', CHAIN_PANEL_DENSE_WIDTH_PX],
    ['DAO·05', CHAIN_PANEL_DENSE_WIDTH_PX],
    ['STAGE·07', 302],
    ['GL·08', null],
  ];
  // The room each dock leaves (measured live, C's T8 entry): under a 393 px
  // stage 377, under a 360 px one 344, beside the stage 343 (the side sheet's
  // 1 px rule takes a pixel off its 344).
  const DOCKS: readonly [string, number][] = [
    ['under a 393 px stage', 377],
    ['under a 360 px stage', 344],
    ['beside the stage', 343],
  ];
  // [dock, panel] → [measure laid out at, zoom]
  const EXPECTED: Record<string, Record<string, [number, number]>> = {
    'under a 393 px stage': {
      'CKB·01': [268, 1.265], 'PEER·02': [268, 1.265], 'CELL·03': [268, 1.265],
      'ECG·04': [268, 1.265], 'DAO·05': [268, 1.265], 'STAGE·07': [302, 1.136], 'GL·08': [268, 1.265],
    },
    'under a 360 px stage': {
      'CKB·01': [268, 1.154], 'PEER·02': [268, 1.154], 'CELL·03': [268, 1.154],
      'ECG·04': [268, 1.154], 'DAO·05': [268, 1.154], 'STAGE·07': [302, 1.036], 'GL·08': [268, 1.154],
    },
    'beside the stage': {
      'CKB·01': [268, 1.151], 'PEER·02': [268, 1.151], 'CELL·03': [268, 1.151],
      'ECG·04': [268, 1.151], 'DAO·05': [268, 1.151], 'STAGE·07': [302, 1.033], 'GL·08': [268, 1.151],
    },
  };
  const rows = DOCKS.flatMap(([dock, room]) => PANELS.map(([panel, own]) => [dock, room, panel, own] as const));
  it.each(rows)('%s (%i px of room): %s', (dock, room, panel, own) => {
    const [measure, zoom] = EXPECTED[dock][panel];
    expect(phoneSheetPanelMeasure(own)).toBe(measure);
    expect(phoneSheetPanelZoom(room, own)).toBe(zoom);
  });

  it('is CKB·01\'s collapsed measure, the panel every other is read beside', () => {
    expect(PHONE_SHEET_COMMON_MEASURE_PX).toBe(CHAIN_PANEL_DENSE_WIDTH_PX);
    expect(PHONE_SHEET_PANEL_FRAME_PX).toBe(FRAME);
  });

  it('gives every panel no wider than the common measure the same scale in a sheet, and a wider one less', () => {
    for (const [, room] of DOCKS) {
      const common = phoneSheetPanelZoom(room, CHAIN_PANEL_DENSE_WIDTH_PX);
      const zooms = PANELS.filter(([, own]) => own === null || own <= PHONE_SHEET_COMMON_MEASURE_PX)
        .map(([, own]) => phoneSheetPanelZoom(room, own));
      expect(new Set(zooms)).toEqual(new Set([common]));
      expect(phoneSheetPanelZoom(room, 302)).toBeLessThan(common);
    }
  });
});

describe('the band an open sheet leaves across the HUD root', () => {
  it('is the root less the sheet beside the stage, and the whole root under it', () => {
    expect(phoneSheetTakesAcrossPx('right')).toBe(PHONE_SHEET_SIDE_WIDTH_PX);
    expect(phoneSheetTakesAcrossPx('bottom')).toBe(0);
  });

  it('centres a plate in that band, no wider than the band less its sides', () => {
    // 852×393 on its side: a 734 px root, a 360 px sheet — the band is 0…374,
    // its centre 187 = 367 − 180, and a 320 px plate fits (374 − 24 = 350).
    expect(phoneSheetBandPlate(360, 320, 24)).toEqual({
      left: 'calc(50% - 180px)',
      width: 'min(320px, calc(100% - 384px))',
    });
    // Nothing taken: the root's own centre and the plate's own measure.
    expect(phoneSheetBandPlate(0, 320, 24)).toEqual({
      left: 'calc(50% - 0px)',
      width: 'min(320px, calc(100% - 24px))',
    });
  });
});

describe('the sheet\'s measures', () => {
  it('leaves what it holds its width less a gutter each side', () => {
    expect(PHONE_SHEET_GUTTER_PX).toBe(8);
    expect(phoneSheetContentWidth(393)).toBe(377);
    expect(phoneSheetContentWidth(360)).toBe(344);
    expect(phoneSheetContentWidth(PHONE_SHEET_SIDE_WIDTH_PX)).toBe(344);
    expect(phoneSheetContentWidth(10)).toBe(0);
  });

  it('stands on its side at the mock\'s width less the safe area it may not enter', () => {
    // ChosenLandscape: 419 px from the screen's right edge, 59 of them the
    // notch's inset — the sheet lives in the safe-area root.
    expect(PHONE_SHEET_SIDE_WIDTH_PX).toBe(419 - 59);
  });
});

describe('phoneSheetBoxInStage — the sheet in the canvas\'s coordinates', () => {
  it('adds the root\'s inset to the sheet\'s own offsets (393×852, insets 59/34)', () => {
    // HUD root at y 59, 393×759; a 300 px sheet standing on the 60 px tabs.
    const box = phoneSheetBoxInStage(
      'bottom',
      { left: 0, top: 59 },
      { left: 0, top: 0 },
      { offsetLeft: 0, offsetTop: 759 - 60 - 300, offsetWidth: 393, offsetHeight: 300 },
    );
    expect(box).toEqual({ dock: 'bottom', left: 0, top: 458, right: 393, bottom: 758 });
  });

  it('places a sheet on its side inside the safe area (852×393, insets 0,59,21,59)', () => {
    const box = phoneSheetBoxInStage(
      'right',
      { left: 59, top: 0 },
      { left: 0, top: 0 },
      { offsetLeft: 734 - 360, offsetTop: 44, offsetWidth: 360, offsetHeight: 372 - 44 },
    );
    expect(box).toEqual({ dock: 'right', left: 433, top: 44, right: 793, bottom: 372 });
  });
});

describe('the instruments MENU opens', () => {
  it('are the three modules no tab stands for, in module order', () => {
    expect(PHONE_MENU_INSTRUMENT_IDS).toEqual(['sound', 'stage', 'render']);
    expect(isPhoneMenuInstrumentId('stage')).toBe(true);
    expect(isPhoneMenuInstrumentId('chain')).toBe(false);
    expect(isPhoneMenuInstrumentId('menu')).toBe(false);
  });
});
