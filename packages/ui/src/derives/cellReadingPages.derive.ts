// A PHONE'S READING PLATE, as pages (the plan's T13; the user's R5:
// "cell/peer details panel 也要重新设计梳理，更适合手机浏览").
//
// On a phone the selected Cell stands two instruments, the braid and one
// reading plate (D-9), and the plate is 171 px tall in portrait — the height
// the stage leaves, not the height the dossier would like. The desktop's
// SCAN·01 register is a column that grows with its record; a 171 px window onto
// it is a scroller with a fact cut through the middle at every stop. So the
// phone does not shrink the register: it RE-EDITS it, into pages a tag row
// turns, each one a grid of facts that fits the plate it stands on.
//
// This file is that edit, and only that: which pages a Cell has, what stands on
// each, in which order, and how wide. It is a pure function of a model the
// dossier fills from the same readings it prints on a desktop — so the split
// can be argued in a table test with no layout and no React, and the rule that
// matters most can be checked by machine: ONE FACT IS PRINTED ONCE. The
// desktop register printed the asset's kind as the ASSET fact and again in the
// identity row under it; a phone page that showed both would spend a third of
// a 124 px page saying one thing twice.
//
// The pages, in tag order (codes are identities and never positions):
//
//   FACTS    SCAN·01  six register facts, one headline each — the page a tap
//                     opens on, and the one page that must fit without a
//                     scroll for every kind of Cell.
//   ASSET    SCAN·01  the type cluster's remaining evidence, only when there
//                     is any (a plain Cell has none, and gets no tag).
//   SCRIPTS  SCAN·01  lock and type: CODE, SCRIPT, ARGS, each copied on a tap.
//   ORIGIN   SCAN·01  the transaction that made the Cell, the MEMORY TRACE
//                     entry, the index's proof block.
//   BYTES    SCAN·02  the reader — only for a Cell that holds a byte.
//   TRACE    SCAN·03  the armed recall — only while a trace is selected.
//
// Formatting that depends on how WIDE a fact stands (a hash cut to fit one
// column or two) is decided here, beside the span that decides the width.
// Everything else arrives already worded by the dossier, so a phone and a
// desktop can never disagree about what a reading says — only about where.

import type { ConsensusBraidField } from './consensusBraid.derive';
import { midTruncate } from '../components/hud/cellFormat';

export type CellReadingPageId = 'facts' | 'asset' | 'scripts' | 'origin' | 'bytes' | 'trace';

/** Tag order. A page that is absent is skipped, never a gap. */
export const CELL_READING_PAGE_ORDER: readonly CellReadingPageId[] = [
  'facts', 'asset', 'scripts', 'origin', 'bytes', 'trace',
];

export const CELL_READING_PAGE_TAG: Readonly<Record<CellReadingPageId, string>> = {
  facts: 'FACTS',
  asset: 'ASSET',
  scripts: 'SCRIPTS',
  origin: 'ORIGIN',
  bytes: 'BYTES',
  trace: 'TRACE',
};

/** Which instrument each page is a page OF. The register's four are SCAN·01's,
 *  the reader is SCAN·02, the trace SCAN·03 — the same codes their plates wear
 *  on a desktop (`PANEL_ROUTE_TAG`), because a module code is an identity and
 *  the reader who learned it on one screen keeps it on the other. */
export const CELL_READING_PAGE_CODE: Readonly<Record<CellReadingPageId, string>> = {
  facts: 'SCAN·01',
  asset: 'SCAN·01',
  scripts: 'SCAN·01',
  origin: 'SCAN·01',
  bytes: 'SCAN·02',
  trace: 'SCAN·03',
};

/** The most tags the row holds AND the module code at its right end. From the
 *  shipped faces' advance widths (Chakra Petch 700 at 10.5 px, tracking 1.4,
 *  6 px padding a side; `SCAN·01` in Share Tech Mono): five tags and the code
 *  need 335 px, which the narrowest phone plate's 343 px interior holds; six
 *  tags need 327 px alone and 387 px with the code, which no phone plate
 *  holds. A sixth tag (TRACE) only arrives with an armed recall, and a code
 *  clipped to `SCAN·0` is worse than none — the TRACE tag names its page. */
