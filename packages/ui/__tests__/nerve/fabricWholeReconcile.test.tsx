// A whole reconcile is the one grain in the landing queue that used to arrive
// entire: `delta === null` — a supersession, a worker fallback, a remount or
// the boot — hands the fabric a complete selection and the fabric walks it in
// one pass. T11 cut the classifying walk into slices the drain steps across
// frames and left the pass that decides deaths and admits births atomic. The
// claim that has to survive that is exact: the fabric a sliced reconcile
// leaves is the fabric the one-shot left, slot for slot.
//
// So this file reads the SLOTS. Every static record the component writes is
// the payload the vertex stage animates from, so the ordered stream of
// (slot, record) writes is what the fabric IS; the committed fixture beside it
// was generated from the code as it stood before the slicing, over the same
// 12,000-Cell stage the bench and lane L2 measure.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { fabricStageChain } from '../helpers/fabricStageChain';
import golden from '../fixtures/fabricWholeReconcileChain.json';
import {
  createFabricLandingQueue,
  drainFabricLandingQueue,
  enqueueFabricLanding,
  FABRIC_RECONCILE_SCAN_CHUNK,
  fabricLandingBudgetMs,
  fabricLandingItem,
} from '../../src/nerve/fabricLandingQueue';
import { resetFabricStats, snapshotFabricStats } from '../../src/nerve/fabricStats';
import { resetSimClock } from '../../src/tweaks/simClock';
import NeuralFabric, { type NeuralFabricHandles } from '../../src/nerve/NeuralFabric';
import type { FabricLifecycleRecord } from '../../src/nerve/fabricLifecycleSlots';
import { fabricEdgeSeed } from '../../src/geometry/edgeBezier';
import type { NeighborEdge, PassiveSelection } from '../../src/geometry/neighborGraph';
import {
  applyPassiveSelectionPatch,
  collectPassiveSelectionPatch,
} from '../../src/geometry/neighborGraphWorkerProtocol';
import { fabricEdgeKey } from '../../src/nerve/fabricOrder';
import { arborBrightness } from '../../src/nerve/fabricLuminance';
import { fabricEdgeTrunkness, fabricTrunkTier } from '../../src/nerve/fabricTrunkClass';
import type { Cell } from '@cknerv/types';

vi.mock('@react-three/fiber', () => ({
  useFrame: () => {},
  useThree: (selector?: (state: unknown) => unknown) => {
    const state = { size: { width: 1280, height: 720 } };
    return selector ? selector(state) : state;
  },
}));

/** The write stream, folded as it arrives: 12,000 Cells' worth of records is
 *  not a thing to keep, and a running digest compares just as exactly. */
const slotWrites = vi.hoisted(() => ({
  low: 0,
  high: 0,
  count: 0,
  arrays: null as unknown,
  /** Records kept whole, for the cases that read one rather than digest it. */
  capture: null as FabricLifecycleRecord[] | null,
}));

/** ⚠️ `brightnessMul` is `arborBrightness(w, seed)` = `TWIG_MIN + (1 −
 *  TWIG_MIN) · Math.pow(w, 1.2)`, and V8's `Math.pow` is NOT bit-stable: the
 *  TurboFan-inlined form and the runtime form differ in the last ULP, and
 *  WHICH one runs is a JIT-tier decision that moves with machine load. A
 *  full-precision digest over it therefore fails at random on a busy machine
 *  and says nothing when it does. One part in a million is eleven orders
 *  above that noise and three below anything an eye could be shown. Every
 *  other field here is either copied verbatim from the input or was observed
 *  bit-stable across the same runs, so only this one is quantised. */
function brightnessGrain(value: number): number {
  return Math.round(value * 1e6);
}

function foldWrite(text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    slotWrites.low = Math.imul(slotWrites.low ^ code, 0x01000193) >>> 0;
    slotWrites.high = Math.imul(slotWrites.high ^ code, 0x85ebca6b) >>> 0;
  }
}

