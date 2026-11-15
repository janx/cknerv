import { describe, expect, it } from 'vitest';
import type { Cell, CellDelta, CellGalaxySnapshot } from '@cknerv/types';
import { applyRevisionedCellDeltas, fromCellsSnapshot } from '@cknerv/cache';
import {
  blockHighlightIds,
  collectCellFlashCandidates,
  markCellFlashDirty,
  mergeCellFlashRanges,
  writeActiveCellFlashIndices,
  writeActiveCellFlashIndicesFromCandidates,
  writeDirtyCellFlashSlots,
} from '../../src/components/cellFlash';
import {
  createCellRenderSetState,
  resolveStagedCell,
  syncCellRenderSet,
} from '../../src/geometry/cellRenderSet';
import {
  createCellSlotState,
  syncCellSlots,
} from '../../src/geometry/cellSlotAssignment';

function cell(id: number, overrides: Partial<Cell> = {}): Cell {
  return {
    id,
    born_at_ms: 0,
    death_at_ms: null,
    birth_block: 1,
    tag: null,
    pos_seed: [id, 0, 0],
    out_point: { tx_hash: `0x${id}`, index: 0 },
    capacity: 0,
    data_hex: '0x',
    data_bytes: 0,
    content_hash: `0x${'00'.repeat(32)}`,
    lock_shape_seed: [1, 2],
    type_shape_seed: null,
    data_shape_seed: [3, 4],
    ...overrides,
  };
}

/** A link as the flash reads it. */
const link = (atMs: number, from: number[], to: number[]) => ({
  at_ms: atMs,
  from_ids: from,
  to_ids: to,
});

const all = () => true;
const none = () => false;
const only = (...ids: number[]) => (id: number) => ids.includes(id);