export const CELL_READING_CODE_MAX_TAGS = 5;

/** Characters of a 13 px mono value one column holds at the narrowest plate
 *  (344 px: 171.5 px a column, less its rail and 21 px of padding, at
 *  Share Tech Mono's 0.54 em). A value longer than this takes the full row
 *  rather than an ellipsis through the middle of a reading. */
export const CELL_READING_HALF_CHARS = 20;
/** …and a whole row at the same plate. */
export const CELL_READING_FULL_CHARS = 44;

export interface CellReadingFact {
  /** Stable within a Cell: what tests and the live oracle address. */
  key: string;
  label: string;
  /** The rail's colour — the fact's own accent, as on the desktop register. */
  accent: string;
  /** An empty cell that keeps a column's place (SCRIPTS, where a lock with
   *  three hashes stands beside a type with one). Prints nothing. */
  blank?: boolean;
  /** A reading on the LABEL line, in value type — the asset's kind or the
   *  lock's, once a headline has taken the value line under it. */
  aside?: string;
  asideColor?: string;
  /** The label line's right end, in label type: a hash type, a state word, a
   *  share. Never a second copy of the value. */
  note?: string;
  noteColor?: string;
  value: string;
  valueColor?: string;
  /** A record is on its way and this value line is held for it, ghosted, so
   *  the arrival fills a line rather than moving one. */
  pending?: boolean;
  title?: string;
  /** One column, or the whole row. */
  span: 1 | 2;
  /** A register fact: pressing it selects it (and reads its identity proof
   *  for WHERE, DATA and COMMIT) exactly as the desktop's six do. */
  field?: ConsensusBraidField;
  /** Pressing copies this, in full. */
  copy?: string;
  /** Pressing does what the dossier names: arm or exit the recall, or focus
   *  one evidence source of an armed one. */
  action?: 'trace' | 'evidence';
  /** For `action: 'evidence'`. */
  sourceId?: number;
  /** For an action: whether it may be pressed now. */
  enabled?: boolean;
  /** For an action that is a toggle: whether it is on. */
  on?: boolean;
  /** A 0..1 share drawn as a bar after the value (CAPACITY's budget). */
  meter?: number;
  meterColor?: string;
}

export interface CellReadingPage {
  id: CellReadingPageId;
  tag: string;
  code: string;
  facts: readonly CellReadingFact[];
  /** A page held open for a record that has not arrived: its tag stands, dim,
   *  so the row does not re-flow under the reader when the record lands. */
  pending?: boolean;
}

/** One row of the type cluster, worded by the dossier, in its desktop order. */
export type CellReadingTypeRole =
  | 'amount' | 'identity' | 'collection' | 'cluster-id' | 'population'
  | 'object' | 'composition' | 'dao-position' | 'dao-deposited'
  | 'dao-withdraw-request' | 'dao-withdrawn' | 'dao-apc' | 'dao-compensation'
  | 'facet';

export interface CellReadingTypeRow {
  role: CellReadingTypeRole;
  label: string;
  value: string;
  color?: string;
  title?: string;
  note?: string;
  noteColor?: string;
}

/** The roles that may stand on FACTS beside the asset's kind, in priority
 *  order: what a token is worth, which collection an object belongs to, where
 *  a DAO deposit stands. One of them, never two. */
export const CELL_READING_HEADLINE_ROLES: readonly CellReadingTypeRole[] = [
  'amount', 'collection', 'dao-position',
];

export interface CellReadingScript {
  /** Full 0x… hashes; the derive cuts them to the width it stands them in. */
  codeHash: string;
  hashType: string;
  scriptHash: string | null;
  args: string | null;
  /** The index's lifecycle word, printed only for the exception, in the
   *  colour the dossier gives it. */
  deprecated?: { color: string } | null;
}

