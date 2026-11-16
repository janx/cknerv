// A snapshot taken at ANY revision — before a historical replay, inside it,
// or after it — plus every delta after that revision must leave the cache on
// exactly the server's stage: the same member ids, each resolving to the
// record a client connecting at the end is handed.
//
// While a replay is open the server sends no display deltas, and a snapshot
// presents the part of the pre-replay stage that is still on stage (the
// replay's "hold") rather than the live one. The terminal resettle then names
// every live member a mid-replay snapshot did not present, and exits every
// pre-replay member that is gone. So a cache arrives at the resettle holding
// anything from the hold up to the whole pre-replay stage, and the resettle
// leans on two reducer properties to take every one of them to the same
// place: an enter for a member the cache already holds is idempotent and
// keeps or takes the record it carries, and an exit of an id the cache does
// not hold changes nothing.
//
// `tests/fixtures/display_replay_connects.json` is written by the server
// side (`replay_connects_fixture_is_the_composed_replay` in
// `crates/cknerv-core/src/projection/cells.rs`): a composed stage driven
// through a replay that churns canonical members, changes a held resident's
// payload, drops, spends and swaps residents, and brings a member back to the
// stage after it left.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  Cell,
  CellGalaxySnapshot,
  RevisionedCellDelta,
} from '@cknerv/types';

import {
  applyCellDelta,
  applyRevisionedCellDeltas,
  fromCellsSnapshot,
  resolveDisplayCell,
} from '../src/cellsReducer';

interface ReplayConnect {
  revision: number;
  snapshot: CellGalaxySnapshot;
}

interface ReplayConnectsFixture {
  connects: ReplayConnect[];
  deltas: RevisionedCellDelta[];
  final_revision: number;
  final_snapshot: CellGalaxySnapshot;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(
    resolve(
      __dirname, '..', '..', '..', 'tests', 'fixtures',
      'display_replay_connects.json',
    ),
    'utf8',
  ),
) as ReplayConnectsFixture;

/** The deltas grouped as the stream delivers them: one frame per revision. */
function byRevision(deltas: RevisionedCellDelta[]): RevisionedCellDelta[][] {
  const frames: RevisionedCellDelta[][] = [];
  for (const entry of deltas) {
    const last = frames[frames.length - 1];
    if (last !== undefined && last[0]?.revision === entry.revision) last.push(entry);
    else frames.push([entry]);
  }
  return frames;
}

/** What a client connecting at this snapshot is handed, by id. */
function handedOut(snapshot: CellGalaxySnapshot): Map<number, Cell> {
  const rows = new Map<number, Cell>();
  for (const cell of snapshot.cells) rows.set(cell.id, cell);
  for (const cell of snapshot.display?.residents ?? []) {
    if (!rows.has(cell.id)) rows.set(cell.id, cell);
  }
  return rows;
}

const sorted = (ids: Iterable<number>): number[] =>
  [...ids].sort((a, b) => a - b);

const finalMembers = sorted(fixture.final_snapshot.display?.members ?? []);
const finalRecords = handedOut(fixture.final_snapshot);

describe('a snapshot at any revision, then every delta after it', () => {
  it('the fixture connects before, inside and after the replay', () => {
    const inside = fixture.connects.filter((c) => c.snapshot.backfill);
    expect(inside.length).toBeGreaterThan(3);
    expect(fixture.connects[0]?.snapshot.backfill ?? null).toBeNull();
    expect(fixture.connects.at(-1)?.snapshot.backfill ?? null).toBeNull();
    // A snapshot inside the replay presents the hold, which only shrinks.
    for (let i = 1; i < inside.length; i++) {
      const before = new Set(inside[i - 1]?.snapshot.display?.members);
      for (const id of inside[i]?.snapshot.display?.members ?? []) {
        expect(before.has(id), `held member ${id} reappeared`).toBe(true);
      }
    }
  });

  for (const connect of fixture.connects) {
    const where = connect.snapshot.backfill ? 'inside the replay' : 'outside it';
    it(`ends on the server's stage from revision ${connect.revision} (${where})`, () => {
      let cache = fromCellsSnapshot(connect.revision, connect.snapshot);
      for (const frame of byRevision(fixture.deltas)) {
        if ((frame[0]?.revision ?? 0) <= connect.revision) continue;
        cache = applyRevisionedCellDeltas(cache, frame);
      }

      expect(sorted(cache.displayMembers)).toEqual(finalMembers);
      for (const id of cache.displayMembers) {
        expect(resolveDisplayCell(cache, id), `member ${id}`)
          .toEqual(finalRecords.get(id));
      }
    });
  }
});