vi.mock('../../src/nerve/fabricLifecycleSlots', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../src/nerve/fabricLifecycleSlots')
  >();
  return {
    ...actual,
    writeFabricLifecycleSlot: (
      arrays: Parameters<typeof actual.writeFabricLifecycleSlot>[0],
      slotBaseSegment: number,
      record: FabricLifecycleRecord,
    ) => {
      slotWrites.count += 1;
      slotWrites.arrays = arrays;
      slotWrites.capture?.push({ ...record });
      foldWrite(`${slotBaseSegment}|${record.fromX},${record.fromY},${record.fromZ}|`
        + `${record.ctrlX},${record.ctrlY},${record.ctrlZ}|`
        + `${record.toX},${record.toY},${record.toZ}|`
        + `${record.fromR},${record.fromG},${record.fromB}|`
        + `${record.toR},${record.toG},${record.toB}|`
        + `${record.bornAt}|${record.dyingAt}|${record.deathKind}|`
        + `${record.deadEnd}|${record.growDir}|`
        + `${brightnessGrain(record.brightnessMul)}|${record.trunkness};`);
      actual.writeFabricLifecycleSlot(arrays, slotBaseSegment, record);
    },
  };
});

function resetSlotWrites(): void {
  slotWrites.low = 0x811c9dc5;
  slotWrites.high = 0x01000193;
  slotWrites.count = 0;
  slotWrites.arrays = null;
  slotWrites.capture = null;
}

function streamDigest(): string {
  return `${slotWrites.low.toString(16).padStart(8, '0')}`
    + `${slotWrites.high.toString(16).padStart(8, '0')}`;
}

/** The GPU-facing arrays themselves — the write stream's own consequence, read
 *  once at the end so a write that never happened cannot hide. */
function arraysDigest(): string {
  const arrays = slotWrites.arrays as Record<string, Float32Array>;
  let low = 0x811c9dc5;
  let high = 0x01000193;
  for (const name of Object.keys(arrays).sort()) {
    const view = new Uint32Array(
      arrays[name].buffer,
      arrays[name].byteOffset,
      arrays[name].length,
    );
    for (let i = 0; i < view.length; i += 1) {
      low = Math.imul(low ^ view[i], 0x01000193) >>> 0;
      high = Math.imul(high ^ view[i], 0x85ebca6b) >>> 0;
    }
  }
  return `${low.toString(16).padStart(8, '0')}${high.toString(16).padStart(8, '0')}`;
}

/** A Cell whose only fabric-relevant field is where it sits. */
function cell(id: number, x: number): Cell {
  return {
    id,
    born_at_ms: 0,
    death_at_ms: null,
    birth_block: 1,
    tag: null,
    pos_seed: [x, 0, 0],
    out_point: { tx_hash: `0x${id}`, index: 0 },
    capacity: 0,
    data_hex: '0x',
    data_bytes: 0,
    content_hash: `0x${String(id).padStart(64, '0')}`,
    lock_shape_seed: [1, 2],
    type_shape_seed: null,
    data_shape_seed: [3, 4],
  };
}

function mountFabric(): NeuralFabricHandles {
  let handles: NeuralFabricHandles | null = null;
  render(<NeuralFabric onReady={(ready) => { handles = ready; }} />);
  if (handles === null) throw new Error('NeuralFabric never handed over handles');
  return handles;
}

/** Blocks 0…4: the cold stage, then four chained landings, each applied WHOLE
 *  — the five unchained applies the gate names. */
const APPLIES = golden.perApply.length;

interface Applied {
  perApply: {
    block: number;
    edges: number;
    cells: number;
    added: number;
    revived: number;
    dying: number;
    stable: number;
    totalStates: number;
    writes: number;
    digest: string;
  }[];
  writes: number;
  streamDigest: string;
  arraysDigest: string;
  trunkTierEdges: number;
}

/** Apply the chain through `apply`, reading back the slots it wrote. */
function applyChain(
  apply: (handles: NeuralFabricHandles, block: number) => void,
): Applied {
  resetSlotWrites();
  resetFabricStats();
  resetSimClock();
  const handles = mountFabric();
  const perApply: Applied['perApply'] = [];
  for (let block = 0; block < APPLIES; block += 1) {
    const before = slotWrites.count;
    apply(handles, block);
    const { recentDiffs } = snapshotFabricStats();
    const last = recentDiffs[recentDiffs.length - 1];
    perApply.push({
      block,
      edges: fabricStageChain()[block].selection.edges.length,
      cells: fabricStageChain()[block].cells.size,
      added: last.added,
      revived: last.revived,
      dying: last.dying,
      stable: last.stable,
      totalStates: last.totalStates,
      writes: slotWrites.count - before,
      digest: streamDigest(),
    });
  }
  const stats = snapshotFabricStats();
  return {
    perApply,
    writes: slotWrites.count,
    streamDigest: streamDigest(),
    arraysDigest: arraysDigest(),
    trunkTierEdges: stats.trunkTierEdges,
  };
}

