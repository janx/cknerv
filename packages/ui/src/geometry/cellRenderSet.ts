// The galaxy render set: one journal-shaped consumer of the server-authored
// display plane. "Who is on stage" is decided server-side and arrives as
// `snapshot.display` + `display` deltas; this module resolves that
// membership to retained Cell objects (canonical-first over residents) and
// patches its list at O(churn). It holds ZERO composition policy and zero
// source knowledge. The only compatibility fallback is the canonical
// insertion-order prefix used when the server ships no display plane.

import type { Cell } from '@cknerv/types';
import type { CellGalaxyCache } from '@cknerv/cache';

/** One contiguous run of visible Cell slots whose immutable presentation
 * changed. Consumers can upload only these ranges instead of comparing the
 * complete display list after every cache transition. */
export interface CellRenderRange {
  start: number;
  count: number;
}

export interface CellRenderDiff {
  ranges: CellRenderRange[];
  /** True only when visible ids/order changed, not for an in-place Cell value
   * replacement such as death/tag metadata. */
  membershipChanged: boolean;
}

/** Stateful cursor for the display journal. The state is renderer-local and
 * mutates only inside `syncCellRenderSet`; published Cell arrays remain
 * immutable and retain their identity when nothing visible changed. */
export interface CellRenderSetState {
  cells: Cell[];
  indexById: Map<number, number>;
  cellsToken: object | null;
  displayToken: object | null;
  /** True when the list was last resolved from the server display plane
   * (false = canonical-prefix compatibility fallback). */
  displayPlaneActive: boolean;
  /** Resolved presentation clamp last applied (render the first N of the
   * staged list — no policy semantics). */
  displayBudget: number | null;
  topologyVersion: number;
}

export interface CellRenderSetUpdate {
  cells: Cell[];
  /** The published list this update was computed AGAINST. `ranges`,
   * `entered` and `exited` all describe the move from THIS array to `cells`,
   * so a journal-shaped derivative of the list (see `syncCellRenderMap`) can
   * prove it holds the same base before patching — and fall back to a full
   * resolve when it skipped a generation instead of patching the wrong one. */
  previousCells: readonly Cell[];
  ranges: CellRenderRange[];
  membershipChanged: boolean;
  /** NET stage arrivals/departures of this sync, in journal order. An id
   * the same patch removes and re-adds appears in NEITHER: it never left the
   * stage, so nothing downstream should animate it as if it had. Consumers
   * of the lifecycle (enter/exit gestures) key on these; a pure reorder
   * leaves both empty. */
  entered: readonly number[];
  exited: readonly number[];
  topologyChanged: boolean;
  topologyVersion: number;
  mode: 'unchanged' | 'incremental' | 'rebuild';
}

/** The exact cache surface the render set consumes. */
export type CellRenderCache = Pick<
  CellGalaxyCache,
  | 'cells'
  | 'cellsToken'
  | 'cellChanges'
  | 'displayMembers'
  | 'displayResidents'
  | 'displayBudget'
  | 'displayToken'
  | 'displayChanges'
>;

const EMPTY_RENDER_RANGES: CellRenderRange[] = [];
const EMPTY_RENDER_MEMBERS: number[] = [];

export function createCellRenderSetState(): CellRenderSetState {
  return {
    cells: [],
    indexById: new Map(),
    cellsToken: null,
    displayToken: null,
    displayPlaneActive: false,
    displayBudget: null,
    topologyVersion: 0,
  };
}

function normalizeCellDisplayBudget(visibleCount: number): number {
  if (Number.isFinite(visibleCount)) {
    return Math.max(0, Math.floor(visibleCount));
  }
  return visibleCount === Number.POSITIVE_INFINITY
    ? Number.POSITIVE_INFINITY
    : 0;
}

/** True while the presentation clamp (the manual display-limit knob) actually
 * bites: the rendered list is a truncated PREFIX of the staged membership.
 * Membership churn cannot be expressed as patches against such a window, so
 * every journal-shaped consumer of the list has to fall back to a full
 * resolve — the render set to its rebuild slice, and the topology journal
 * (whose delta feed describes the FULL membership) to a full pack. AUTO never
 * enters this regime: the server keeps membership within its own budget. */
export function cellRenderClampActive(
  cache: Pick<CellRenderCache, 'displayBudget' | 'displayMembers'>,
  visibleCount: number,
): boolean {
  if (cache.displayBudget === null) return false;
  const displayBudget = normalizeCellDisplayBudget(visibleCount);
  return Number.isFinite(displayBudget)
    && displayBudget < cache.displayMembers.size;
}