export interface CellReadingOrigin {
  txHash: string;
  /** EXACT / PARTIAL / UNAVAILABLE, in the lens's own colour. */
  status: string;
  statusColor: string;
  /** `2 IN → 3 OUT`, when the retained link states it. */
  shape: string | null;
  /** The wall clock the Cell was written at, when the window holds one. */
  born: string | null;
  /** The index's anchor block (`#…`), when a record arrived. */
  proof: string | null;
  /** The index's own creation block, only when it disagrees with COMMIT. */
  created: string | null;
  fee: { value: string; title?: string } | null;
  cycles: string | null;
  consumed: { txHash: string; block: string | null } | null;
  /** The MEMORY TRACE entry, when the session still holds the creating write. */
  trace: {
    /** The consensus-memory family's colour, the affordance's rail. */
    accent: string;
    state: string;
    stateColor: string;
    title?: string;
    /** Under the state while the recall cannot be armed: what arms it. */
    caption: string | null;
    armed: boolean;
    selected: boolean;
  } | null;
  /** The enrichment's own sentence when it has no record to show… */
  statusLine: string | null;
  statusLineColor?: string;
  /** …and the one word of it that fits half a row (`NO RECORD`,
   *  `UNAVAILABLE`), for when the Cell's clock stands beside it. */
  statusWord?: string | null;
}

export interface CellReadingTrace {
  /** The recall's rail. */
  accent: string;
  stage: string;
  stageColor: string;
  /** `ARRIVED 2/3`, `VERIFIED 3/3`. */
  count: string;
  evidence: ReadonlyArray<{
    sourceId: number;
    /** `E01 ◇K02` — the ordinal and the agreement knot it binds to. */
    label: string;
    labelColor: string;
    fingerprint: string;
    state: string;
    stateColor: string;
    /** `4 HOPS · 1.2S`. */
    route: string;
    focused: boolean;
  }>;
  /** Spent inputs the ledger cannot route to, as fingerprints. */
  spent: string | null;
}

export interface CellReadingModel {
  /** A record is on its way: hold the lines it will fill. */
  pending: boolean;
  asset: {
    kind: string;
    color: string;
    /** The Cell carries a type script — the only way a type cluster can have
     *  rows, so the only Cell whose ASSET page is worth holding for. */
    typed: boolean;
    rows: readonly CellReadingTypeRow[];
  };
  lock: {
    kind: string;
    color: string;
    owner: { value: string; title: string } | null;
  };
  capacity: {
    value: string;
    title?: string;
    /** Occupied over capacity, when the record itemized the bytes. */
    utilization: number | null;
    percent: string | null;
    meterColor: string;
  };
  data: { value: string; color: string };
  where: { value: string; color: string };
  commit: { value: string };
  /** The rail colour each register fact answers in (`cellScanFactAccent`). */
  accents: Readonly<Record<ConsensusBraidField, string>>;
  scripts: {
    lock: CellReadingScript | null;
    type: CellReadingScript | null;
    lockColor: string;
    typeColor: string;
  };
  origin: CellReadingOrigin;
  bytes: boolean;
  trace: CellReadingTrace | null;
}

/** Cut a hash to the width it stands in: one column or a whole row. */
export function readingHash(hash: string, span: 1 | 2): string {
  const room = span === 2 ? CELL_READING_FULL_CHARS : CELL_READING_HALF_CHARS;
  const head = Math.ceil((room - 1) / 2);
  return midTruncate(hash, head, room - 1 - head);
}

/** Half a row for a value that fits one, the row for one that does not. */
export function readingSpan(value: string): 1 | 2 {
  return value.length > CELL_READING_HALF_CHARS ? 2 : 1;
}

function headlineOf(rows: readonly CellReadingTypeRow[]): CellReadingTypeRow | null {
  for (const role of CELL_READING_HEADLINE_ROLES) {
    const row = rows.find((candidate) => candidate.role === role);
    if (row) return row;
  }
  return null;
}

/** FACTS: six facts in three rows of two — the mock's grid, in its order
 *  (ASSET · LOCK, CAPACITY · DATA, WHERE · COMMIT). */