/** The INPUT the chain hands the fabric, folded the same way. The fabric is
 *  a pure function of it, so when a digest below moves this one says whether
 *  the stage moved under the test or the fabric did. */
function stageDigest(): string {
  let low = 0x811c9dc5;
  let high = 0x01000193;
  const fold = (text: string): void => {
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      low = Math.imul(low ^ code, 0x01000193) >>> 0;
      high = Math.imul(high ^ code, 0x85ebca6b) >>> 0;
    }
  };
  for (let block = 0; block < APPLIES; block += 1) {
    const { cells, selection } = fabricStageChain()[block];
    fold(`b${block}:${cells.size}:${selection.edges.length};`);
    for (const e of selection.edges) {
      const from = cells.get(e.from);
      const to = cells.get(e.to);
      fold(`${e.from},${e.to},${e.d},${e.w};`
        + `${from?.pos_seed.join(',')}>${to?.pos_seed.join(',')};`);
    }
  }
  return `${low.toString(16).padStart(8, '0')}${high.toString(16).padStart(8, '0')}`;
}

function oneShot(handles: NeuralFabricHandles, block: number): void {
  const { cells, selection } = fabricStageChain()[block];
  handles.setFabric(selection, cells, 100 + block);
}

/** The budget a 60 Hz frame gives the drain. */
const SLICE_BUDGET_MS = fabricLandingBudgetMs(16.7);

/** What one read of the drain's clock costs. The test owns the clock: a drain
 *  handed `performance.now()` spends its budget only if the machine is slow
 *  enough, and a fast one walks the whole reconcile inside one frame. */
const CLOCK_QUANTUM_MS = 1;

/** A clock that advances one quantum per read and never otherwise, so where
 *  the budget cuts the drain is the same on every machine. */
function steppedClock(quantumMs: number): () => number {
  let now = 0;
  return () => {
    const read = now;
    now += quantumMs;
    return read;
  };
}

/** Frames the drain takes over one whole reconcile of `edges` edges, derived
 *  from the drain's own accounting. A frame issues its first step without
 *  reading the clock and reads it once before each later step, so on the
 *  stepped clock it issues ⌈budget / quantum⌉ steps and the next read finds
 *  the budget spent. A whole item is one open and ⌈edges / scan chunk⌉ scan
 *  steps (one at least: the step that finds the end), packed into such frames
 *  — the step that finds the end also ends its drain, wherever the budget
 *  stands — and then one commit, which always takes a drain of its own. */
function expectedSlicedFrames(edges: number): number {
  const stepsPerFrame = Math.ceil(SLICE_BUDGET_MS / CLOCK_QUANTUM_MS);
  const scanSteps = Math.max(1, Math.ceil(edges / FABRIC_RECONCILE_SCAN_CHUNK));
  return Math.ceil((1 + scanSteps) / stepsPerFrame) + 1;
}

/** The same landing through the drain, with the budget a 60 Hz frame gives it
 *  — so the scan is cut wherever the budget falls, not at a tidy boundary.
 *  The landing is the owner's: it publishes the selection's width tier in the
 *  task that lands it (the drain never does) and enqueues the item
 *  `fabricLandingItem` makes. Returns how many simulated frames the drain
 *  took. */
function sliced(handles: NeuralFabricHandles, block: number): number {
  const { cells, selection } = fabricStageChain()[block];
  const queue = createFabricLandingQueue();
  handles.setTrunkTier(selection);
  enqueueFabricLanding(
    queue,
    fabricLandingItem(block, cells, selection, selection.edges.slice(), null),
  );
  const nowMs = steppedClock(CLOCK_QUANTUM_MS);
  let frames = 0;
  while (queue.items.length > 0 && frames < 400) {
    drainFabricLandingQueue(queue, {
      handles,
      budgetMs: SLICE_BUDGET_MS,
      nowSec: 100 + block,
      nowMs,
    });
    frames += 1;
  }
  if (queue.items.length > 0) throw new Error('the drain never finished');
  return frames;
}

