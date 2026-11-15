import type { MutableRefObject } from 'react';
import type { CellLink } from '@cknerv/types';
import type { CellRenderRange } from '../geometry/cellRenderSet';

/** Exact Cell ids whose flash timestamp changed since the last GPU commit. */
export type CellFlashDirtyIdsRef = MutableRefObject<Set<number>>;

/** What a block's write acknowledgement stamps, by kind of endpoint. */
export interface BlockHighlights {
  /** Endpoints the galaxy draws now — the flashes the cap is about. */
  readonly drawn: number[];
  /** Endpoints with a record in a cache home and no drawn slot yet: stamped
   *  all the same, so they flash on time if they take a slot inside the
   *  window, and charged to a limit of their own. */
  readonly deferred: number[];
}

/** The Cells a block's write acknowledgement flashes: every input then every
 * output of each link stamped at or after `sinceMs`, in link order, each id
 * once, sorted into three kinds —
 *   1. drawn (`isDrawn`): stamped, at most `max` of them;
 *   2. known but not drawn yet (`isKnown`, a record in either cache home):
 *      stamped as deferred, at most another `max`, never charged to the first;
 *   3. unknown: nothing.
 * So one block stamps at most `2 × max` ids.
 *
 * ⚠️ `isDrawn` is the test of what the galaxy DRAWS (the caller's id → slot
 * lookup), never of which cache home holds the record. A block's endpoints
 * reach the stage from either home: a spent input older than the session is
 * staged with its record in `displayResidents`, never in `cells`, so a test
 * against `cells` gave it no flash at all — while a retained Cell that is not
 * on stage passed that test, drew nothing, and spent a place of the cap that
 * a drawn Cell further down the block then went without.
 *
 * ⚠️ Why the deferred kind exists. The frame that sees a block's pulse need
 * not see the rest of that block: the server's live projection stream sends
 * one message per delta (`handle_projection_stream`), a block's pulse first
 * and each transaction's staging display delta last, and the client reduces
 * whatever has arrived when the frame comes (`connectProjectionStream`'s
 * animation-frame batching). So the pulse frame can hold a transaction's
 * births and link while the display delta that stages them is still on the
 * wire. Those Cells keep the stamp: the frame they take a slot,
 * `writeCellBuffers` reads it into the slot, inside the window. A deferred id
 * that never draws costs one `flashMap` entry until the galaxy's prune drops
 * it — and no place among the drawn flashes. */
export function blockHighlightIds(
  links: readonly Pick<CellLink, 'at_ms' | 'from_ids' | 'to_ids'>[],
  sinceMs: number,
  isDrawn: (cellId: number) => boolean,
  isKnown: (cellId: number) => boolean,
  max: number,
): BlockHighlights {
  const drawn: number[] = [];
  const deferred: number[] = [];
  if (max <= 0) return { drawn, deferred };
  const seen = new Set<number>();
  for (const link of links) {
    if (link.at_ms < sinceMs) continue;
    for (const endpoints of [link.from_ids, link.to_ids]) {
      for (const cellId of endpoints) {
        if (seen.has(cellId)) continue;
        seen.add(cellId);
        if (isDrawn(cellId)) {
          if (drawn.length < max) drawn.push(cellId);
        } else if (deferred.length < max && isKnown(cellId)) {
          deferred.push(cellId);
        }
        if (drawn.length >= max && deferred.length >= max) {
          return { drawn, deferred };
        }
      }
    }
  }
  return { drawn, deferred };
}

/** Publish one flash-map mutation to both the compatibility boolean gate and
 * the optional exact-id journal. Callers without a journal retain the old
 * full-buffer fallback in CellGalaxy. */
export function markCellFlashDirty(
  cellId: number,
  dirtyRef?: MutableRefObject<boolean>,
  dirtyIdsRef?: CellFlashDirtyIdsRef,
): void {
  dirtyIdsRef?.current.add(cellId);
  if (dirtyRef) dirtyRef.current = true;
}

/** Coalesce an ascending slot list into upload-friendly runs. Shared by every
 * sparse per-slot write path, which is why it is exported. */