describe('which Cells a block write flashes', () => {
  it('stamps a transaction cut at the pulse frame as deferred, and the staged resident as drawn', () => {
    // The connect snapshot stages 1 and 2; an earlier block left 5 in `cells`
    // without staging it (the activity quota keeps most of a big sweep off the
    // stage). Then one block, cut where the client's animation-frame batch
    // cut it: the stream sends one message per delta, the pulse first and
    // each transaction's staging display delta last, so the pulse frame holds
    // transaction A whole — 77, a cell older than the session that A SPENDS,
    // staged with its record in `displayResidents` — and transaction B's birth
    // and link, while the display delta that stages B's output 901 is still
    // on the wire.
    const snapshot: CellGalaxySnapshot = {
      cells: [cell(1), cell(2)],
      last_pulse_at_ms: 0,
      display: {
        budget: { cells: 12_000, nerve_edges: 8_000 },
        members: [1, 2],
        residents: [],
        provenance: { mode: 'canonical', source: null, as_of: null, updated_at_ms: 0 },
      },
    };
    const linkDelta = (tx: string, from: number[], to: number[]): CellDelta => ({
      type: 'link',
      tx_hash: tx,
      block: 10,
      from_ids: from,
      to_ids: to,
      endpoint_anchors: [],
      parents: [],
      tag: null,
      at_ms: 5_000,
    });
    const earlier: CellDelta[] = [{ type: 'birth', cell: cell(5) }];
    const pulseFrame: CellDelta[] = [
      { type: 'pulse', at_ms: 5_000, producer_key: null },
      { type: 'death', id: 77, at_ms: 5_000 },
      { type: 'birth', cell: cell(900) },
      linkDelta('0xa', [5, 77], [900]),
      {
        type: 'display',
        enter_ids: [77, 900],
        enter_cells: [cell(77, { death_at_ms: 5_000 }), cell(900)],
        exit_ids: [],
      },
      { type: 'birth', cell: cell(901) },
      linkDelta('0xb', [], [901]),
    ];
    const nextFrame: CellDelta[] = [{
      type: 'display', enter_ids: [901], enter_cells: [cell(901)], exit_ids: [],
    }];
    const batch = (deltas: CellDelta[], revision: number) =>
      deltas.map((delta) => ({ revision, delta }));
    const before = applyRevisionedCellDeltas(
      fromCellsSnapshot(1, snapshot),
      batch(earlier, 2),
    );
    const atPulse = applyRevisionedCellDeltas(before, batch(pulseFrame, 3));
    expect(atPulse.lastPulseAtMs).toBe(5_000);
    expect(atPulse.cells.has(77)).toBe(false);
    expect(atPulse.displayResidents.has(77)).toBe(true);
    expect(atPulse.cells.has(901)).toBe(true);
    expect(atPulse.displayMembers.has(901)).toBe(false);

    // What the galaxy draws, through the same modules the frame runs, and
    // what either cache home holds a record of.
    const render = createCellRenderSetState();
    const slots = createCellSlotState();
    const drawnIn = (cache: typeof atPulse) => {
      syncCellSlots(slots, syncCellRenderSet(render, cache, 12_000).cells);
      const count = slots.cells.length;
      return (id: number) => {
        const slot = slots.slotOf.get(id);
        return slot !== undefined && slot >= 0 && slot < count;
      };
    };
    const knownIn = (cache: typeof atPulse) => (id: number) =>
      resolveStagedCell(cache, id) !== undefined;

    // A cap of two: the resident and the newborn are the drawn flashes. 5 and
    // 901 have records and no slot — deferred, charged to their own limit,
    // and 5 coming first in the block takes nothing from the drawn two.
    expect(blockHighlightIds(
      atPulse.pulseLinks, 0, drawnIn(atPulse), knownIn(atPulse), 2,
    )).toEqual({ drawn: [77, 900], deferred: [5, 901] });

    // The next batch stages 901: it now has a slot, so the stamp it was given
    // draws (`writeCellBuffers` reads it into that slot). 5 never does.
    const isDrawnNext = drawnIn(applyRevisionedCellDeltas(atPulse, batch(nextFrame, 4)));
    expect(isDrawnNext(901)).toBe(true);
    expect(isDrawnNext(5)).toBe(false);
  });

  it('gives a known, undrawn id no place of the drawn cap', () => {
    expect(blockHighlightIds(
      [link(10, [1, 2], [3, 4])],
      10,
      only(3, 4),
      all,
      2,
    )).toEqual({ drawn: [3, 4], deferred: [1, 2] });
  });

  it('holds each kind to its own limit, and never moves a drawn id into the deferred one', () => {
    const links = [link(10, [1, 2, 3], [4, 5, 6])];
    expect(blockHighlightIds(links, 10, none, all, 2))
      .toEqual({ drawn: [], deferred: [1, 2] });
    expect(blockHighlightIds(links, 10, all, all, 2))
      .toEqual({ drawn: [1, 2], deferred: [] });
    // Drawn past its cap is still drawn: it is not stamped as deferred.
    expect(blockHighlightIds(links, 10, only(1, 2, 3, 4), all, 2))
      .toEqual({ drawn: [1, 2], deferred: [5, 6] });
  });

  it('stamps nothing for an id in neither cache home', () => {
    expect(blockHighlightIds([link(10, [1, 2], [3])], 10, none, none, 8))
      .toEqual({ drawn: [], deferred: [] });
  });

  it('stops at the cap, in link order, inputs before outputs', () => {
    const links = [link(10, [1, 2], [3]), link(11, [4], [5, 6])];
    expect(blockHighlightIds(links, 10, all, none, 4))
      .toEqual({ drawn: [1, 2, 3, 4], deferred: [] });
    expect(blockHighlightIds(links, 10, all, all, 0))
      .toEqual({ drawn: [], deferred: [] });
  });

  it('counts an id the block touches twice once, across both kinds', () => {
    // A tx spends an output an earlier tx of the same block created.
    const links = [link(10, [1], [2]), link(10, [2], [3]), link(11, [3, 1], [4])];
    expect(blockHighlightIds(links, 10, all, none, 3))
      .toEqual({ drawn: [1, 2, 3], deferred: [] });
    expect(blockHighlightIds(links, 10, only(1, 3), all, 8))
      .toEqual({ drawn: [1, 3], deferred: [2, 4] });
  });

  it('reads only the links stamped since the last block', () => {
    const links = [link(9, [1], [2]), link(10, [3], [4])];
    expect(blockHighlightIds(links, 10, only(3), all, 8))
      .toEqual({ drawn: [3], deferred: [4] });
  });
});

describe('cell flash dirty journal', () => {
  it('publishes one id to the exact journal and compatibility gate', () => {
    const dirtyRef = { current: false };
    const dirtyIdsRef = { current: new Set<number>() };

    markCellFlashDirty(42, dirtyRef, dirtyIdsRef);
    markCellFlashDirty(42, dirtyRef, dirtyIdsRef);

    expect(dirtyRef.current).toBe(true);
    expect([...dirtyIdsRef.current]).toEqual([42]);
  });

  it('writes only visible dirty slots and coalesces adjacent indices', () => {
    const flashArray = new Float32Array(8).fill(-7);
    const ranges = writeDirtyCellFlashSlots(
      new Set([20, 40, 30, 999]),
      new Map([[10, 0], [20, 1], [30, 2], [40, 5]]),
      6,
      new Map([[20, 2.5], [30, 3.5], [40, 4.5], [999, 9.5]]),
      flashArray,
    );

    expect(ranges).toEqual([
      { start: 1, count: 2 },
      { start: 5, count: 1 },
    ]);
    expect([...flashArray]).toEqual([-7, 2.5, 3.5, -7, -7, 4.5, -7, -7]);
  });

  it('writes the no-flash sentinel when a dirty map entry was removed', () => {
    const flashArray = new Float32Array([9]);

    expect(writeDirtyCellFlashSlots(
      new Set([10]),
      new Map([[10, 0]]),
      1,
      new Map(),
      flashArray,
    )).toEqual([{ start: 0, count: 1 }]);
    expect(flashArray[0]).toBe(-1e9);
  });

  it('merges overlapping static and flash-only GPU ranges', () => {
    expect(mergeCellFlashRanges(
      [{ start: 1, count: 3 }, { start: 8, count: 2 }],
      [{ start: 3, count: 3 }, { start: 7, count: 1 }],
      9,
    )).toEqual([
      { start: 1, count: 5 },
      { start: 7, count: 2 },
    ]);
  });

  it('indexes only slots inside the exact half-open flash interval', () => {
    const indices = new Uint16Array(8);
    const write = writeActiveCellFlashIndices(
      new Float32Array([9.5, 9.75, 10, 10.1, -1e9]),
      5,
      10,
      0.5,
      indices,
      0,
    );

    // Age 0.5 is complete; age 0 and the two younger positive ages are live.
    expect(write).toEqual({ count: 2, changed: true });
    expect([...indices.slice(0, write.count)]).toEqual([1, 2]);
  });

  it('reports index identity changes independently from draw-count changes', () => {
    const indices = new Uint16Array([1, 2, 0, 0]);

    expect(writeActiveCellFlashIndices(
      new Float32Array([-1e9, 9.8, 9.7]),
      3,
      10,
      0.5,
      indices,
      2,
    )).toEqual({ count: 2, changed: false });

    expect(writeActiveCellFlashIndices(
      new Float32Array([9.8, -1e9, 9.7]),
      3,
      10,
      0.5,
      indices,
      2,
    )).toEqual({ count: 2, changed: true });
    expect([...indices.slice(0, 2)]).toEqual([0, 2]);
  });
});