beforeEach(() => resetSlotWrites());

describe('a whole reconcile over the 12,000-Cell stage', () => {
  it('is what the committed record says the one-shot writes', () => {
    // The stage first: the fabric is a pure function of it, so a moved stage
    // is a different failure from a moved fabric and must not read as one.
    expect(stageDigest()).toBe(golden.stageDigest);
    const applied = applyChain(oneShot);
    expect(applied.perApply).toEqual(golden.perApply);
    expect(applied.writes).toBe(golden.writes);
    expect(applied.streamDigest).toBe(golden.streamDigest);
    expect(applied.arraysDigest).toBe(golden.arraysDigest);
    expect(applied.trunkTierEdges).toBe(golden.trunkTierEdges);
  }, 300_000);

  it('lands the same fabric when the drain slices it across frames', () => {
    const frames: number[] = [];
    const cut = applyChain((handles, block) => {
      frames.push(sliced(handles, block));
    });
    // Not one pass pretending to be many: every apply took the drain exactly
    // the frames its edge count, the scan chunk, the budget and the clock
    // quantum say — and that is more than one.
    const expected = Array.from(
      { length: APPLIES },
      (_, block) => expectedSlicedFrames(fabricStageChain()[block].selection.edges.length),
    );
    expect(Math.min(...expected)).toBeGreaterThan(1);
    expect(frames).toEqual(expected);
    // Against the one-shot in THIS process first — that is the claim, and a
    // failure here is about the slicing. The committed record below is the
    // second, weaker guard: if both sides move together it is the fixture or
    // the fabric under them that changed, not the cut.
    const shot = applyChain(oneShot);
    expect(cut.perApply).toEqual(shot.perApply);
    expect(cut.streamDigest).toBe(shot.streamDigest);
    expect(cut.arraysDigest).toBe(shot.arraysDigest);
    expect(cut.perApply).toEqual(golden.perApply);
    expect(cut.writes).toBe(golden.writes);
    expect(cut.streamDigest).toBe(golden.streamDigest);
    expect(cut.arraysDigest).toBe(golden.arraysDigest);
    expect(cut.trunkTierEdges).toBe(golden.trunkTierEdges);
  }, 300_000);
});

// A whole reconcile spans frames, and the owner's passive list does not hold
// still for it: the next CHAINED landing merges its patch into that very list
// in place. Each block of the chain above is its own array, so nothing there
// patches one; these cases do, with the real merge, over the same stage.
//
// The shape is a remount's: the fabric rehydrated from build N−1, so build N
// lands WHOLE (its epoch is dirty), and build N+1 chains onto the list N
// published. Build N+1 is a delta stated against N, so the only right outcome
// is N applied whole and then N+1's delta — the one-shot below, on the same
// clocks.
const REHYDRATED_BLOCK = 0;
const WHOLE_BLOCK = 1;
const CHAINED_BLOCK = 2;
const REHYDRATE_SEC = 100;
const OPEN_SEC = 101;
const AFTER_LANDING_SEC = 102;

/** Build N's list as the owner holds it after a whole landing — the
 *  deserialized form, with its parallel weights — and a COPY, because the
 *  chained landing merges into it and the chain is cached for the process. */
function heldSelection(block: number): PassiveSelection {
  const edges = [...fabricStageChain()[block].selection.edges];
  return { edges, weights: Float64Array.from(edges, (e) => e.w ?? Number.NaN) };
}

/** Build N+1's chained landing, as the builder applies a worker patch: the
 *  patch is computed against the held list and merged into it in place. */
function chainedLanding(held: PassiveSelection) {
  return applyPassiveSelectionPatch(
    held,
    collectPassiveSelectionPatch(
      held.edges,
      fabricStageChain()[CHAINED_BLOCK].selection.edges,
    ),
  );
}

interface FabricTierReading {
  edges: number;
  threshold: number;
  weighted: number;
}