function factsPage(model: CellReadingModel, headline: CellReadingTypeRow | null): CellReadingFact[] {
  const { asset, lock, capacity, data, where, commit, accents } = model;
  // A record on its way may bring a headline (or an owner): the kind stands on
  // the label line from the first frame and the value line waits for it, so
  // the arrival fills a line instead of lifting the kind out of it.
  const assetHeld = headline === null && model.pending && asset.typed;
  const lockHeld = lock.owner === null && model.pending;
  const assetBase = { key: 'asset', label: 'ASSET', field: 'asset' as const, accent: accents.asset, span: 1 as const };
  const assetFact: CellReadingFact = headline
    ? {
      ...assetBase,
      aside: asset.kind,
      asideColor: asset.color,
      value: headline.value,
      valueColor: headline.color,
      title: headline.title ?? headline.value,
    }
    : assetHeld
      ? { ...assetBase, aside: asset.kind, asideColor: asset.color, value: '—', pending: true }
      : { ...assetBase, value: asset.kind, valueColor: asset.color, title: asset.kind };
  const lockBase = { key: 'lock', label: 'LOCK', field: 'lock' as const, accent: accents.lock, span: 1 as const };
  const lockFact: CellReadingFact = lock.owner
    ? { ...lockBase, aside: lock.kind, asideColor: lock.color, value: lock.owner.value, title: lock.owner.title }
    : lockHeld
      ? { ...lockBase, aside: lock.kind, asideColor: lock.color, value: '—', pending: true }
      : { ...lockBase, value: lock.kind, valueColor: lock.color, title: lock.kind };
  return [
    assetFact,
    lockFact,
    {
      key: 'capacity',
      label: 'CAPACITY',
      field: 'capacity',
      accent: accents.capacity,
      span: 1,
      value: capacity.value,
      title: capacity.title,
      ...(capacity.utilization !== null
        ? { meter: capacity.utilization, meterColor: capacity.meterColor, note: capacity.percent ?? undefined }
        : null),
    },
    { key: 'data', label: 'DATA', field: 'data', accent: accents.data, span: 1, value: data.value, valueColor: data.color },
    { key: 'where', label: 'WHERE', field: 'state', accent: accents.state, span: 1, value: where.value, valueColor: where.color },
    { key: 'commit', label: 'COMMIT', field: 'born', accent: accents.born, span: 1, value: commit.value },
  ];
}

/** ASSET: what the type cluster said that FACTS did not. */
function assetPage(
  rows: readonly CellReadingTypeRow[],
  headline: CellReadingTypeRow | null,
  accent: string,
): CellReadingFact[] {
  return rows
    .filter((row) => row !== headline)
    .map((row) => ({
      key: row.role === 'facet' ? `facet-${row.label.toLowerCase().replaceAll(' ', '-')}` : row.role,
      label: row.label,
      accent,
      value: row.value,
      valueColor: row.color,
      title: row.title ?? row.value,
      note: row.note,
      noteColor: row.noteColor,
      span: row.role === 'composition' || row.role === 'population' ? 2 : readingSpan(row.value),
    }));
}

/** SCRIPTS: each script's three hashes, lock on the left and type on the
 *  right; a Cell with one script gives it the whole row and says more of each
 *  hash. Every one copies, whole. The hash is read in body ink and the rail
 *  carries the script's colour, as the desktop's CODE rows do. */