export function rangesFromSortedSlots(
  sortedSlots: readonly number[],
): CellRenderRange[] {
  if (sortedSlots.length === 0) return [];
  const ranges: CellRenderRange[] = [];
  let start = sortedSlots[0];
  let previous = start;
  for (let index = 1; index < sortedSlots.length; index += 1) {
    const slot = sortedSlots[index];
    if (slot === previous) continue;
    if (slot === previous + 1) {
      previous = slot;
      continue;
    }
    ranges.push({ start, count: previous - start + 1 });
    start = slot;
    previous = slot;
  }
  ranges.push({ start, count: previous - start + 1 });
  return ranges;
}

/** Write only dirty, currently visible Cell flash slots and return coalesced
 * scalar GPU ranges. Hidden ids are deliberately consumed without a write:
 * if they later enter the display prefix, the ordinary static-slot path reads
 * their authoritative timestamp from `flashMap`. */
export function writeDirtyCellFlashSlots(
  dirtyIds: ReadonlySet<number>,
  visibleIndexById: ReadonlyMap<number, number>,
  visibleCount: number,
  flashMap: ReadonlyMap<number, number>,
  flashArray: Float32Array,
  candidateSlots?: Set<number>,
): CellRenderRange[] {
  const count = Math.min(
    flashArray.length,
    Number.isFinite(visibleCount)
      ? Math.max(0, Math.floor(visibleCount))
      : 0,
  );
  const slots: number[] = [];
  for (const cellId of dirtyIds) {
    const slot = visibleIndexById.get(cellId);
    if (slot === undefined || slot < 0 || slot >= count) continue;
    flashArray[slot] = flashMap.get(cellId) ?? -1e9;
    slots.push(slot);
    // Every rewritten slot is a flash-index candidate; stale timestamps are
    // lazily retired on the next candidate visit.
    candidateSlots?.add(slot);
  }
  slots.sort((a, b) => a - b);
  return rangesFromSortedSlots(slots);
}

/** Merge static-slot and flash-only writes before registering Three.js update
 * ranges. This prevents a later sparse flash mark from clearing an earlier
 * static aFlashAt range in the same frame. */
export function mergeCellFlashRanges(
  staticRanges: readonly CellRenderRange[],
  dirtyRanges: readonly CellRenderRange[],
  visibleCount: number,
): CellRenderRange[] {
  const limit = Number.isFinite(visibleCount)
    ? Math.max(0, Math.floor(visibleCount))
    : 0;
  const normalized: CellRenderRange[] = [];
  for (const range of [...staticRanges, ...dirtyRanges]) {
    const start = Math.max(0, Math.floor(range.start));
    const end = Math.min(limit, Math.ceil(range.start + range.count));
    if (end > start) normalized.push({ start, count: end - start });
  }
  if (normalized.length <= 1) return normalized;
  normalized.sort((a, b) => a.start - b.start);

  const merged: CellRenderRange[] = [];
  let start = normalized[0].start;
  let end = start + normalized[0].count;
  for (let index = 1; index < normalized.length; index += 1) {
    const range = normalized[index];
    const rangeEnd = range.start + range.count;
    if (range.start <= end) {
      end = Math.max(end, rangeEnd);
      continue;
    }
    merged.push({ start, count: end - start });
    start = range.start;
    end = rangeEnd;
  }
  merged.push({ start, count: end - start });
  return merged;
}

export interface ActiveCellFlashIndexWrite {
  count: number;
  changed: boolean;
}

/**
 * Feed the flash-candidate set from a batch of just-rewritten aFlashAt slots.
 * A slot becomes a candidate iff its window can still open or is open
 * (`timestamp + duration > now`) — future-scheduled flashes stay candidates
 * until their window closes. Fed by the same paths that write aFlashAt (exact
 * dirty slots, static range rewrites, the full-prefix fallback), membership is
 * always a superset of the in-window slots, which is what keeps the compacted
 * index list byte-identical to a full scan without paying O(visible) per frame.
 */
