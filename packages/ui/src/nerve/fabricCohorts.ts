// Pure cohort planner for oversized setFabric reconciliations.
//
// A composition/reorg whole-graph replacement pushes ~16k adds + ~16k
// gc-fades through one diff; admitting them all at once puts every slot in
// the animating set for the full growth/decay window (whole-prefix rewrites
// and multi-MB uploads every frame). Instead, when a diff's churn
// (added + dying) exceeds the stagger threshold, only a threshold-sized
// prefix is applied synchronously and the remainder is sliced into delayed
// cohorts the emit loop admits as their startAt comes due — a DELAYED
// INSERTION queue, deliberately NOT future-bornAt staggering: a queued edge
// costs nothing per frame until it is admitted (a future-born edge would
// still sit in the animating set and be rewritten every frame).
//
// This module is pure so the plan shape and the backlog's one rule are
// unit-testable; NeuralFabric owns the backlog (it holds edges + a cells
// snapshot) and does the admitting and killing.
// tweakSchema imports the three defaults below so the live-tuning panel has
// ONE authority, not a shadowed copy.

import type { Cell } from '@cknerv/types';
import type { NeighborEdge } from '../geometry/neighborGraph';

/** Diff churn (added + dying) above which a setFabric reconciliation is
 *  staggered. At or below it every edge is applied synchronously — the
 *  historical path, byte-identical. */
export const FABRIC_STAGGER_THRESHOLD = 1500;
/** Adds admitted — and gc-fades applied — per side per cohort. */
export const FABRIC_COHORT_SIZE = 750;
/** Sim-seconds between consecutive cohort admissions. */
export const FABRIC_COHORT_INTERVAL_S = 0.25;

/** One delayed slice over the DEFERRED remainder arrays (indices are
 *  relative to the queued lists, not the full candidate lists). */
export interface FabricCohortSlice {
  /** Absolute sim-second at/after which this cohort is admitted. */
  startAt: number;
  /** [addStart, addEnd) into the deferred adds list. */
  addStart: number;
  addEnd: number;
  /** [killStart, killEnd) into the deferred kills list. */
  killStart: number;
  killEnd: number;
}

export interface FabricCohortPlan {
  /** Add candidates applied synchronously (a prefix of the list, so the
   *  traversal/renderOrder sequence is preserved). */
  immediateAdds: number;
  /** Dying candidates marked synchronously (a prefix likewise). */
  immediateKills: number;
  /** Delayed slices, startAt ascending, first at now + interval. */
  cohorts: FabricCohortSlice[];
}

export interface FabricCohortOptions {
  staggerThreshold: number;
  cohortSize: number;
  cohortIntervalS: number;
}

/**
 * Split one diff's churn into an immediate prefix plus delayed cohorts.
 * Returns null when the whole diff fits inside the threshold — the caller
 * must then take the historical fully-synchronous path unchanged.
 *
 * The immediate budget (exactly `staggerThreshold` entries) is split
 * proportionally between adds and kills so both the new structure and the
 * fading old one start moving on the same frame; the remainders are sliced
 * into up-to-`cohortSize` batches per side, paired index-wise on a shared
 * `cohortIntervalS` cadence (the shorter side simply exhausts earlier).
 */
export function planFabricCohorts(
  addCount: number,
  killCount: number,
  now: number,
  options: FabricCohortOptions,
): FabricCohortPlan | null {
  const threshold = Number.isFinite(options.staggerThreshold)
    ? Math.max(0, Math.floor(options.staggerThreshold))
    : FABRIC_STAGGER_THRESHOLD;
  const total = addCount + killCount;
  if (total <= threshold) return null;
  const size = Number.isFinite(options.cohortSize)
    ? Math.max(1, Math.floor(options.cohortSize))
    : FABRIC_COHORT_SIZE;
  const interval = Number.isFinite(options.cohortIntervalS)
    && options.cohortIntervalS > 0
    ? options.cohortIntervalS
    : FABRIC_COHORT_INTERVAL_S;
  // Proportional immediate split, clamped to each side's population. The
  // clamps redistribute leftover budget to the other side, so immediates
  // always sum to exactly `threshold` (total > threshold guarantees room).
  let immediateAdds = Math.round((threshold * addCount) / total);
  if (immediateAdds > addCount) immediateAdds = addCount;
  let immediateKills = threshold - immediateAdds;
  if (immediateKills > killCount) {
    immediateKills = killCount;
    immediateAdds = Math.min(addCount, threshold - immediateKills);
  }
  const deferredAdds = addCount - immediateAdds;
  const deferredKills = killCount - immediateKills;
  const cohortCount = Math.max(
    Math.ceil(deferredAdds / size),
    Math.ceil(deferredKills / size),
  );
  const cohorts: FabricCohortSlice[] = [];
  for (let i = 0; i < cohortCount; i += 1) {
    cohorts.push({
      startAt: now + (i + 1) * interval,
      addStart: Math.min(deferredAdds, i * size),
      addEnd: Math.min(deferredAdds, (i + 1) * size),
      killStart: Math.min(deferredKills, i * size),
      killEnd: Math.min(deferredKills, (i + 1) * size),
    });
  }
  return { immediateAdds, immediateKills, cohorts };
}