function tierOf(selection: PassiveSelection): FabricTierReading {
  const tier = fabricTrunkTier(selection.edges, undefined, selection.weights);
  return { edges: tier.edges, threshold: tier.threshold, weighted: tier.weighted };
}

interface FabricReading {
  writes: number;
  streamDigest: string;
  arraysDigest: string;
  /** Sorted keys of every state that is not dying. */
  liveKeys: string[];
  /** The width tier the layer last published. */
  tier: FabricTierReading;
}

function readFabric(handles: NeuralFabricHandles): FabricReading {
  const stats = snapshotFabricStats();
  return {
    writes: slotWrites.count,
    streamDigest: streamDigest(),
    arraysDigest: arraysDigest(),
    liveKeys: handles.collectLiveEdgeKeys().sort(),
    tier: {
      edges: stats.trunkTierEdges,
      threshold: stats.trunkTierThreshold,
      weighted: stats.weightedSelectionEdges,
    },
  };
}

function sortedKeys(edges: readonly NeighborEdge[]): string[] {
  return edges.map((e) => fabricEdgeKey(e.from, e.to)).sort();
}

function rehydratedFabric(): NeuralFabricHandles {
  resetSlotWrites();
  resetFabricStats();
  resetSimClock();
  const handles = mountFabric();
  const { cells, selection } = fabricStageChain()[REHYDRATED_BLOCK];
  handles.setFabric(selection, cells, REHYDRATE_SEC);
  return handles;
}

/** The reference: build N one-shot, then build N+1's delta through the drain. */
function oneShotThenDelta(openSec: number): FabricReading {
  const chain = fabricStageChain();
  const handles = rehydratedFabric();
  const held = heldSelection(WHOLE_BLOCK);
  handles.setFabric(held, chain[WHOLE_BLOCK].cells, openSec);
  const delta = chainedLanding(held);
  handles.setTrunkTier(held);
  const queue = createFabricLandingQueue();
  // Written out rather than built by `fabricLandingItem`, so the reference
  // does not lean on the rule under test.
  enqueueFabricLanding(queue, {
    version: CHAINED_BLOCK,
    cells: chain[CHAINED_BLOCK].cells,
    passiveGraph: held,
    delta,
  });
  drainFabricLandingQueue(queue, {
    handles,
    budgetMs: Number.POSITIVE_INFINITY,
    nowSec: AFTER_LANDING_SEC,
    nowMs: () => 0,
  });
  if (queue.items.length > 0) throw new Error('the reference never landed');
  return readFabric(handles);
}

interface DrainedAcrossLanding {
  reading: FabricReading;
  /** Edges of build N the scan had classified when build N+1 landed. */
  cursor: number;
  /** Build N+1's removals that sat below the cursor in build N's list. */
  removedBelow: number;
  /** Build N+1's additions that land at or above the cursor in its list. */
  addedAbove: number;
  /** Whether the whole item still held build N's records, in order, at the end. */
  wholeHeldItsBuild: boolean;
}

/** The owner's sequence on the drain path: landing N (whole) publishes its
 *  tier and enqueues; landing N+1 (chained) arrives either mid-scan or before
 *  the drain has opened N; the frames drain on a 60 Hz budget and the stepped
 *  clock until the queue is empty. */