describe('the reducer properties the resettle leans on', () => {
  // The resettle is the display delta riding the frame that closes the
  // replay. Each property is checked on a cache that connected inside the
  // replay and followed every frame up to (not including) that one.
  const resettleRevision = fixture.deltas.find(
    (entry) => entry.delta.type === 'backfill' && !entry.delta.active,
  )?.revision ?? Number.NaN;
  const resettle = fixture.deltas
    .filter((entry) => entry.revision === resettleRevision)
    .map((entry) => entry.delta)
    .find((delta) => delta.type === 'display');
  const inside = fixture.connects.filter(
    (c) => c.snapshot.backfill && c.revision < resettleRevision,
  );

  function justBeforeResettle(connect: ReplayConnect) {
    let cache = fromCellsSnapshot(connect.revision, connect.snapshot);
    for (const frame of byRevision(fixture.deltas)) {
      const revision = frame[0]?.revision ?? 0;
      if (revision <= connect.revision || revision >= resettleRevision) continue;
      cache = applyRevisionedCellDeltas(cache, frame);
    }
    return cache;
  }

  it('the fixture closes its replay with a resettle', () => {
    expect(resettle?.type).toBe('display');
    expect(inside.length).toBeGreaterThan(1);
  });

  it('applying the resettle twice is the same as applying it once', () => {
    if (resettle === undefined) return;
    for (const connect of inside) {
      const once = applyCellDelta(justBeforeResettle(connect), resettle);
      expect(applyCellDelta(once, resettle), `revision ${connect.revision}`)
        .toBe(once);
    }
  });

  it('an enter for a member the cache already holds keeps it and takes the record it carries', () => {
    if (resettle?.type !== 'display') return;
    // The first snapshot inside the replay still holds the most: a canonical
    // member that left the stage and came back, and a resident whose payload
    // a composition arriving later in the replay changed.
    const first = inside[0];
    if (first === undefined) return;
    const cache = justBeforeResettle(first);
    const held = resettle.enter_cells.filter(
      (cell) => cache.displayMembers.has(cell.id),
    );
    const stale = held.filter(
      (cell) => resolveDisplayCell(cache, cell.id)?.capacity !== cell.capacity,
    );
    expect(held.length).toBeGreaterThan(stale.length);
    expect(stale.length).toBeGreaterThan(0);

    const after = applyCellDelta(cache, resettle);
    for (const cell of held) {
      expect(after.displayMembers.has(cell.id), `member ${cell.id}`).toBe(true);
      expect(resolveDisplayCell(after, cell.id), `member ${cell.id}`)
        .toEqual(cell);
    }
  });

  it('an exit of an id the cache does not hold changes nothing', () => {
    if (resettle?.type !== 'display') return;
    // The last snapshot inside the replay holds the least: pre-replay members
    // that had already left are strangers to it.
    const last = inside.at(-1);
    if (last === undefined) return;
    const cache = justBeforeResettle(last);
    const strangers = resettle.exit_ids.filter(
      (id) => !cache.displayMembers.has(id) && !cache.displayResidents.has(id),
    );
    expect(strangers.length).toBeGreaterThan(0);
    const exitOnly = applyCellDelta(cache, {
      type: 'display',
      enter_ids: [],
      enter_cells: [],
      exit_ids: strangers,
    });
    expect(exitOnly).toBe(cache);
  });
});
