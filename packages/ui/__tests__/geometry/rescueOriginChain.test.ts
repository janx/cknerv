// The rescue is the planner's largest grain: one dark block fires a dst-rooted
// BFS that reaches the whole 12,000-Cell stage, and every node it reaches was
// costing two `cells` hash lookups and two closure calls (L2-2). The walk now
// scores out of the scratch's own typed arrays instead — but the rescue is the
// only light a dark block gets, so the node it picks may not move.
//
// This file is that proof, over the forty dark blocks lane L2 timed, against a
// golden written from the code BEFORE the typed walk landed.
import { describe, expect, it } from 'vitest';
import type { Cell } from '@cknerv/types';
import golden from '../fixtures/rescueOriginChain.json';
import { rescueStage, type RescueStageCell } from '../helpers/rescueStage';
import {
  anchorProximity,
  anchorProximityScore,
  createRouteScratch,
  rescueOrigin,
  RESCUE_MIN_HOPS,
  rimEntry,
  rimEntryScore,
  type RescueScoreSpec,
  type RouteScratch,
} from '../../src/geometry/pathRouter';
import {
  STAGED_CELL_MAP_JOURNAL_CAP,
  syncCellRenderMap,
  type CellRenderMapState,
} from '../../src/geometry/cellRenderSet';

function fnv(parts: string[]): string {
  let low = 0x811c9dc5;
  let high = 0x01000193;
  for (const part of parts) {
    for (let i = 0; i < part.length; i += 1) {
      const code = part.charCodeAt(i);
      low = Math.imul(low ^ code, 0x01000193) >>> 0;
      high = Math.imul(high ^ code, 0x85ebca6b) >>> 0;
    }
  }
  return `${low.toString(16).padStart(8, '0')}${high.toString(16).padStart(8, '0')}`;
}

/** Counts what a search asks the publish for, which is the whole point: the
 *  walk used to ask twice per visited node and now asks once per node per
 *  publish, then never again. */
class CountingCells extends Map<number, RescueStageCell> {
  gets = 0;
  hass = 0;
  override get(id: number): RescueStageCell | undefined {
    this.gets += 1;
    return super.get(id);
  }
  override has(id: number): boolean {
    this.hass += 1;
    return super.has(id);
  }
}

