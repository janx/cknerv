// CKBYTES · SCAN·02 on a PHONE's BYTES page. The card's reader is pinned in
// `CellDataReader.test.tsx` and stays exactly as it is; this file pins only
// what a phone changes: nothing under the `section` rung, the foot line folded
// into a 44 px head beside a 44 px COPY, and a box that is the page's room
// rather than the card's six-row floor.
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CellDataReader, {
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
import { HUD_TYPE } from '../../../src/components/hud/hudTheme';
import { platePageHeightPx } from '../../../src/components/hud/PlatePages';

afterEach(() => { cleanup(); });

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
