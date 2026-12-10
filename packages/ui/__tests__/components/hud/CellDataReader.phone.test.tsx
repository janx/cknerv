// CKBYTES · SCAN·02 on a PHONE's BYTES page. The card's reader is pinned in
// `CellDataReader.test.tsx` and stays exactly as it is; this file pins only
// what a phone changes: nothing under the `section` rung, the foot line folded
// into a 44 px head beside a 44 px COPY, and a box that is the page's room
// rather than the card's six-row floor.
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import CellDataReader, {
  readerDumpWidth,
  READER_PHONE_FALLBACK_ROWS,
  READER_PHONE_HEAD_PX,
  READER_PHONE_ROW_HEIGHT_PX,
  READER_ROW_HEIGHT_PX,
  readerPhoneRoomRows,
} from '../../../src/components/hud/CellDataReader';
import {
  READER_BOX_MIN_ROWS,
  READER_MIN_VISIBLE_ROWS,
  readerBoxRows,
} from '../../../src/derives/cellDataReader.derive';
import { HUD_CONTROL_FILTER_TRANSITION, HUD_TYPE } from '../../../src/components/hud/hudTheme';
import { platePageHeightPx } from '../../../src/components/hud/PlatePages';

afterEach(() => { cleanup(); });

const READER_SOURCE = readFileSync(resolve(process.cwd(), 'src/components/hud/CellDataReader.tsx'), 'utf8');

function bytesOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index += 1) bytes[index] = (index * 7 + 3) & 0xff;
  return bytes;
}

function phoneReader(size: number, visibleRows: number) {
  const bytes = bytesOf(size);
  return render(
    <CellDataReader
      phone
      segments={[]}
      bytes={bytes}
      heldBytes={bytes.length}
      totalBytes={bytes.length}
      phase="held"
      message={null}
      dataHash={null}
      live={null}
      visibleRows={visibleRows}
      focus={null}
      onFocusChange={vi.fn()}
    />,
  );
}

describe('CellDataReader on a phone (T13)', () => {
  it('reads the dump at the value rung, a row a hand can count on', () => {
    expect(READER_PHONE_ROW_HEIGHT_PX).toBe(HUD_TYPE.value * 1.5);
    expect(READER_ROW_HEIGHT_PX).toBe(HUD_TYPE.label * 1.5);
    const { container } = phoneReader(192, 4);
    const dump = container.querySelector<HTMLElement>('[data-cell-data-reader-dump]')!;
    expect(dump.style.fontSize).toBe(`${HUD_TYPE.value}px`);
    const row = container.querySelector<HTMLElement>('[data-cell-data-reader-row="1"]')!;
    expect(row.style.top).toBe(`${READER_PHONE_ROW_HEIGHT_PX}px`);
  });

  it('folds the foot line into one 44 px head beside a 44 px COPY, and draws no line under the dump', () => {
    const { container } = phoneReader(192, 4);
    const head = container.querySelector<HTMLElement>('[data-cell-data-reader-head="phone"]')!;
    expect(head.style.height).toBe(`${READER_PHONE_HEAD_PX}px`);
    const foot = container.querySelectorAll<HTMLElement>('[data-cell-data-reader-foot]');
    expect(foot).toHaveLength(1);
    expect(head.contains(foot[0])).toBe(true);
    expect(foot[0].style.fontSize).toBe(`${HUD_TYPE.section}px`);
    expect(foot[0].textContent).toBe('192 B · COMPLETE · HELD');
    const copy = container.querySelector<HTMLElement>('[data-cell-data-reader-copy]')!;
    expect(head.contains(copy)).toBe(true);
    expect(copy.style.height).toBe('44px');
    expect(copy.style.minWidth).toBe('44px');
    expect((copy.firstElementChild as HTMLElement).style.fontSize).toBe(`${HUD_TYPE.section}px`);
  });

  it('puts the phone\'s COPY reach on the control class, its press ease beside the reveal', () => {
    const { container } = phoneReader(192, 4);
    const copy = container.querySelector<HTMLElement>('[data-cell-data-reader-copy]')!;
    expect(copy.classList.contains('cknerv-hud-control-button')).toBe(true);
    expect(copy.style.transition).toContain(HUD_CONTROL_FILTER_TRANSITION);
  });

  it('says what a tapped byte holds on that same head line', () => {
    const { container } = phoneReader(192, 4);
    fireEvent.click(container.querySelector('[data-cell-data-reader-byte="16"]')!);
    const foot = container.querySelector<HTMLElement>('[data-cell-data-reader-foot]')!;
    expect(foot.getAttribute('data-cell-data-reader-foot-mode')).toBe('selection');
    expect(foot.textContent).toMatch(/^0x00010 \+1 B · LE /);
  });

  it('stands a box the page can hold, not the card\'s six-row floor', () => {
    const { container } = phoneReader(192, 4);
    const dump = container.querySelector<HTMLElement>('[data-cell-data-reader-dump]')!;
    expect(dump.style.height).toBe(`${4 * READER_PHONE_ROW_HEIGHT_PX}px`);
    // The card's floor is untouched: handed a room of four, it still stands six.
    expect(readerBoxRows(192, 4)).toBe(READER_MIN_VISIBLE_ROWS);
    expect(readerBoxRows(192, 4, READER_BOX_MIN_ROWS)).toBe(4);
    expect(readerBoxRows(16, 4, READER_BOX_MIN_ROWS)).toBe(READER_BOX_MIN_ROWS);
  });

  it.each([
    ['portrait', 171, 4],
    ['on its side', 219, 7],
  ])('fits the BYTES page %s: head, box and borders inside the room', (_, plate, rows) => {
    const page = platePageHeightPx(plate);
    expect(readerPhoneRoomRows(page)).toBe(rows);
    expect(READER_PHONE_HEAD_PX + rows * READER_PHONE_ROW_HEIGHT_PX + 2).toBeLessThanOrEqual(page);
    expect(READER_PHONE_HEAD_PX + (rows + 1) * READER_PHONE_ROW_HEIGHT_PX + 2).toBeGreaterThan(page);
  });

  it('takes the portrait page\'s rows before the page has been measured', () => {
    expect(readerPhoneRoomRows(0)).toBe(READER_PHONE_FALLBACK_ROWS);
    expect(readerPhoneRoomRows(Number.NaN)).toBe(READER_PHONE_FALLBACK_ROWS);
    expect(readerPhoneRoomRows(platePageHeightPx(171))).toBe(READER_PHONE_FALLBACK_ROWS);
    expect(readerPhoneRoomRows(50)).toBe(READER_BOX_MIN_ROWS);
  });
});