function sameCellTopology(before: Cell, after: Cell): boolean {
  return before.id === after.id
    && (before.death_at_ms === null) === (after.death_at_ms === null)
    && before.pos_seed[0] === after.pos_seed[0]
    && before.pos_seed[1] === after.pos_seed[1]
    && before.pos_seed[2] === after.pos_seed[2];
}

function sameCellRenderListTopology(
  previous: readonly Cell[],
  next: readonly Cell[],
): boolean {
  if (previous.length !== next.length) return false;
  for (let index = 0; index < next.length; index += 1) {
    if (!sameCellTopology(previous[index], next[index])) return false;
  }
  return true;
}

function cellRenderIndex(cells: readonly Cell[]): Map<number, number> {
  const indexById = new Map<number, number>();
  for (let index = 0; index < cells.length; index += 1) {
    indexById.set(cells[index].id, index);
  }
  return indexById;
}

function cellRenderRanges(indices: ReadonlySet<number>): CellRenderRange[] {
  if (indices.size === 0) return EMPTY_RENDER_RANGES;
  const sorted = [...indices].sort((a, b) => a - b);
  const ranges: CellRenderRange[] = [];
  let start = sorted[0];
  let previous = start;
  for (let index = 1; index < sorted.length; index += 1) {
    const slot = sorted[index];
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

/** Dev-observable counter for the one contract this module cannot repair: a
 * staged member with no record in the cache. The server ships a record with
 * every enter and the whole staged set in every snapshot, so a member that
 * resolves to nothing means the wire and the stage disagree — the cell is
 * silently absent from the galaxy until a resync. */
export const cellRenderSetStats = {
  /** Staged members skipped for want of a record, over the session. */
  unresolvedStagedMembers: 0,
};

let unresolvedStagedMemberWarned = false;

function noteUnresolvedStagedMember(id: number): void {
  cellRenderSetStats.unresolvedStagedMembers += 1;
  if (unresolvedStagedMemberWarned) return;
  unresolvedStagedMemberWarned = true;
  // Once per session: a thinning stage produces one of these per missing
  // member per rebuild, and the first one already names the fault.
  console.warn(
    `cellRenderSet: staged member ${id} has no record in the cache — dropping `
    + 'it from the galaxy. The server ships a record with every display enter '
    + '(and the whole stage in every snapshot), so this is a wire/stage '
    + 'disagreement, not a routine miss (counted in '
    + 'cellRenderSetStats.unresolvedStagedMembers).',
  );
}

/** Canonical-first resolution of a staged member id. Post-reorg overlap may
 * keep a resident payload beside a canonical record with the same id — the
 * canonical retained object always wins. */
export function resolveStagedCell(
  cache: Pick<CellGalaxyCache, 'cells' | 'displayResidents'>,
  id: number,
): Cell | undefined {
  return cache.cells.get(id) ?? cache.displayResidents.get(id);
}

/** True when this update actually moved the published list.
 *
 * The cursor is copy-on-write and skips equal replacements, so `cells` keeps
 * its identity through every delta whose display journal touched nothing on
 * stage — an off-stage record, an enrichment refresh, a canonical birth
 * outside the membership. That is the majority of deltas, and this is the
 * precondition every consumer that WALKS the list has to satisfy before it
 * spends a pass proving nothing changed. Membership and dirty ranges are
 * both strictly narrower signals; neither can stand in for the other. */
export function cellRenderSetChanged(
  update: CellRenderSetUpdate | null,
): boolean {
  return update !== null && update.cells !== update.previousCells;
}

export function cellRenderMap(cells: readonly Cell[]): Map<number, Cell> {
  return new Map(cells.map((cell) => [cell.id, cell]));
}

/** A render list's id→Cell view, carried across syncs. */
export interface CellRenderMapState {
  map: Map<number, Cell>;
  /** The list `map` currently mirrors, or null before the first resolve. */
  cells: readonly Cell[] | null;
}

export function createCellRenderMapState(): CellRenderMapState {
  return { map: new Map(), cells: null };
}

/** How many times `syncCellRenderMap` has patched or rebuilt each map it
 *  hands out. Module-level and weak, so the count lives exactly as long as the
 *  map and travels with it to every consumer that holds the handle. */
const stagedCellMapRevisions = new WeakMap<ReadonlyMap<number, unknown>, number>();

/** The revision of a staged id→Cell map: `0` for a map nothing has patched,
 *  and one more on every patch or rebuild `syncCellRenderMap` makes of it.
 *
 *  The staged map is ONE instance patched in place (its identity is a handle,
 *  never a change signal — see `syncCellRenderMap`), so whatever a consumer
 *  derives from its CONTENT and keeps across calls has to be keyed on the pair
 *  (instance, revision), and the revision read when the content is used. A
 *  map no one patches in place — the retained canonical map, which the
 *  reducer replaces instead — stays at `0`, and its instance is the whole
 *  key, as it always was. */
export function stagedCellMapRevision(map: ReadonlyMap<number, unknown>): number {
  return stagedCellMapRevisions.get(map) ?? 0;
}

function bumpStagedCellMapRevision(map: ReadonlyMap<number, unknown>): number {
  const revision = stagedCellMapRevision(map) + 1;
  stagedCellMapRevisions.set(map, revision);
  return revision;
}

/** How many changed ids a staged map's change journal holds before it starts
 *  over. A block changes the membership of tens to a few hundred ids, so this
 *  spans several blocks between two readers; a reader the journal no longer
 *  reaches back to re-reads the whole map, which is what it did before the
 *  journal existed — and past a third of a 12,000-Cell stage the journal
 *  would cost nearly as much to walk as the map. */
export const STAGED_CELL_MAP_JOURNAL_CAP = 4096;

function samePosSeed(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** The ids each patch of one staged map changed, newest last. */
interface StagedCellMapJournal {
  /** Every id a patch changed AFTER this revision is in `ids`. */
  base: number;
  ids: number[];
  /** `starts[k]`: where revision `base + k + 1`'s ids begin in `ids`. */
  starts: number[];
}

const stagedCellMapJournals = new WeakMap<
  ReadonlyMap<number, unknown>,
  StagedCellMapJournal
>();

/** The ids whose membership or `pos_seed` `syncCellRenderMap` changed in
 *  `map` since `revision` — added, removed, or replaced by a record placed
 *  elsewhere; duplicates possible, `[]` when nothing changed — or `null` when
 *  the journal does not reach back that far (it started over past
 *  `STAGED_CELL_MAP_JOURNAL_CAP`, or the map was built after `revision`).
 *
 *  It is the per-id half of `stagedCellMapRevision`, for a consumer that
 *  keeps, per id, whether the map holds it and where it sits: it re-reads
 *  exactly these ids instead of the whole map — and on `null`, the whole
 *  map. A Cell that only changed slots, or whose record was replaced with
 *  its position unchanged (a death stamp, a tag, a payload refresh), is not
 *  listed: neither answer moved. `syncCellRenderMap` is the map's only
 *  writer, so nothing else can move them. */
export function stagedCellMapChangesSince(
  map: ReadonlyMap<number, unknown>,
  revision: number,
): readonly number[] | null {
  const current = stagedCellMapRevision(map);
  if (revision === current) return [];
  const journal = stagedCellMapJournals.get(map);
  if (journal === undefined || revision < journal.base || revision > current) {
    return null;
  }
  return journal.ids.slice(journal.starts[revision - journal.base]);
}

/** Keep an id→Cell view of the render list in step with one cursor at
 * O(churn), instead of rebuilding the whole map every time the list moves.
 * `ranges` already names every slot whose Cell object changed and `exited`
 * every id that left, so the patch is exactly the journal the sync applied.
 *
 * The map is patched IN PLACE: its identity is a handle, never a change
 * signal. Consumers read it at use time (per frame, per batch, or through
 * the request/response generation guards that actually prove which build a
 * map belongs to) — nothing memoizes on its identity, which is what makes
 * O(churn) possible at all. A consumer that keeps something derived from its
 * content keys on `stagedCellMapRevision` as well, which every patch and
 * rebuild below advances, and re-reads what moved through
 * `stagedCellMapChangesSince`, which every patch records at the cost of the
 * ids it touches — and lists only the ids whose membership or position it
 * changed.
 *
 * Advance this with EVERY update the cursor publishes: a skipped generation
 * leaves the patch describing a base the map no longer holds. That is
 * detected, not trusted — `previousCells` must be the array the map mirrors,
 * and any mismatch resolves through one full rebuild.
 */
export function syncCellRenderMap(
  state: CellRenderMapState,
  update: CellRenderSetUpdate,
): Map<number, Cell> {
  if (state.cells === update.cells) return state.map;
  if (state.cells !== update.previousCells) {
    state.map = cellRenderMap(update.cells);
    state.cells = update.cells;
    // A new map: its journal starts at its first revision, so no reader can
    // ask it for what changed before it existed.
    const built = bumpStagedCellMapRevision(state.map);
    stagedCellMapJournals.set(state.map, { base: built, ids: [], starts: [] });
    return state.map;
  }
  const { map } = state;
  const revision = bumpStagedCellMapRevision(map);
  let journal = stagedCellMapJournals.get(map);
  if (journal === undefined) {
    journal = { base: revision - 1, ids: [], starts: [] };
    stagedCellMapJournals.set(map, journal);
  }
  const ids = journal.ids;
  journal.starts.push(ids.length);
  // Departures first: an id the same patch removed and re-added is in
  // neither list, and a slot a departure freed is republished as a range.
  for (const id of update.exited) {
    if (map.delete(id)) ids.push(id);
  }
  // ⚠️ The journal lists what a per-id reader keys on — membership and
  // `pos_seed` — and nothing else. A range names every slot whose OCCUPANT
  // changed, and while the presentation clamp bites every sync is a rebuild
  // whose ranges are a whole-list diff: a shift moves thousands of the same
  // Cells to new slots per block (measured live: ~3,200 slots for 1–4
  // arrivals). Journalled, those emptied the journal every block and
  // re-read the stage on every rescue. A record replaced with its position
  // intact is not listed either; its position is COMPARED rather than assumed
  // unchanged: one server life gives every record of an id
  // `helix_seed_for(id)`, but a page that outlives a restart onto a binary
  // with another helix is handed the new positions on its resync.
  for (const range of update.ranges) {
    const end = range.start + range.count;
    for (let slot = range.start; slot < end; slot += 1) {
      const cell = update.cells[slot];
      const held = map.get(cell.id);
      if (held === cell) continue;
      map.set(cell.id, cell);
      if (held === undefined || !samePosSeed(held.pos_seed, cell.pos_seed)) {
        ids.push(cell.id);
      }
    }
  }
  if (
    ids.length > STAGED_CELL_MAP_JOURNAL_CAP
    || journal.starts.length > STAGED_CELL_MAP_JOURNAL_CAP
  ) {
    // Start over from here: older readers re-read the whole map.
    journal.base = revision;
    ids.length = 0;
    journal.starts.length = 0;
  }
  state.cells = update.cells;
  return map;
}

/** Compare two resolved display lists by immutable Cell identity and
 * coalesce adjacent changes into upload-friendly ranges. Full comparison is
 * retained as the canonical fallback for snapshots, skipped journals, and
 * display-budget changes. */
export function diffCellRenderSlots(
  previous: readonly Cell[],
  next: readonly Cell[],
): CellRenderDiff {
  const ranges: CellRenderRange[] = [];
  let rangeStart = -1;
  let membershipChanged = previous.length !== next.length;

  for (let index = 0; index < next.length; index += 1) {
    const before = previous[index];
    const after = next[index];
    if (before?.id !== after.id) membershipChanged = true;
    if (before !== after) {
      if (rangeStart < 0) rangeStart = index;
    } else if (rangeStart >= 0) {
      ranges.push({ start: rangeStart, count: index - rangeStart });
      rangeStart = -1;
    }
  }
  if (rangeStart >= 0) {
    ranges.push({ start: rangeStart, count: next.length - rangeStart });
  }
  return { ranges, membershipChanged };
}

/** Resolve the authoritative display list from scratch: staged members in
 * enter order (canonical-first resolution) under a display plane, or the
 * canonical insertion-order prefix as the no-display-plane fallback. Both
 * honour the presentation clamp by slicing at write time. */
function rebuildCellRenderSet(
  state: CellRenderSetState,
  cache: CellRenderCache,
  displayBudget: number,
): CellRenderSetUpdate {
  const previous = state.cells;
  const displayPlaneActive = cache.displayBudget !== null;
  const resolved: Cell[] = [];
  if (displayPlaneActive) {
    const count = Math.min(cache.displayMembers.size, displayBudget);
    if (count > 0) {
      for (const id of cache.displayMembers) {
        const cell = resolveStagedCell(cache, id);
        if (!cell) {
          noteUnresolvedStagedMember(id);
          continue;
        }
        resolved.push(cell);
        if (resolved.length >= count) break;
      }
    }
  } else {
    const count = Math.min(cache.cells.size, displayBudget);
    if (count > 0) {
      for (const cell of cache.cells.values()) {
        resolved.push(cell);
        if (resolved.length >= count) break;
      }
    }
  }

  const diff = diffCellRenderSlots(previous, resolved);
  const topologyChanged = !sameCellRenderListTopology(previous, resolved);
  const cells = (
    previous.length !== resolved.length || diff.ranges.length > 0
  ) ? resolved : previous;

  // A rebuild loses the journal, so the membership diff is recovered from the
  // two index maps — the same O(previous + next) a rebuild already pays.
  let entered: readonly number[] = EMPTY_RENDER_MEMBERS;
  let exited: readonly number[] = EMPTY_RENDER_MEMBERS;
  state.cells = cells;
  if (diff.membershipChanged) {
    const previousIndex = state.indexById;
    const nextIndex = cellRenderIndex(cells);
    const arrived: number[] = [];
    const departed: number[] = [];
    for (const cell of cells) {
      if (!previousIndex.has(cell.id)) arrived.push(cell.id);
    }
    for (const id of previousIndex.keys()) {
      if (!nextIndex.has(id)) departed.push(id);
    }
    entered = arrived;
    exited = departed;
    state.indexById = nextIndex;
  }
  state.cellsToken = cache.cellsToken;
  state.displayToken = cache.displayToken;
  state.displayPlaneActive = displayPlaneActive;
  state.displayBudget = displayBudget;
  if (topologyChanged) state.topologyVersion += 1;

  return {
    cells,
    previousCells: previous,
    ranges: diff.ranges,
    membershipChanged: diff.membershipChanged,
    entered,
    exited,
    topologyChanged,
    topologyVersion: state.topologyVersion,
    mode: 'rebuild',
  };
}

/** Advance one render-set cursor from the reducer's immediately preceding
 * cache value. Under a server display plane the display journal drives the
 * list: `entered` appends, `exited` removes by swap-from-tail (list order
 * has no consumer — the stable-slot layer downstream decouples GPU slots
 * from list order), `updated` patches indexed slots. The rebuild fallback
 * runs ONLY for reset/skipped-journal/token mismatch, a structural input
 * change, or an active presentation clamp. Without a display plane the
 * canonical prefix path applies the cache journal exactly as before. */
export function syncCellRenderSet(
  state: CellRenderSetState,
  cache: CellRenderCache,
  visibleCount: number,
): CellRenderSetUpdate {
  const displayBudget = normalizeCellDisplayBudget(visibleCount);
  const displayPlaneActive = cache.displayBudget !== null;
  const structuralInputsMatch = state.displayBudget === displayBudget
    && state.displayPlaneActive === displayPlaneActive;

  if (
    state.cellsToken === cache.cellsToken
    && state.displayToken === cache.displayToken
    && structuralInputsMatch
  ) {
    return {
      cells: state.cells,
      previousCells: state.cells,
      ranges: EMPTY_RENDER_RANGES,
      membershipChanged: false,
      entered: EMPTY_RENDER_MEMBERS,
      exited: EMPTY_RENDER_MEMBERS,
      topologyChanged: false,
      topologyVersion: state.topologyVersion,
      mode: 'unchanged',
    };
  }

  if (!displayPlaneActive) {
    return syncFallbackPrefix(state, cache, displayBudget, structuralInputsMatch);
  }

  // While the presentation clamp bites, this path's slot patches cannot
  // express membership churn against the truncated window — resolve through
  // the rebuild slice instead (see `cellRenderClampActive`).
  const clampActive = cellRenderClampActive(cache, visibleCount);
  const displayChanges = cache.displayChanges;
  const cellChanges = cache.cellChanges;
  const canonicalChainIntact = state.cellsToken === cache.cellsToken
    || (!cellChanges.reset && cellChanges.baseToken === state.cellsToken);
  const displayChainIntact = state.displayToken === cache.displayToken
    || (!displayChanges.reset && displayChanges.baseToken === state.displayToken);
  if (
    !structuralInputsMatch
    || clampActive
    || state.cellsToken === null
    || cellChanges.reset
    || displayChanges.reset
    || !canonicalChainIntact
    || !displayChainIntact
  ) {
    return rebuildCellRenderSet(state, cache, displayBudget);
  }

  const dirtySlots = new Set<number>();
  // Insertion-ordered so the published departure list keeps journal order
  // while a re-entry in the same patch can still cancel its own exit.
  const exited = new Set<number>();
  const entered: number[] = [];
  const previousCells = state.cells;
  // The slot index is patched IN PLACE. Unlike the `cells` array — whose
  // identity is published for prev/next diffing, so it must copy on write —
  // the index is never handed across a sync: the one outside reader
  // (`cellRenderOverlay`, via CellGalaxy) asks the LIVE cursor a membership
  // question and keeps nothing, and each cursor owns its own state object.
  // Cloning it bought no isolation and cost one 12K-entry Map per block.
  const indexById = state.indexById;
  let cells = previousCells;
  let cellsOwned = false;
  let indexPatched = false;
  let membershipChanged = false;
  let topologyChanged = false;

  const writableCells = () => {
    if (!cellsOwned) {
      cells = cells.slice();
      cellsOwned = true;
    }
    return cells;
  };
  // Bailing out mid-patch is the one thing the clone used to cover: the
  // rebuild recovers `entered`/`exited` by diffing against `state.indexById`,
  // which a half-applied patch no longer matches. `state.cells` is still
  // pristine (copy-on-write), so re-deriving the index from it restores
  // exactly the pre-sync pair — at the cost of one O(list) pass on a path
  // that was already rebuilding the whole list.
  const bailToRebuild = () => {
    if (indexPatched) state.indexById = cellRenderIndex(previousCells);
    return rebuildCellRenderSet(state, cache, displayBudget);
  };

  // Exits leave the list by swap-from-tail: the moved cell's slot dirties
  // and the freed tail slot disappears from the draw range.
  for (const id of displayChanges.exited) {
    const slot = indexById.get(id);
    if (slot === undefined) continue;
    exited.add(id);
    const list = writableCells();
    indexPatched = true;
    indexById.delete(id);
    const last = list.length - 1;
    if (slot !== last) {
      const moved = list[last];
      list[slot] = moved;
      indexById.set(moved.id, slot);
      dirtySlots.add(slot);
    }
    list.pop();
    membershipChanged = true;
    topologyChanged = true;
  }

  // Payload replacements of on-stage cells (death/tag of a member, resident
  // refresh) patch their indexed slot in place.
  for (const id of displayChanges.updated) {
    const slot = indexById.get(id);
    if (slot === undefined) continue;
    const after = resolveStagedCell(cache, id);
    if (!after) {
      return bailToRebuild();
    }
    const before = cells[slot];
    if (before === after) continue;
    writableCells()[slot] = after;
    dirtySlots.add(slot);
    if (!sameCellTopology(before, after)) topologyChanged = true;
  }

  for (const id of displayChanges.entered) {
    if (indexById.has(id)) continue;
    const cell = resolveStagedCell(cache, id);
    if (!cell) {
      // An enter referencing an unknown record violates the same-stream
      // ordering contract; recover through one canonical rebuild.
      return bailToRebuild();
    }
    const slot = cells.length;
    writableCells().push(cell);
    indexPatched = true;
    indexById.set(id, slot);
    dirtySlots.add(slot);
    // Removed and re-added inside one patch: the stage never lost it, so it
    // is neither an arrival nor a departure.
    if (!exited.delete(id)) entered.push(id);
    membershipChanged = true;
    topologyChanged = true;
  }

  state.cells = cells;
  state.cellsToken = cache.cellsToken;
  state.displayToken = cache.displayToken;
  if (topologyChanged) state.topologyVersion += 1;

  return {
    cells,
    previousCells,
    ranges: cellRenderRanges(dirtySlots),
    membershipChanged,
    entered,
    exited: exited.size === 0 ? EMPTY_RENDER_MEMBERS : [...exited],
    topologyChanged,
    topologyVersion: state.topologyVersion,
    mode: 'incremental',
  };
}

/** No-display-plane compatibility fallback: the canonical insertion-order
 * prefix of the display budget, journal-driven via `cellChanges` exactly as
 * the historical no-composition path. Selection visibility is the
 * overlay pool's job in both regimes, so this path carries no pinning. */
function syncFallbackPrefix(
  state: CellRenderSetState,
  cache: CellRenderCache,
  displayBudget: number,
  structuralInputsMatch: boolean,
): CellRenderSetUpdate {
  const changes = cache.cellChanges;
  if (
    !structuralInputsMatch
    || state.cellsToken === null
    || changes.reset
    || changes.orderInvalidated
    || changes.baseToken !== state.cellsToken
  ) {
    return rebuildCellRenderSet(state, cache, displayBudget);
  }

  const targetCount = Math.min(cache.cells.size, displayBudget);
  const dirtySlots = new Set<number>();
  const entered: number[] = [];
  const previousCells = state.cells;
  // Patched in place for the same reason the display-journal path is; see
  // the note there.
  const indexById = state.indexById;
  let cells = previousCells;
  let cellsOwned = false;
  let indexPatched = false;
  let membershipChanged = false;
  let topologyChanged = false;

  const writableCells = () => {
    if (!cellsOwned) {
      cells = cells.slice();
      cellsOwned = true;
    }
    return cells;
  };
  const bailToRebuild = () => {
    if (indexPatched) state.indexById = cellRenderIndex(previousCells);
    return rebuildCellRenderSet(state, cache, displayBudget);
  };

  for (const id of changes.updated) {
    const slot = indexById.get(id);
    if (slot === undefined) continue;
    const after = cache.cells.get(id);
    if (!after) {
      return bailToRebuild();
    }
    const before = cells[slot];
    if (before === after) continue;
    writableCells()[slot] = after;
    dirtySlots.add(slot);
    if (!sameCellTopology(before, after)) topologyChanged = true;
  }

  if (cells.length < targetCount) {
    for (const id of changes.born) {
      if (cells.length >= targetCount) break;
      if (indexById.has(id)) continue;
      const cell = cache.cells.get(id);
      if (!cell) continue;
      const slot = cells.length;
      writableCells().push(cell);
      indexPatched = true;
      indexById.set(id, slot);
      dirtySlots.add(slot);
      entered.push(id);
      membershipChanged = true;
      topologyChanged = true;
    }
  }

  // A missing slot means the journal cannot explain the authoritative prefix
  // (for example, a skipped external-store state).
  if (cells.length !== targetCount) {
    return bailToRebuild();
  }

  state.cells = cells;
  state.cellsToken = cache.cellsToken;
  state.displayToken = cache.displayToken;
  if (topologyChanged) state.topologyVersion += 1;

  return {
    cells,
    previousCells,
    ranges: cellRenderRanges(dirtySlots),
    membershipChanged,
    entered,
    // The canonical prefix only ever grows: a departure from it is a GC or
    // an order change, and both resolve through one rebuild.
    exited: EMPTY_RENDER_MEMBERS,
    topologyChanged,
    topologyVersion: state.topologyVersion,
    mode: 'incremental',
  };
}

// ── selected-cell overlay pool (design D4) ──────────────────────────────
// The only client-side "membership intervention" left is an interaction
// transient: the SELECTED cell may sit off-stage. It renders as an overlay
// entry APPENDED after the staged list — client-transient, never entering
// the shared display membership, never entering the passive display graph.
// Buffer allocations reserve `OVERLAY_SLOT_POOL` slots past the display
// budget for it.

export const OVERLAY_SLOT_POOL = 256;

const EMPTY_OVERLAY: Cell[] = [];

/** Resolve the bounded overlay list for a selection: the selected cell,
 * resolved canonical-first and skipped when already staged. */
export function cellRenderOverlay(
  cache: Pick<CellGalaxyCache, 'cells' | 'displayResidents'>,
  stagedIndex: ReadonlyMap<number, number>,
  selectedCellId: number | null,
  pool = OVERLAY_SLOT_POOL,
): Cell[] {
  if (selectedCellId === null || pool <= 0) return EMPTY_OVERLAY;
  if (stagedIndex.has(selectedCellId)) return EMPTY_OVERLAY;
  const cell = resolveStagedCell(cache, selectedCellId);
  if (!cell) return EMPTY_OVERLAY;
  return [cell];
}

/** True when two resolved overlay lists differ. Entries are immutable Cell
 * objects, so identity IS the content — a re-resolve that returns the same
 * record for the same selection is not a change, and the drawn list it feeds
 * stays exactly where it was. */
export function cellRenderOverlayChanged(
  previous: readonly Cell[],
  next: readonly Cell[],
): boolean {
  if (previous.length !== next.length) return true;
  for (let index = 0; index < next.length; index += 1) {
    if (previous[index] !== next[index]) return true;
  }
  return false;
}