function drainedAcrossLanding(nextLands: 'mid-scan' | 'before-open'): DrainedAcrossLanding {
  const chain = fabricStageChain();
  const handles = rehydratedFabric();
  const queue = createFabricLandingQueue();
  const nowMs = steppedClock(CLOCK_QUANTUM_MS);
  const frame = (nowSec: number): void => {
    drainFabricLandingQueue(queue, {
      handles,
      budgetMs: SLICE_BUDGET_MS,
      nowSec,
      nowMs,
    });
  };
  const held = heldSelection(WHOLE_BLOCK);
  handles.setTrunkTier(held);
  const whole = fabricLandingItem(
    WHOLE_BLOCK,
    chain[WHOLE_BLOCK].cells,
    held,
    held.edges.slice(),
    null,
  );
  enqueueFabricLanding(queue, whole);
  let cursor = 0;
  if (nextLands === 'mid-scan') {
    frame(OPEN_SEC);
    expect(queue.phase).toBe('scan');
    cursor = queue.reconcile?.scanned ?? 0;
  }
  const indexInWhole = new Map(held.edges.map((e, i) => [fabricEdgeKey(e.from, e.to), i]));
  const delta = chainedLanding(held);
  handles.setTrunkTier(held);
  enqueueFabricLanding(queue, fabricLandingItem(
    CHAINED_BLOCK,
    chain[CHAINED_BLOCK].cells,
    held,
    held.edges.slice(),
    delta,
  ));
  const indexInChained = new Map(held.edges.map((e, i) => [fabricEdgeKey(e.from, e.to), i]));
  for (let frames = 0; queue.items.length > 0; frames += 1) {
    if (frames >= 400) throw new Error('the drain never finished');
    frame(AFTER_LANDING_SEC);
  }
  const wholeEdges = chain[WHOLE_BLOCK].selection.edges;
  return {
    reading: readFabric(handles),
    cursor,
    removedBelow: delta.removed.filter(
      (e) => (indexInWhole.get(fabricEdgeKey(e.from, e.to)) ?? -1) < cursor,
    ).length,
    addedAbove: delta.added.filter(
      (e) => (indexInChained.get(fabricEdgeKey(e.from, e.to)) ?? -1) >= cursor,
    ).length,
    wholeHeldItsBuild: whole.passiveGraph.edges.length === wholeEdges.length
      && whole.passiveGraph.edges.every((e, i) => e === wholeEdges[i]),
  };
}

describe('a whole reconcile under a chained landing', () => {
  it('applies its own build when the next landing patches the list mid-scan', () => {
    const chain = fabricStageChain();
    const cut = drainedAcrossLanding('mid-scan');
    // The case this exists for: the cut fell inside the list, and the patch
    // shifts what lies past it — removals below the cursor, additions above.
    expect(cut.cursor).toBeGreaterThan(0);
    expect(cut.cursor).toBeLessThan(chain[WHOLE_BLOCK].selection.edges.length);
    expect(cut.removedBelow).toBeGreaterThan(0);
    expect(cut.addedAbove).toBeGreaterThan(0);
    // Every edge of build N+1 is drawn, and nothing else is live.
    const wanted = sortedKeys(chain[CHAINED_BLOCK].selection.edges);
    const live = new Set(cut.reading.liveKeys);
    expect(wanted.filter((key) => !live.has(key))).toEqual([]);
    expect(cut.reading.liveKeys).toEqual(wanted);
    // Slot for slot what build N one-shot and then N+1's delta write.
    const shot = oneShotThenDelta(OPEN_SEC);
    expect(shot.liveKeys).toEqual(wanted);
    expect(cut.reading.writes).toBe(shot.writes);
    expect(cut.reading.streamDigest).toBe(shot.streamDigest);
    expect(cut.reading.arraysDigest).toBe(shot.arraysDigest);
    // And the width tier is build N+1's, the last one landed.
    const next = heldSelection(WHOLE_BLOCK);
    chainedLanding(next);
    expect(cut.reading.tier).toEqual(tierOf(next));
    // Why: the item still holds build N, record for record.
    expect(cut.wholeHeldItsBuild).toBe(true);
  }, 300_000);

  it('opens on its own build, and leaves the newer tier, when the next landing beat it', () => {
    const chain = fabricStageChain();
    const before = tierOf(heldSelection(WHOLE_BLOCK));
    const next = heldSelection(WHOLE_BLOCK);
    chainedLanding(next);
    const after = tierOf(next);
    // The tier assertion below can only tell the two builds apart if their
    // tiers differ.
    expect(after).not.toEqual(before);
    const cut = drainedAcrossLanding('before-open');
    expect(cut.reading.liveKeys).toEqual(sortedKeys(chain[CHAINED_BLOCK].selection.edges));
    const shot = oneShotThenDelta(AFTER_LANDING_SEC);
    expect(cut.reading.writes).toBe(shot.writes);
    expect(cut.reading.streamDigest).toBe(shot.streamDigest);
    expect(cut.reading.arraysDigest).toBe(shot.arraysDigest);
    // The drain opened build N after build N+1 published its tier: opening
    // must not put build N's back.
    expect(cut.reading.tier).toEqual(after);
    expect(cut.wholeHeldItsBuild).toBe(true);
  }, 300_000);
});

