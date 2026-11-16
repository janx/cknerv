// CKBYTES' row as a parameter (T14): sixteen bytes on a card, eight on a
// phone's BYTES page. The card's arithmetic is pinned in
// `cellDataReader.derive.test.ts` and must not move; this file pins the row
// maths at eight, and that the default IS the card's sixteen, to the value.
import { describe, expect, it } from 'vitest';
import {
  READER_BOX_MIN_ROWS,
  READER_BYTES_PER_ROW,
  READER_MAP_MIN_ROWS,
  READER_OVERSCAN_ROWS,
  READER_PHONE_BYTES_PER_ROW,
  readerBoxRows,
  readerHexGapCh,
  readerKeyStep,
  readerRowCh,
  readerRowWindow,
  readerShowsMap,
} from '../../src/derives/cellDataReader.derive';

const EIGHT = READER_PHONE_BYTES_PER_ROW;
const ROW_PX = 17.25;

describe('the reader\'s row, as a parameter', () => {
  it('is sixteen on a card and eight on a phone', () => {
    expect(READER_BYTES_PER_ROW).toBe(16);
    expect(READER_PHONE_BYTES_PER_ROW).toBe(8);
  });

  it('derives a row\'s width from what it holds: 73 ch at sixteen, 40 at eight', () => {
    expect(readerRowCh()).toBe(73);
    expect(readerRowCh(16)).toBe(73);
    // 5 offset + 2 + (8 × 2 hex + 7 gaps, one group so no group gap) + 2 + 8.
    expect(readerRowCh(EIGHT)).toBe(40);
    expect(readerRowCh(24)).toBe(5 + 2 + (48 + 23 + 2) + 2 + 24);
  });

  it('gaps the hex cells as a dump does: a group gap every eight, none after the last', () => {
    const sixteen = Array.from({ length: 16 }, (_, column) => readerHexGapCh(column, 16));
    expect(sixteen).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 0]);
    const eight = Array.from({ length: 8 }, (_, column) => readerHexGapCh(column, EIGHT));
    expect(eight).toEqual([1, 1, 1, 1, 1, 1, 1, 0]);
    // The sum of the row's parts is the width it declares.
    for (const row of [8, 16]) {
      const gaps = Array.from({ length: row }, (_, column) => readerHexGapCh(column, row))
        .reduce((total, gap) => total + gap, 0);
      expect(5 + 2 + row * 2 + gaps + 2 + row).toBe(readerRowCh(row));
    }
  });

  it('counts an 89-byte Spore as twelve rows at eight, and windows them the same way', () => {
    const window = readerRowWindow(0, ROW_PX, 89, 4, READER_OVERSCAN_ROWS, EIGHT);
    expect(window.rowCount).toBe(12);
    expect(window.firstRow).toBe(0);
    expect(window.lastRow).toBe(12);
    // Half-way down a 37 KB payload: the same window rule, twice the rows.
    const deep = readerRowWindow(2_000 * ROW_PX, ROW_PX, 37_314, 4, READER_OVERSCAN_ROWS, EIGHT);
    expect(deep.rowCount).toBe(Math.ceil(37_314 / 8));
    expect(deep.firstRow).toBe(2_000 - READER_OVERSCAN_ROWS);
    expect(deep.lastRow - deep.firstRow).toBe(4 + 2 * READER_OVERSCAN_ROWS);
  });

  it('leaves the card\'s windows exactly as they were', () => {
    for (const bytes of [0, 1, 16, 17, 89, 256, 257, 37_314]) {
      for (const top of [0, 13.5, 400, 10_000]) {
        expect(readerRowWindow(top, 13.5, bytes, 24, READER_OVERSCAN_ROWS, 16))
          .toEqual(readerRowWindow(top, 13.5, bytes, 24, READER_OVERSCAN_ROWS));
      }
      for (const box of [2, 6, 24]) {
        expect(readerShowsMap(bytes, box, 16)).toBe(readerShowsMap(bytes, box));
        expect(readerBoxRows(bytes, box, undefined, 16)).toBe(readerBoxRows(bytes, box));
      }
    }
  });

  it('steps a caret a row at a time, and a page a box at a time, at eight', () => {
    expect(readerKeyStep('ArrowDown', 4, EIGHT)).toBe(8);
    expect(readerKeyStep('ArrowUp', 4, EIGHT)).toBe(-8);
    expect(readerKeyStep('PageDown', 4, EIGHT)).toBe(32);
    expect(readerKeyStep('ArrowRight', 4, EIGHT)).toBe(1);
    expect(readerKeyStep('ArrowDown', 4)).toBe(16);
  });

  it('stands a phone\'s box in the page\'s room at eight', () => {
    expect(readerBoxRows(89, 4, READER_BOX_MIN_ROWS, EIGHT)).toBe(4);
    expect(readerBoxRows(16, 4, READER_BOX_MIN_ROWS, EIGHT)).toBe(2);
    expect(readerBoxRows(24, 7, READER_BOX_MIN_ROWS, EIGHT)).toBe(3);
  });

  it('keeps the map\'s drawing a fact about the payload, and its scrollbar a fact about the box', () => {
    // 89 bytes in four rows of eight: twelve rows, so the box scrolls — the
    // map stands, as the scrollbar (D-5).
    expect(readerShowsMap(89, 4, EIGHT)).toBe(true);
    // 32 bytes fit four rows: nothing scrolls, and 32 bytes draw nothing.
    expect(readerShowsMap(32, 4, EIGHT)).toBe(false);
    // The drawing's threshold does not halve with the row: 256 bytes is where
    // bands stop being told apart, at either width.
    const threshold = READER_MAP_MIN_ROWS * READER_BYTES_PER_ROW;
    expect(readerShowsMap(threshold, 64, EIGHT)).toBe(false);
    expect(readerShowsMap(threshold + 1, 64, EIGHT)).toBe(true);
  });
});