function scriptsPage(model: CellReadingModel): CellReadingFact[] {
  const { lock, type, lockColor, typeColor } = model.scripts;
  const scripts = [
    lock ? { prefix: 'LOCK', key: 'lock', script: lock, color: lockColor } : null,
    type ? { prefix: 'ASSET', key: 'type', script: type, color: typeColor } : null,
  ].filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const span: 1 | 2 = scripts.length > 1 ? 1 : 2;
  const columns = scripts.map((entry): Array<CellReadingFact | null> => {
    const { script } = entry;
    const args = script.args?.trim() ?? null;
    const emptyArgs = args === '' || args === '0x';
    return [
      {
        key: `${entry.key}-code`,
        label: `${entry.prefix} CODE`,
        accent: entry.color,
        note: script.deprecated ? 'DEPRECATED' : script.hashType.toUpperCase(),
        noteColor: script.deprecated?.color,
        value: readingHash(script.codeHash, span),
        copy: script.codeHash,
        title: `${script.codeHash} · ${script.hashType.toUpperCase()}`,
        span,
      },
      script.scriptHash
        ? {
          key: `${entry.key}-script`,
          label: `${entry.prefix} SCRIPT`,
          accent: entry.color,
          value: readingHash(script.scriptHash, span),
          copy: script.scriptHash,
          title: script.scriptHash,
          span,
        }
        : null,
      args !== null
        ? {
          key: `${entry.key}-args`,
          label: `${entry.prefix} ARGS`,
          accent: entry.color,
          value: emptyArgs ? 'EMPTY' : readingHash(args, span),
          ...(emptyArgs ? null : { copy: args, title: args }),
          span,
        }
        : null,
    ];
  });
  // Lock and type side by side, row by row: CODE beside CODE, SCRIPT beside
  // SCRIPT. A script with fewer rows than its neighbour leaves its cell in
  // that row blank rather than pulling the next fact across the column.
  const facts: CellReadingFact[] = [];
  const depth = Math.max(0, ...columns.map((column) => column.length));
  for (let row = 0; row < depth; row += 1) {
    const cells = columns.map((column, index) => column[row] ?? {
      key: `${scripts[index].key}-blank-${row}`,
      label: '',
      accent: scripts[index].color,
      value: '',
      blank: true,
      span,
    });
    if (cells.every((cell) => cell.blank)) continue;
    facts.push(...cells);
  }
  // A blank closing the page says nothing; it only earns its cell when a fact
  // stands after it on the same row.
  while (facts.length > 0 && facts[facts.length - 1].blank) facts.pop();
  return facts;
}

/** ORIGIN: the creating transaction (copied on a tap), its shape and clock,
 *  the index's anchor, and the MEMORY TRACE entry. */
function originPage(origin: CellReadingOrigin): CellReadingFact[] {
  const accent = origin.statusColor;
  const facts: CellReadingFact[] = [{
    key: 'origin-tx',
    label: 'ORIGIN TX',
    accent,
    note: origin.status,
    noteColor: origin.statusColor,
    value: origin.shape
      ? `${midTruncate(origin.txHash, 6, 8)} · ${origin.shape}`
      : midTruncate(origin.txHash, 6, 8),
    copy: origin.txHash,
    title: origin.txHash,
    span: 2,
  }];
  // The second row: when the Cell was written, and what the index stands on
  // — its anchor block, or, with no record, why there is none. The why is the
  // enrichment's sentence when it has the row to itself, and its one word
  // beside the clock (the sentence on the word's title), so a record-less
  // ORIGIN is three rows like any other rather than a fourth that scrolls.
  const pair: CellReadingFact[] = [];
  if (origin.born) pair.push({ key: 'born', label: 'BORN', accent, value: origin.born, span: 1 });
  if (origin.proof) {
    pair.push({
      key: 'proof',
      label: 'PROOF',
      accent,
      value: origin.proof,
      title: 'ENRICHMENT ANCHOR · EVERY INDEXED FACT IS AS OF THIS BLOCK',
      span: 1,
    });
  } else if (origin.statusLine) {
    const word = origin.born && origin.statusWord ? origin.statusWord : origin.statusLine;
    pair.push({
      key: 'index-status',
      label: 'INDEX',
      accent,
      value: word,
      valueColor: origin.statusLineColor,
      title: origin.statusLine,
      span: 1,
    });
  }
  facts.push(...pair.map((fact) => ({
    ...fact,
    span: pair.length === 1 || readingSpan(fact.value) === 2 ? 2 as const : fact.span,
  })));
  if (origin.trace) {
    facts.push({
      key: 'memory-trace',
      label: 'MEMORY TRACE',
      accent: origin.trace.accent,
      note: origin.trace.caption ?? undefined,
      value: origin.trace.state,
      valueColor: origin.trace.stateColor,
      title: origin.trace.title,
      action: 'trace',
      enabled: origin.trace.armed,
      on: origin.trace.selected,
      span: 2,
    });
  }
  // What the index says about the transaction itself, and what spent the
  // Cell — present only when the index answered, and below the first three
  // rows, which is where this page may scroll.
  const tail: CellReadingFact[] = [];
  if (origin.fee) tail.push({ key: 'fee', label: 'FEE', accent, value: origin.fee.value, title: origin.fee.title, span: 1 });
  if (origin.cycles) tail.push({ key: 'cycles', label: 'CYCLES', accent, value: origin.cycles, span: 1 });
  if (origin.created) tail.push({ key: 'created', label: 'CREATED', accent, value: origin.created, span: 1 });
  facts.push(...tail.map((fact, index) => ({
    ...fact,
    span: tail.length % 2 === 1 && index === tail.length - 1 ? 2 as const : fact.span,
  })));
  if (origin.consumed) {
    const short = midTruncate(origin.consumed.txHash, 6, 8);
    facts.push({
      key: 'consumed',
      label: 'CONSUMED BY',
      accent,
      value: origin.consumed.block ? `${short} · ${origin.consumed.block}` : short,
      copy: origin.consumed.txHash,
      title: origin.consumed.txHash,
      span: 2,
    });
  }
  return facts;
}