/** One parked add of a staggered diff. */
export interface FabricCohortAdd {
  key: string;
  edge: NeighborEdge;
  /** The landing's exact arbor weight for this edge, carried with the edge so
   *  a cohort admitted seconds later freezes the brightness the reconcile
   *  that queued it would have frozen. */
  weight: number | undefined;
}

/**
 * The parked remainder of ONE oversized whole-reconcile diff, and what later
 * items have said since about the keys in it.
 *
 * Parked entries cost nothing per frame until their cohort is due (unlike
 * future-bornAt staggering, which would keep every key in the animating set
 * from t0). At most one backlog exists: the next whole reconcile flushes it
 * before diffing, so a diff always runs against complete edge states.
 *
 * ⚠️ A parked entry is a decision about build N, carried out seconds later.
 * The items behind that reconcile are stated against build N too, so they
 * name exactly these keys: a delta removes an edge build N added (still
 * parked: no state, so the kill finds nothing to kill), or brings back an
 * edge build N dropped (still parked: a live state, so the grow finds nothing
 * to grow). Carried out after that, the parked entry undoes the later word —
 * an edge the selection dropped is admitted, an edge it restored is killed —
 * and no delta names either key again: the extra waits for the periodic
 * prune, the missing edge for the next whole reconcile. So a later item's
 * word about a key WINS over a parked entry: any kill overrules a parked add
 * of its key, any grow overrules a parked kill. Recorded per key as the word
 * is spoken (O(1), no scan of the backlog), read when the entry comes due.
 */
export interface FabricCohortBacklog {
  /** Cell snapshot from the queuing reconcile, so a parked admission runs
   *  the exact insertion maths the immediate path ran. */
  readonly cells: ReadonlyMap<number, Cell>;
  readonly adds: readonly FabricCohortAdd[];
  /** Keys still alive in the fabric whose gc-fade is scheduled later. Until
   *  their slice comes due they stay untouched — alive. */
  readonly kills: readonly string[];
  readonly cohorts: readonly FabricCohortSlice[];
  /** Next cohort not yet carried out (slices before it are in). */
  next: number;
  /** Keys a later kill named: their parked adds are void. */
  readonly overruledAdds: Set<string>;
  /** Keys a later grow named: their parked kills are void. */
  readonly overruledKills: Set<string>;
}

export function createFabricCohortBacklog(
  cells: ReadonlyMap<number, Cell>,
  adds: readonly FabricCohortAdd[],
  kills: readonly string[],
  cohorts: readonly FabricCohortSlice[],
): FabricCohortBacklog {
  return {
    cells,
    adds,
    kills,
    cohorts,
    next: 0,
    overruledAdds: new Set(),
    overruledKills: new Set(),
  };
}

/** A later item killed `key`: a parked add of it is never admitted. Any kill
 *  counts — a delta's, the prune's, a Cell's death. A key the backlog does
 *  not hold costs one Set entry that nothing reads. */
export function overruleParkedAdd(backlog: FabricCohortBacklog, key: string): void {
  backlog.overruledAdds.add(key);
}

/** A later item grew `key`: a parked kill of it is never applied. */
export function overruleParkedKill(backlog: FabricCohortBacklog, key: string): void {
  backlog.overruledKills.add(key);
}

/**
 * Carry out every cohort due at `now`, in order, handing each parked entry
 * that still stands to the fabric — adds before kills within a cohort, as the
 * plan slices them. Advances `next`; true once every cohort is out, when the
 * owner drops the backlog.
 */
export function takeDueFabricCohorts(
  backlog: FabricCohortBacklog,
  now: number,
  admit: (add: FabricCohortAdd) => void,
  kill: (key: string) => void,
): boolean {
  while (
    backlog.next < backlog.cohorts.length
    && backlog.cohorts[backlog.next].startAt <= now
  ) {
    const slice = backlog.cohorts[backlog.next];
    backlog.next += 1;
    for (let i = slice.addStart; i < slice.addEnd; i += 1) {
      const add = backlog.adds[i];
      if (!backlog.overruledAdds.has(add.key)) admit(add);
    }
    for (let i = slice.killStart; i < slice.killEnd; i += 1) {
      const key = backlog.kills[i];
      if (!backlog.overruledKills.has(key)) kill(key);
    }
  }
  return backlog.next >= backlog.cohorts.length;
}

/** The flush a newer whole reconcile opens with: every parked add not yet
 *  admitted and not overruled. Parked kills are not visited — the newer
 *  reconcile re-derives their fate against its own selection. */
export function forEachStandingParkedAdd(
  backlog: FabricCohortBacklog,
  visit: (add: FabricCohortAdd) => void,
): void {
  for (let c = backlog.next; c < backlog.cohorts.length; c += 1) {
    const slice = backlog.cohorts[c];
    for (let i = slice.addStart; i < slice.addEnd; i += 1) {
      const add = backlog.adds[i];
      if (!backlog.overruledAdds.has(add.key)) visit(add);
    }
  }
}
