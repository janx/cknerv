// A PHONE'S TWO INSTRUMENTS (T12, D-9): with a phone presentation the dossier
// registers the braid at its compact measure and one reading plate in the
// register's slot — no reader, no trace plate — and the reading plate's
// height is the stage's, not its content's. Without one, every plate is what
// it was, measure included, on the same reused channel.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cell } from '@cknerv/types';

vi.mock('../../../src/components/hud/CellNucleusPortrait', () => ({
  default: () => <div data-testid="cell-nucleus-portrait" />,
}));

import CellDetailPanel from '../../../src/components/hud/CellDetailPanel';
import {
  CONSTELLATION_WIDTH,
  createCellConstellationHandles,
} from '../../../src/components/hud/cellConstellationFrame';
import type { ConstellationSlot } from '../../../src/derives/cellConstellation.derive';

afterEach(() => cleanup());

/** A Cell that holds bytes, so a desktop opens SCAN·02 for it. */
const cell: Cell = {
  id: 4242, born_at_ms: 0, death_at_ms: null, birth_block: 16204800,
  tag: 'wallet', pos_seed: [0, 0, 0],
  out_point: { tx_hash: '0x' + 'ab'.repeat(32), index: 2 },
  capacity: 12300000000, data_hex: '0xdeadbeefcafe1234567890',
  data_bytes: 11,
  content_hash: '0x' + '11'.repeat(32), lock_kind: 'omnilock', asset_kind: 'xudt',
  lock_shape_seed: [1, 2], type_shape_seed: null, data_shape_seed: [3, 4],
  lock_script: { code_hash: `0x${'7c'.repeat(32)}`, hash_type: 'type' },
};

const PHONE = { specimenWidth: 158, readingWidth: 377, chipMaxWidth: 377 };

const slotsOf = (container: HTMLElement) => Array.from(
  container.querySelectorAll<HTMLElement>('[data-cell-constellation-panel]'),
).map((plate) => plate.dataset.cellConstellationPanel);

describe('CellDetailPanel on a phone (T12)', () => {
  it('stands two instruments, the braid and the reading plate, and grows two leaders', () => {
    const handles = createCellConstellationHandles();
    const onSlotsChange = vi.fn<(slots: readonly ConstellationSlot[]) => void>();
    const { container } = render(
      <CellDetailPanel cell={cell} handles={handles} phone={PHONE} onSlotsChange={onSlotsChange} onClose={() => {}} />,
    );
    expect(slotsOf(container)).toEqual(['analysis', 'specimen']);
    expect(onSlotsChange).toHaveBeenLastCalledWith(['analysis', 'specimen']);
    expect(handles.panels.reader.present).toBe(false);
    expect(handles.panels.trace.present).toBe(false);
  });

  it('hands each plate its phone measure, and the reading plate no height of its own', () => {
    const handles = createCellConstellationHandles();
    const { container } = render(
      <CellDetailPanel cell={cell} handles={handles} phone={PHONE} onClose={() => {}} />,
    );
    expect(handles.panels.specimen.width).toBe(158);
    expect(handles.panels.analysis.width).toBe(377);
    // The stage writes it (`phoneReadingPlateHeight`); the content measures
    // nothing into it — a content-sized plate would read head + body + 2.
    expect(handles.panels.analysis.height).toBe(0);
    expect(handles.panels.analysis.present).toBe(true);
    // …and what does not fit scrolls inside it, plainly (O-16).
    const scroller = container.querySelector<HTMLElement>('[data-cell-panel-scroller="analysis"]')!;
    expect(scroller.style.overflowY).toBe('auto');
    expect(scroller.style.overflowX).toBe('hidden');
  });

  it('keeps the braid\'s head inside its compact measure: the mark, not the words', () => {
    const { container } = render(<CellDetailPanel cell={cell} phone={PHONE} onClose={() => {}} />);
    const affordance = container.querySelector<HTMLElement>('[data-cell-scan-drag-affordance]')!;
    expect(affordance.textContent).not.toContain('DRAG TO ORBIT');
    expect(affordance.getAttribute('title')).toBe('Drag the specimen square to orbit it');
    // The plate's own close control stays in its head.
    expect(container.querySelector('[data-cell-panel-head="specimen"] button[aria-label="close"]')).not.toBeNull();
  });

  it('gives every measure back when the page stops being a phone, on the same channel', () => {
    const handles = createCellConstellationHandles();
    const { container, rerender } = render(
      <CellDetailPanel cell={cell} handles={handles} phone={PHONE} onClose={() => {}} />,
    );
    rerender(<CellDetailPanel cell={cell} handles={handles} onClose={() => {}} />);
    expect(slotsOf(container)).toEqual(['analysis', 'specimen', 'reader']);
    expect(handles.panels.specimen.width).toBe(CONSTELLATION_WIDTH.specimen);
    expect(handles.panels.analysis.width).toBe(CONSTELLATION_WIDTH.analysis);
    // Content-sized again: the register measures itself into the walk.
    expect(handles.panels.analysis.height).toBeGreaterThan(0);
    expect(container.querySelector<HTMLElement>('[data-cell-panel-scroller="analysis"]')!.style.overflowY).toBe('');
    expect(container.querySelector('[data-cell-scan-drag-affordance]')!.textContent).toContain('DRAG TO ORBIT');
  });
});