// A whole reconcile big enough to STAGGER leaves part of its diff parked
// (`fabricCohorts`): adds that have no state yet, and kills of states that
// are still alive. The deltas behind it are stated against the WHOLE build,
// so they speak about exactly those keys — and a parked entry carried out
// after a later item's word would undo that word. The live shape is a cold
// boot in a composition storm: a whole reconcile replacing most of the stage,
// then patched landings within half a second.
//
// Here the fabric is rehydrated from block 0 and reconciled WHOLE to block
// 16 (1,393 adds and 1,393 deaths against a stagger threshold of 1,500: 750
// of each land now, 643 of each are parked for one cohort), and the next
// landing removes the newest of block 16's own additions — the tail of the
// parked adds — and brings back the newest of block 0's removed edges — the
// tail of the parked kills.
const STAGGERED_BLOCK = 16;
/** Keys of each kind the chained landing names. */
const BACKLOG_KEYS = 20;
/** Sim seconds: the whole reconcile and its delta, then a pump past every
 *  cohort the stagger can have scheduled. */
const STAGGER_SEC = 101;
const PUMP_UNTIL_SEC = 106;

interface StaggeredLanding {
  /** Build N+1: build N less `withdrawn`, plus `restored`. */
  readonly next: NeighborEdge[];
  /** The newest of build N's additions over the rehydrated fabric. */
  readonly withdrawn: NeighborEdge[];
  /** The newest of the rehydrated fabric's edges build N dropped, among
   *  those whose Cells build N+1 still stages. */
  readonly restored: NeighborEdge[];
}

function staggeredLanding(): StaggeredLanding {
  const chain = fabricStageChain();
  const before = chain[REHYDRATED_BLOCK].selection.edges;
  const whole = chain[STAGGERED_BLOCK].selection.edges;
  const cells = chain[STAGGERED_BLOCK].cells;
  const beforeKeys = new Set(sortedKeys(before));
  const wholeKeys = new Set(sortedKeys(whole));
  const withdrawn = whole
    .filter((e) => !beforeKeys.has(fabricEdgeKey(e.from, e.to)))
    .slice(-BACKLOG_KEYS);
  const restored = before
    .filter((e) => !wholeKeys.has(fabricEdgeKey(e.from, e.to))
      && cells.has(e.from) && cells.has(e.to))
    .slice(-BACKLOG_KEYS);
  const gone = new Set(sortedKeys(withdrawn));
  const next = [
    ...whole.filter((e) => !gone.has(fabricEdgeKey(e.from, e.to))),
    ...restored,
  ].sort((a, b) => a.from - b.from || a.to - b.to);
  return { next, withdrawn, restored };
}

/** Run the pump the way frames do, past every cohort. */
function pumpCohorts(handles: NeuralFabricHandles): void {
  for (let t = STAGGER_SEC; t <= PUMP_UNTIL_SEC; t += 0.125) handles.emitFabric(t);
}

interface StaggerReading {
  missing: string[];
  extra: string[];
}

function againstSelection(
  handles: NeuralFabricHandles,
  selection: readonly NeighborEdge[],
): StaggerReading {
  const live = new Set(handles.collectLiveEdgeKeys());
  const wanted = new Set(sortedKeys(selection));
  return {
    missing: [...wanted].filter((key) => !live.has(key)).sort(),
    extra: [...live].filter((key) => !wanted.has(key)).sort(),
  };
}