describe('CellDataReader at eight bytes a row (T14)', () => {
  function eightReader(size: number, visibleRows = 4) {
    const bytes = bytesOf(size);
    return render(
      <CellDataReader
        phone
        bytesPerRow={8}
        segments={[]}
        bytes={bytes}
        heldBytes={bytes.length}
        totalBytes={bytes.length}
        phase="held"
        message={null}
        dataHash={null}
        live={null}
        visibleRows={visibleRows}
        focus={null}
        onFocusChange={vi.fn()}
      />,
    );
  }

  it('draws eight bytes and eight characters a row, at offsets that count in eights', () => {
    const { container } = eightReader(89);
    const row = (index: number) => container.querySelector<HTMLElement>(`[data-cell-data-reader-row="${index}"]`)!;
    expect(row(0).querySelectorAll('[data-cell-data-reader-byte]')).toHaveLength(8);
    expect(row(0).querySelectorAll('[data-cell-data-reader-char]')).toHaveLength(8);
    expect(row(1).firstElementChild?.textContent).toBe('00008');
    expect(row(2).firstElementChild?.textContent).toBe('00010');
    // 89 bytes: the last row holds one byte and keeps its seven empty columns.
    expect(container.querySelector('[data-cell-data-reader]')?.getAttribute('data-cell-data-reader-rows')).toBe('12');
    expect(row(11).querySelectorAll('[data-cell-data-reader-byte]')).toHaveLength(1);
  });

  it('derives the dump\'s width from the row: 40 ch and its gutter', () => {
    // jsdom does not keep a `calc()` it cannot resolve, so the width is read
    // where it is written: the one function the dump's style calls.
    expect(readerDumpWidth(8)).toBe('calc(40ch + 8px)');
    expect(readerDumpWidth()).toBe('calc(73ch + 8px)');
    expect(READER_SOURCE).toContain('width: readerDumpWidth(bytesPerRow),');
    const { container } = eightReader(89);
    const dump = container.querySelector<HTMLElement>('[data-cell-data-reader-dump]')!;
    expect(dump.getAttribute('aria-label')).toBe('Cell output data, 8 bytes to a row');
  });

  it('has no group gap inside a row of eight, and none after its last byte', () => {
    const { container } = eightReader(16);
    const cells = Array.from(container.querySelectorAll<HTMLElement>('[data-cell-data-reader-row="0"] [data-cell-data-reader-byte]'));
    expect(cells.map((cell) => cell.style.marginRight)).toEqual(['1ch', '1ch', '1ch', '1ch', '1ch', '1ch', '1ch', '0px']);
  });

  it('moves the caret a row of eight at a time', () => {
    const { container } = eightReader(89);
    const dump = container.querySelector<HTMLElement>('[data-cell-data-reader-dump]')!;
    fireEvent.click(container.querySelector('[data-cell-data-reader-byte="3"]')!);
    fireEvent.keyDown(dump, { key: 'ArrowDown' });
    expect(container.querySelector('[data-cell-data-reader]')?.getAttribute('data-cell-data-reader-selection')).toBe('11:12');
  });

  it('keeps the byte map as the scrollbar of a dump that scrolls (D-5)', () => {
    expect(eightReader(89).container.querySelector('[data-cell-data-reader-map]')).not.toBeNull();
    cleanup();
    expect(eightReader(32).container.querySelector('[data-cell-data-reader-map]')).toBeNull();
  });
});