/** TRACE: where the recall stands, then one row per evidence source. */
function tracePage(trace: CellReadingTrace): CellReadingFact[] {
  const facts: CellReadingFact[] = [
    { key: 'trace-stage', label: 'STAGE', accent: trace.accent, value: trace.stage, valueColor: trace.stageColor, span: 1 },
    { key: 'trace-count', label: 'EVIDENCE', accent: trace.accent, value: trace.count, span: 1 },
  ];
  for (const evidence of trace.evidence) {
    facts.push({
      key: `evidence-${evidence.sourceId}`,
      label: evidence.label,
      accent: evidence.labelColor,
      note: evidence.state,
      noteColor: evidence.stateColor,
      value: `${evidence.fingerprint} · ${evidence.route}`,
      action: 'evidence',
      sourceId: evidence.sourceId,
      enabled: true,
      on: evidence.focused,
      span: 2,
    });
  }
  if (trace.spent) {
    facts.push({ key: 'trace-spent', label: 'SPENT INPUTS', accent: trace.accent, value: trace.spent, title: trace.spent, span: 2 });
  }
  return facts;
}

/**
 * The pages a Cell's reading plate turns, in tag order, each with its facts.
 *
 * FACTS, SCRIPTS and ORIGIN always stand (every Cell has a lock and a creating
 * transaction). ASSET stands when the type cluster has anything FACTS did not
 * print — or, held and dim, while a record that could fill it is on its way.
 * BYTES stands for a Cell that holds a byte; its content is the reader, not
 * facts. TRACE stands while a recall is selected.
 */
export function cellReadingPages(model: CellReadingModel): CellReadingPage[] {
  const headline = headlineOf(model.asset.rows);
  const assetFacts = assetPage(model.asset.rows, headline, model.accents.asset);
  const pages: CellReadingPage[] = [];
  const add = (id: CellReadingPageId, facts: CellReadingFact[], pending = false) => {
    pages.push({
      id,
      tag: CELL_READING_PAGE_TAG[id],
      code: CELL_READING_PAGE_CODE[id],
      facts,
      ...(pending ? { pending: true } : null),
    });
  };
  add('facts', factsPage(model, headline));
  if (assetFacts.length > 0) add('asset', assetFacts);
  else if (model.pending && model.asset.typed) add('asset', [], true);
  add('scripts', scriptsPage(model));
  add('origin', originPage(model.origin));
  if (model.bytes) add('bytes', []);
  if (model.trace) add('trace', tracePage(model.trace));
  return pages;
}

/** Whether the tag row also carries the open page's module code. */
export function cellReadingShowsCode(pages: readonly CellReadingPage[]): boolean {
  return pages.length <= CELL_READING_CODE_MAX_TAGS;
}

/** The page a plate shows: the one asked for while it stands. A recall that
 *  ends takes its page with it and leaves the reader on ORIGIN, where the
 *  entry that armed it is; anything else that goes leaves FACTS. */
export function cellReadingOpenPage(
  pages: readonly CellReadingPage[],
  asked: CellReadingPageId | null,
): CellReadingPageId {
  const stands = (id: CellReadingPageId) => pages.some((page) => page.id === id && !page.pending);
  if (asked !== null && stands(asked)) return asked;
  if (asked === 'trace' && stands('origin')) return 'origin';
  return 'facts';
}