describe('candidate-driven flash index', () => {
  it('collect admits open and future windows, rejects closed and sentinel slots', () => {
    const candidates = new Set<number>();
    collectCellFlashCandidates(
      [{ start: 0, count: 5 }],
      new Float32Array([9.8, 12, 9.5, -1e9, 20]),
      4, // slot 4 is beyond the visible prefix
      10,
      0.5,
      candidates,
    );
    // open (9.8) + future (12); closed-exactly-at-duration (9.5) and the
    // no-flash sentinel stay out; slot 4 is out of range.
    expect([...candidates].sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it('emits byte-identically to the full scan across a multi-step scenario', () => {
    const flashArray = new Float32Array([9.9, 12, 9.6, -1e9, 9.85, 30, 9.95, -1e9]);
    const candidates = new Set<number>();
    collectCellFlashCandidates(
      [{ start: 0, count: 8 }], flashArray, 8, 10, 0.5, candidates,
    );
    const scratch: number[] = [];
    const steps: Array<{ now: number; visible: number }> = [
      { now: 10, visible: 8 },     // slots 0,4,6 live
      { now: 10.2, visible: 8 },   // 0 expired at 10.4? no: 9.9+0.5=10.4 → still live
      { now: 10.5, visible: 8 },   // 0,4,6 expired; none live (future 12/30 parked)
      { now: 12.1, visible: 8 },   // slot 1's window open
      { now: 12.2, visible: 1 },   // draw prefix shrank below slot 1 → parked
      { now: 12.3, visible: 8 },   // grew back → emitted again
      { now: 12.6, visible: 8 },   // slot 1 expired
    ];
    let prevA = 0;
    let prevB = 0;
    for (const step of steps) {
      const a = new Uint16Array(8);
      const b = new Uint16Array(8);
      const scan = writeActiveCellFlashIndices(
        flashArray, step.visible, step.now, 0.5, a, prevA,
      );
      const event = writeActiveCellFlashIndicesFromCandidates(
        candidates, flashArray, step.visible, step.now, 0.5, b, prevB, scratch,
      );
      expect(event.count).toBe(scan.count);
      expect(event.changed).toBe(scan.changed);
      expect([...b.slice(0, event.count)]).toEqual([...a.slice(0, scan.count)]);
      prevA = scan.count;
      prevB = event.count;
    }
    // Lazy expiry retired every closed window; only the far-future slot stays.
    expect([...candidates]).toEqual([5]);
  });

  it('a dirty rewrite re-admits an expired slot', () => {
    const flashArray = new Float32Array([-1e9, -1e9]);
    const candidates = new Set<number>();
    writeDirtyCellFlashSlots(
      new Set([20]),
      new Map([[20, 1]]),
      2,
      new Map([[20, 50]]),
      flashArray,
      candidates,
    );
    expect([...candidates]).toEqual([1]);
    const indices = new Uint16Array(4);
    const write = writeActiveCellFlashIndicesFromCandidates(
      candidates, flashArray, 2, 50.1, 0.5, indices, 0, [],
    );
    expect(write).toEqual({ count: 1, changed: true });
    expect(indices[0]).toBe(1);
  });

  it('an empty candidate set is the zero-cost resting state', () => {
    const write = writeActiveCellFlashIndicesFromCandidates(
      new Set(),
      new Float32Array([9.9]),
      1,
      10,
      0.5,
      new Uint16Array(4),
      3,
      [],
    );
    expect(write).toEqual({ count: 0, changed: true }); // draw count drops 3 → 0
  });
});