export function collectCellFlashCandidates(
  ranges: readonly CellRenderRange[],
  flashArray: Float32Array,
  visibleCount: number,
  nowSeconds: number,
  durationSeconds: number,
  candidates: Set<number>,
): void {
  const limit = Math.min(
    flashArray.length,
    Number.isFinite(visibleCount) ? Math.max(0, Math.floor(visibleCount)) : 0,
  );
  for (const range of ranges) {
    const start = Math.max(0, Math.floor(range.start));
    const end = Math.min(limit, Math.ceil(range.start + range.count));
    for (let slot = start; slot < end; slot += 1) {
      if (flashArray[slot] + durationSeconds > nowSeconds) candidates.add(slot);
    }
  }
}

/**
 * Candidate-driven equivalent of `writeActiveCellFlashIndices`: emits the same
 * ascending in-window slot list (the shader keeps its exact age gates) while
 * visiting only candidates instead of every visible slot — an empty candidate
 * set costs nothing, which is the resting state. Visits lazily retire
 * candidates whose window has provably closed; future flashes and slots beyond
 * the current draw prefix stay parked. `scratchSlots` is caller-owned reusable
 * scratch so the frame loop never allocates.
 */
export function writeActiveCellFlashIndicesFromCandidates(
  candidates: Set<number>,
  flashArray: Float32Array,
  visibleCount: number,
  nowSeconds: number,
  durationSeconds: number,
  indexArray: Uint16Array | Uint32Array,
  previousCount: number,
  scratchSlots: number[],
): ActiveCellFlashIndexWrite {
  const count = Math.min(
    flashArray.length,
    Number.isFinite(visibleCount)
      ? Math.max(0, Math.floor(visibleCount))
      : 0,
  );
  if (
    !Number.isFinite(nowSeconds)
    || !Number.isFinite(durationSeconds)
    || durationSeconds <= 0
    || candidates.size === 0
  ) {
    return { count: 0, changed: previousCount !== 0 };
  }

  scratchSlots.length = 0;
  for (const slot of candidates) scratchSlots.push(slot);
  scratchSlots.sort((a, b) => a - b);

  let written = 0;
  let changed = false;
  for (
    let index = 0;
    index < scratchSlots.length && written < indexArray.length;
    index += 1
  ) {
    const slot = scratchSlots[index];
    const age = nowSeconds - flashArray[slot];
    if (age >= durationSeconds) {
      candidates.delete(slot); // window closed for good (until rewritten)
      continue;
    }
    if (age < 0 || slot >= count) continue; // future / beyond draw prefix
    if (indexArray[written] !== slot) {
      indexArray[written] = slot;
      changed = true;
    }
    written += 1;
  }
  return {
    count: written,
    changed: changed || written !== previousCount,
  };
}

/** Compact visible flash slots into an indexed Points draw. The shader keeps
 * its exact birth/death/age gates; this list only removes vertices that are
 * provably outside the same half-open flash interval. */
export function writeActiveCellFlashIndices(
  flashArray: Float32Array,
  visibleCount: number,
  nowSeconds: number,
  durationSeconds: number,
  indexArray: Uint16Array | Uint32Array,
  previousCount: number,
): ActiveCellFlashIndexWrite {
  const count = Math.min(
    flashArray.length,
    Number.isFinite(visibleCount)
      ? Math.max(0, Math.floor(visibleCount))
      : 0,
  );
  if (
    !Number.isFinite(nowSeconds)
    || !Number.isFinite(durationSeconds)
    || durationSeconds <= 0
  ) {
    return { count: 0, changed: previousCount !== 0 };
  }

  let written = 0;
  let changed = false;
  for (let slot = 0; slot < count && written < indexArray.length; slot += 1) {
    const age = nowSeconds - flashArray[slot];
    if (age < 0 || age >= durationSeconds) continue;
    if (indexArray[written] !== slot) {
      indexArray[written] = slot;
      changed = true;
    }
    written += 1;
  }
  return {
    count: written,
    changed: changed || written !== previousCount,
  };
}