describe('the rescue over forty dark blocks of the bench stage', () => {
  it('is built on the stage the golden was written from', () => {
    const stage = rescueStage();
    expect({
      size: stage.cells.size,
      nodes: stage.graph.adjacency.size,
      edges: stage.graph.edges.length,
      digest: fnv([...stage.cells.values()].map((c) =>
        `${c.id}:${Math.round(c.pos_seed[0] * 1e6)},`
        + `${Math.round(c.pos_seed[1] * 1e6)},${Math.round(c.pos_seed[2] * 1e6)};`)),
    }).toEqual(golden.stage);
  });

  it('picks the origins the closure-scored walk picked, block for block', () => {
    const stage = rescueStage();
    const scratch = createRouteScratch();
    const rows = stage.blocks.map((block) => {
      const spec: RescueScoreSpec = block.anchor
        ? anchorProximity(block.cells, block.anchor)
        : rimEntry(block.cells, block.dst);
      const path = rescueOrigin(stage.graph, block.dst, spec, { scratch });
      // The score is recomputed through the CLOSURE the spec replaced: the
      // chosen node has to be the argmax under the arithmetic as it was
      // written, not merely under the arithmetic as it is now spelled.
      const score = block.anchor
        ? anchorProximityScore(block.cells, block.anchor)
        : rimEntryScore(block.cells, block.dst);
      return {
        index: block.index,
        kind: block.kind,
        dst: block.dst,
        origin: path ? path[0] : null,
        hops: path ? path.length - 1 : 0,
        pathDigest: fnv(path ? path.map((id) => `${id};`) : ['null']),
        bestScore: path ? Number(score(path[0]).toPrecision(12)) : null,
      };
    });
    expect(rows).toEqual(golden.blocks);
  });

  it('leaves the general form, which any score can still use, answering the same', () => {
    const stage = rescueStage();
    const scratch = createRouteScratch();
    const rows = stage.blocks.map((block) => {
      const score = block.anchor
        ? anchorProximityScore(block.cells, block.anchor)
        : rimEntryScore(block.cells, block.dst);
      const path = rescueOrigin(stage.graph, block.dst, score, {
        valid: (id) => block.cells.has(id),
        scratch,
      });
      return {
        index: block.index,
        origin: path ? path[0] : null,
        hops: path ? path.length - 1 : 0,
      };
    });
    expect(rows).toEqual(golden.blocks.map((b) => ({
      index: b.index,
      origin: b.origin,
      hops: b.hops,
    })));
  });

  it('asks the publish once per node it reaches, and the next attempt asks nothing', () => {
    const stage = rescueStage();
    const cells = new CountingCells(stage.cells);
    const scratch = createRouteScratch();
    const first = stage.blocks[0];
    const second = stage.blocks[4];

    rescueOrigin(stage.graph, first.dst, anchorProximity(cells, first.anchor!), { scratch });
    const cold = cells.gets + cells.hass;
    expect(cold).toBeGreaterThan(0);
    expect(cold).toBeLessThanOrEqual(stage.cells.size);

    cells.gets = 0;
    cells.hass = 0;
    rescueOrigin(stage.graph, second.dst, anchorProximity(cells, second.anchor!), { scratch });
    // One: the first walk's own root, which a root is never scored at and so
    // never resolved. Every other node of the stage is answered from the table.
    expect(cells.gets + cells.hass).toBe(1);

    // A new publish is a new map instance, and the whole table is resolved
    // against it again — the rescue must never answer off a departed Cell.
    const next = new CountingCells(stage.lagged);
    rescueOrigin(stage.graph, second.dst, anchorProximity(next, second.anchor!), { scratch });
    expect(next.gets + next.hass).toBeGreaterThan(0);
  });

  it('re-reads what a stage patch touched, not the stage', () => {
    // The live staged map is ONE instance `syncCellRenderMap` patches in
    // place, a few Cells a block. The table must follow every patch (a Cell
    // the stage dropped is no origin and no hop) — and pay for the patch, not
    // for the 12,000 Cells it did not touch.
    const stage = rescueStage();
    const counting = new CountingCells(stage.cells);
    const cells = [...stage.cells.values()] as unknown as Cell[];
    const state: CellRenderMapState = {
      map: counting as unknown as Map<number, Cell>,
      cells,
    };
    const scratch = createRouteScratch();
    const block = stage.blocks[0];
    const walk = (on: RouteScratch) => rescueOrigin(
      stage.graph, block.dst, anchorProximity(counting, block.anchor!), { scratch: on },
    );
    const reads = () => counting.gets + counting.hass;
    const first = walk(scratch)!;
    expect(reads()).toBeGreaterThan(stage.cells.size / 2);

    /** One cursor step in the shape `syncCellRenderSet` publishes: departures
     *  take the tail into their hole, arrivals append. Returns the ids the
     *  patch touched. */
    const patch = (leave: number[], enter: Cell[]): number[] => {
      const next = state.cells!.slice();
      const slots = new Set<number>();
      for (const id of leave) {
        const slot = next.findIndex((c) => c.id === id);
        const tail = next.pop()!;
        if (slot < next.length) {
          next[slot] = tail;
          slots.add(slot);
        }
      }
      for (const cell of enter) slots.add(next.push(cell) - 1);
      const ranges = [...slots].filter((s) => s < next.length)
        .sort((a, b) => a - b).map((start) => ({ start, count: 1 }));
      syncCellRenderMap(state, {
        cells: next,
        previousCells: state.cells!,
        ranges,
        membershipChanged: true,
        entered: enter.map((c) => c.id),
        exited: leave,
        topologyChanged: true,
        topologyVersion: 0,
        mode: 'incremental',
      });
      expect(state.map).toBe(counting);
      return [...leave, ...ranges.map(({ start }) => next[start].id)];
    };

    // A block's worth: the chosen origin and two other Cells leave, over two
    // patches the table has not seen.
    const origin = first[0];
    const gone = [origin, first[3], stage.graph.edges[0].from];
    const touched = [...patch(gone.slice(0, 2), []), ...patch(gone.slice(2), [])];
    counting.gets = 0;
    counting.hass = 0;
    const after = walk(scratch)!;
    expect(reads()).toBeLessThanOrEqual(touched.length);
    expect(after).not.toContain(origin);
    expect(after).toEqual(walk(createRouteScratch()));

    // They come back: traversable again, still for the price of the patch.
    const back = patch([], gone.map((id) => stage.cells.get(id)! as unknown as Cell));
    counting.gets = 0;
    counting.hass = 0;
    expect(walk(scratch)).toEqual(first);
    expect(reads()).toBeLessThanOrEqual(back.length);

    // A patch wider than the journal (more Cells leave than it holds): the
    // table cannot know what moved, so it reads the stage again — and
    // answers what a fresh table does.
    const leaving = state.cells!
      .filter((c) => c.id !== block.dst)
      .slice(0, STAGED_CELL_MAP_JOURNAL_CAP + 1)
      .map((c) => c.id);
    const gone2 = new Set(leaving);
    const kept = state.cells!.filter((c) => !gone2.has(c.id));
    syncCellRenderMap(state, {
      cells: kept,
      previousCells: state.cells!,
      ranges: [{ start: 0, count: kept.length }],
      membershipChanged: true,
      entered: [],
      exited: leaving,
      topologyChanged: true,
      topologyVersion: 0,
      mode: 'rebuild',
    });
    counting.gets = 0;
    counting.hass = 0;
    const thinned = walk(scratch);
    expect(reads()).toBeGreaterThan(STAGED_CELL_MAP_JOURNAL_CAP);
    expect(thinned).toEqual(walk(createRouteScratch()));
  });

  it('pays nothing for the Cells a clamped rebuild only moved or refreshed', () => {
    // Live, the presentation clamp bites on a composed stage, so every sync
    // is a rebuild whose ranges are a whole-list diff: thousands of the same
    // Cells shift to new slots while one to four arrive or leave (the T6c
    // probe: ~3,200 slots written for 1–4 arrivals). Those writes change no
    // membership and no position, so the table pays the arrivals and the
    // departures — not the shift, and not a journal emptied by it.
    const stage = rescueStage();
    const block = stage.blocks[0];
    const scratch = createRouteScratch();
    const all = [...stage.cells.values()] as unknown as Cell[];
    const first = rescueOrigin(
      stage.graph, block.dst, anchorProximity(stage.cells, block.anchor!),
      { scratch: createRouteScratch() },
    )!;
    // Two Cells held back to arrive, two on the answer to leave.
    const arriving = all.filter((c) => !first.includes(c.id) && c.id !== block.dst)
      .slice(0, 2);
    const leaving = [first[1], first[2]];
    const start = all.filter((c) => !arriving.includes(c));
    const counting = new CountingCells(start.map(
      (c): [number, RescueStageCell] => [c.id, c as unknown as RescueStageCell],
    ));
    const state: CellRenderMapState = {
      map: counting as unknown as Map<number, Cell>,
      cells: start,
    };
    const walk = (on: RouteScratch) => rescueOrigin(
      stage.graph, block.dst, anchorProximity(counting, block.anchor!), { scratch: on },
    );
    walk(scratch);

    // Every Cell one slot over and its record refreshed, two out, two in, and
    // the whole list written — the shape of every clamped rebuild.
    const stay = start.filter((c) => !leaving.includes(c.id));
    const next = [...stay.slice(1), stay[0], ...arriving].map((c) => ({ ...c }));
    syncCellRenderMap(state, {
      cells: next,
      previousCells: state.cells!,
      ranges: [{ start: 0, count: next.length }],
      membershipChanged: true,
      entered: arriving.map((c) => c.id),
      exited: leaving,
      topologyChanged: true,
      topologyVersion: 0,
      mode: 'rebuild',
    });
    expect(state.map).toBe(counting);
    counting.gets = 0;
    counting.hass = 0;
    const after = walk(scratch)!;
    expect(reads()).toBeLessThanOrEqual(4);
    for (const id of leaving) expect(after).not.toContain(id);
    expect(after).toEqual(walk(createRouteScratch()));

    function reads(): number {
      return counting.gets + counting.hass;
    }
  });

  it('reaches for an origin far past any margin a hop cap could allow', () => {
    // Measured here so nobody re-derives it from the plan: capping the walk at
    // `RESCUE_MIN_HOPS + margin` does NOT preserve the answer. Both scores get
    // BETTER with distance from the destination — proximity to a coin that is
    // anywhere on the stage, rim-wardness along an outward radial — so the
    // argmax sits wherever the stage put it, not near the frontier's start.
    const hops = golden.blocks.map((b) => b.hops).sort((a, b) => a - b);
    const beyond = (margin: number) =>
      hops.filter((h) => h > RESCUE_MIN_HOPS + margin).length;
    expect(hops[20]).toBeGreaterThanOrEqual(14);
    expect(hops[39]).toBeGreaterThanOrEqual(40);
    expect(beyond(4)).toBeGreaterThanOrEqual(30);
    expect(beyond(12)).toBeGreaterThanOrEqual(15);
  });
});