describe('a staggered whole reconcile under the landings behind it', () => {
  it('stages the case: the next landing names keys still parked in the backlog', () => {
    const chain = fabricStageChain();
    const { withdrawn, restored } = staggeredLanding();
    expect(withdrawn).toHaveLength(BACKLOG_KEYS);
    expect(restored).toHaveLength(BACKLOG_KEYS);
    const handles = rehydratedFabric();
    handles.setFabric(
      heldSelection(STAGGERED_BLOCK),
      chain[STAGGERED_BLOCK].cells,
      STAGGER_SEC,
    );
    const live = new Set(handles.collectLiveEdgeKeys());
    // The diff staggered: block 16's newest additions are not in yet, and
    // block 0's newest drops are not dying yet — both still parked.
    expect(sortedKeys(withdrawn).filter((key) => live.has(key))).toEqual([]);
    expect(sortedKeys(restored).filter((key) => !live.has(key))).toEqual([]);
  }, 300_000);

  it('lands on the last build\'s selection through the drain, once the cohorts are in', () => {
    const chain = fabricStageChain();
    const { next } = staggeredLanding();
    const handles = rehydratedFabric();
    const queue = createFabricLandingQueue();
    const nowMs = steppedClock(CLOCK_QUANTUM_MS);
    // Landing N, whole; landing N+1 chains onto the list N published.
    const held = heldSelection(STAGGERED_BLOCK);
    handles.setTrunkTier(held);
    enqueueFabricLanding(queue, fabricLandingItem(
      STAGGERED_BLOCK,
      chain[STAGGERED_BLOCK].cells,
      held,
      held.edges.slice(),
      null,
    ));
    const delta = applyPassiveSelectionPatch(
      held,
      collectPassiveSelectionPatch(held.edges, next),
    );
    handles.setTrunkTier(held);
    enqueueFabricLanding(queue, fabricLandingItem(
      STAGGERED_BLOCK + 1,
      chain[STAGGERED_BLOCK].cells,
      held,
      held.edges.slice(),
      delta,
    ));
    for (let frames = 0; queue.items.length > 0; frames += 1) {
      if (frames >= 400) throw new Error('the drain never finished');
      drainFabricLandingQueue(queue, {
        handles,
        budgetMs: SLICE_BUDGET_MS,
        nowSec: STAGGER_SEC,
        nowMs,
      });
    }
    pumpCohorts(handles);
    expect(againstSelection(handles, next)).toEqual({ missing: [], extra: [] });
  }, 300_000);

  it('lands on the last build\'s selection after a one-shot reconcile too', () => {
    const chain = fabricStageChain();
    const { next } = staggeredLanding();
    const handles = rehydratedFabric();
    const held = heldSelection(STAGGERED_BLOCK);
    handles.setFabric(held, chain[STAGGERED_BLOCK].cells, STAGGER_SEC);
    const delta = applyPassiveSelectionPatch(
      held,
      collectPassiveSelectionPatch(held.edges, next),
    );
    const queue = createFabricLandingQueue();
    enqueueFabricLanding(queue, {
      version: STAGGERED_BLOCK + 1,
      cells: chain[STAGGERED_BLOCK].cells,
      passiveGraph: held,
      delta,
    });
    drainFabricLandingQueue(queue, {
      handles,
      budgetMs: Number.POSITIVE_INFINITY,
      nowSec: STAGGER_SEC,
      nowMs: () => 0,
    });
    pumpCohorts(handles);
    expect(againstSelection(handles, next)).toEqual({ missing: [], extra: [] });
  }, 300_000);
});

describe('what a whole reconcile freezes into a new edge', () => {
  it('takes the landing\'s exact weight, not the weight its record was left at', () => {
    // T12 lets a surviving record keep a weight up to `PASSIVE_WEIGHT_GRAIN`
    // behind the build's, because the two readers of a weight take the
    // landing's parallel array instead. This is the admission half of that:
    // the record here is a grain stale and the array is right, and what the
    // fabric freezes is what the array says.
    const cells = new Map<number, Cell>([
      [1, cell(1, 0)],
      [2, cell(2, 6)],
    ]);
    const exact = 0.7;
    const stale = exact - 0.019;
    const handles = mountFabric();
    slotWrites.capture = [];
    handles.setFabric(
      { edges: [{ from: 1, to: 2, d: 6, w: stale }], weights: Float64Array.of(exact) },
      cells,
      40,
    );
    const seed = fabricEdgeSeed(1, 2);
    expect(slotWrites.capture).toHaveLength(1);
    expect(slotWrites.capture![0].brightnessMul)
      .toBeCloseTo(arborBrightness(exact, seed), 12);
    expect(slotWrites.capture![0].trunkness).toBe(fabricEdgeTrunkness(exact));
    // The record the selection was handed is untouched — it is a value, and
    // whoever else holds it still reads the weight they were given.
    expect(stale).toBeLessThan(exact);
  });
});
