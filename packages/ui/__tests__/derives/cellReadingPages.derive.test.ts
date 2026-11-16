// A PHONE'S READING PLATE, as pages (T13). The split is a pure function of
// the dossier's own readings, so it is argued here as a table: which pages
// each kind of Cell gets, what stands on FACTS, that one fact is printed once
// across FACTS and ASSET, and that FACTS fits the plate the stage gives it at
// every phone geometry the layout is gated on.
import { describe, expect, it } from 'vitest';
import {
  CELL_READING_CODE_MAX_TAGS,
  CELL_READING_FULL_CHARS,
  CELL_READING_HALF_CHARS,
  cellReadingOpenPage,
  cellReadingPages,
  cellReadingShowsCode,
  readingHash,
  type CellReadingFact,
  type CellReadingModel,
  type CellReadingPage,
  type CellReadingTypeRow,
} from '../../src/derives/cellReadingPages.derive';
import {
  PLATE_FACT_ROW_MAX_PX,
  PLATE_FACT_ROW_MIN_PX,
  PLATE_FACT_ROWS_PER_PAGE,
  plateFactRowPx,
  platePageHeightPx,
} from '../../src/components/hud/PlatePages';
import {
  PLATE_FACT_LINE_GAP_PX,
  PLATE_FACT_LINE_PX,
} from '../../src/components/hud/primitives';

const HASH = (byte: string) => `0x${byte.repeat(32)}`;

function model(overrides: Partial<CellReadingModel> = {}): CellReadingModel {
  return {
    pending: false,
    asset: { kind: 'Native CKB', color: '#20F0FF', typed: false, rows: [] },
    lock: {
      kind: 'Default Lock',
      color: '#20F0FF',
      owner: { value: 'ckb1qzda0c…f8a2xq9k', title: 'ckb1qzda0cfull' },
    },
    capacity: { value: '217 CKB', utilization: 0.41, percent: '41%', meterColor: '#FFD29A', title: '41% of 217 CKB' },
    data: { value: '89 B', color: '#20F0FF' },
    where: { value: 'LIVE', color: '#27FF5A' },
    commit: { value: '#15,025,566' },
    accents: {
      lock: '#20F0FF', asset: '#9D7BD8', state: '#20F0FF', born: '#FF9830', capacity: '#20F0FF', data: '#20F0FF',
    },
    scripts: {
      lock: { codeHash: HASH('9b'), hashType: 'type', scriptHash: HASH('aa'), args: `0x${'36'.repeat(20)}` },
      type: null,
      lockColor: '#20F0FF',
      typeColor: '#9D7BD8',
    },
    origin: {
      txHash: HASH('9e'),
      status: 'EXACT',
      statusColor: '#C9F8FF',
      shape: '2 IN → 3 OUT',
      born: '2026-08-15 05:47 UTC',
      proof: '#15,025,600',
      created: null,
      fee: null,
      cycles: null,
      consumed: null,
      trace: { accent: '#9D7BD8', state: 'VERIFY ◇◇◇ 0/3', stateColor: '#FFD29A', caption: 'READ WHERE · DATA · COMMIT', armed: false, selected: false },
      statusLine: null,
    },
    bytes: true,
    trace: null,
    ...overrides,
  };
}

const typedScripts = {
  lock: { codeHash: HASH('9b'), hashType: 'type', scriptHash: HASH('aa'), args: `0x${'36'.repeat(20)}` },
  type: { codeHash: HASH('4a'), hashType: 'data1', scriptHash: HASH('bb'), args: `0x${'c1'.repeat(32)}` },
  lockColor: '#20F0FF',
  typeColor: '#9D7BD8',
};

const KINDS: Record<string, CellReadingModel> = {
  plain: model(),
  udt: model({
    asset: {
      kind: 'xUDT', color: '#95EAD3', typed: true,
      rows: [
        { role: 'amount', label: 'AMOUNT', value: '1000.5 USDI', color: '#FFD29A' },
        { role: 'identity', label: 'IDENTITY', value: 'USDI · Stable USD · xUDT', color: '#FFD29A' },
      ],
    },
    scripts: typedScripts,
  }),
  spore: model({
    asset: {
      kind: 'Spore', color: '#9D7BD8', typed: true,
      rows: [
        { role: 'collection', label: 'COLLECTION', value: 'Unicorn Club', color: '#FFD29A' },
        { role: 'cluster-id', label: 'CLUSTER', value: '0x2f4e53fb…391cb4aa1', title: HASH('2f') },
        { role: 'population', label: 'POPULATION', value: '1,234 LIVE · 567 HOLDERS · 12.3 K·CKB' },
        { role: 'object', label: 'OBJECT', value: 'image/png · 6,878 B' },
        { role: 'composition', label: 'COMPOSITION', value: 'PURE CKB', color: '#27FF5A', note: '12 ON-CHAIN (12 PURE)' },
      ],
    },
    scripts: typedScripts,
  }),
  dao: model({
    asset: {
      kind: 'Nervos DAO', color: '#FFD29A', typed: true,
      rows: [
        { role: 'dao-position', label: 'POSITION', value: 'DEPOSITED', color: '#FFD29A' },
        { role: 'dao-deposited', label: 'DEPOSITED', value: '2026-08-15 05:47 UTC' },
        { role: 'dao-apc', label: 'EST APC', value: '2.31 %' },
        { role: 'dao-compensation', label: 'COMPENSATION', value: '12.04 CKB', color: '#FFD29A' },
      ],
    },
    scripts: typedScripts,
  }),
  'no data': model({ bytes: false, data: { value: 'Empty', color: '#20F0FF' } }),
  trace: model({
    origin: {
      ...model().origin,
      trace: { accent: '#9D7BD8', state: '0/2 ARRIVED', stateColor: '#FFD29A', caption: 'TAP TO EXIT', armed: true, selected: true },
    },
    trace: {
      accent: '#9D7BD8',
      stage: 'CONVERGING',
      stageColor: '#C9BAFF',
      count: '1/2 ARRIVED',
      evidence: [
        { sourceId: 11, label: 'E01 ◇K03', labelColor: '#5FD7FF', fingerprint: '1111111·1111', state: 'ARRIVED', stateColor: '#C9F8FF', route: '2 HOPS · 520 MS', focused: false },
        { sourceId: 12, label: 'E02 ◇K01', labelColor: '#FF9FD0', fingerprint: '2222222·2222', state: 'ROUTING', stateColor: '#FF9FD0', route: '2 HOPS · 600 MS', focused: true },
      ],
      spent: null,
    },
  }),
};

const ids = (pages: readonly CellReadingPage[]) => pages.map((page) => page.id);
const page = (pages: readonly CellReadingPage[], id: string) => pages.find((entry) => entry.id === id);
const printed = (facts: readonly CellReadingFact[]) => facts
  .filter((fact) => !fact.blank)
  .flatMap((fact) => [fact.value, fact.aside].filter((text): text is string => Boolean(text) && text !== '—'));

/** Rows a page's facts occupy in a two-column grid laid out in order. */
function gridRows(facts: readonly CellReadingFact[]): number {
  let rows = 0;
  let column = 0;
  for (const fact of facts) {
    if (fact.span === 2) {
      if (column !== 0) rows += 1;
      rows += 1;
      column = 0;
    } else if (column === 0) {
      column = 1;
    } else {
      rows += 1;
      column = 0;
    }
  }
  return rows + (column === 1 ? 1 : 0);
}

describe('cellReadingPages — which pages a Cell turns', () => {
  it.each([
    ['plain', ['facts', 'scripts', 'origin', 'bytes']],
    ['udt', ['facts', 'asset', 'scripts', 'origin', 'bytes']],
    ['spore', ['facts', 'asset', 'scripts', 'origin', 'bytes']],
    ['dao', ['facts', 'asset', 'scripts', 'origin', 'bytes']],
    ['no data', ['facts', 'scripts', 'origin']],
    ['trace', ['facts', 'scripts', 'origin', 'bytes', 'trace']],
  ])('gives a %s Cell %j', (kind, expected) => {
    expect(ids(cellReadingPages(KINDS[kind]))).toEqual(expected);
  });

  it('keeps every code an identity: the register\'s four are SCAN·01, BYTES SCAN·02, TRACE SCAN·03', () => {
    const pages = cellReadingPages({ ...KINDS.spore, trace: KINDS.trace.trace });
    expect(Object.fromEntries(pages.map((entry) => [entry.id, entry.code]))).toEqual({
      facts: 'SCAN·01', asset: 'SCAN·01', scripts: 'SCAN·01', origin: 'SCAN·01', bytes: 'SCAN·02', trace: 'SCAN·03',
    });
    expect(pages.map((entry) => entry.tag)).toEqual(['FACTS', 'ASSET', 'SCRIPTS', 'ORIGIN', 'BYTES', 'TRACE']);
  });

  it('carries the module code on the tag row up to five tags, and gives it up at six', () => {
    expect(CELL_READING_CODE_MAX_TAGS).toBe(5);
    expect(cellReadingShowsCode(cellReadingPages(KINDS.spore))).toBe(true);
    expect(cellReadingShowsCode(cellReadingPages({ ...KINDS.spore, trace: KINDS.trace.trace }))).toBe(false);
  });

  it('holds the ASSET tag, dim, while a record that could fill it is on its way — and only for a typed Cell', () => {
    const typedPending = cellReadingPages({ ...KINDS.udt, pending: true, asset: { ...KINDS.udt.asset, rows: [] } });
    expect(page(typedPending, 'asset')?.pending).toBe(true);
    expect(page(typedPending, 'asset')?.facts).toEqual([]);
    const plainPending = cellReadingPages({ ...KINDS.plain, pending: true });
    expect(page(plainPending, 'asset')).toBeUndefined();
  });
});

describe('cellReadingPages — FACTS', () => {
  it.each(Object.keys(KINDS))('stands six facts, two to a row, in the mock\'s order — %s', (kind) => {
    const facts = page(cellReadingPages(KINDS[kind]), 'facts')!.facts;
    expect(facts.map((fact) => fact.label)).toEqual(['ASSET', 'LOCK', 'CAPACITY', 'DATA', 'WHERE', 'COMMIT']);
    expect(facts.map((fact) => fact.field)).toEqual(['asset', 'lock', 'capacity', 'data', 'state', 'born']);
    expect(facts.every((fact) => fact.span === 1)).toBe(true);
    expect(gridRows(facts)).toBe(PLATE_FACT_ROWS_PER_PAGE);
  });

  it.each([
    ['udt', 'xUDT', '1000.5 USDI'],
    ['spore', 'Spore', 'Unicorn Club'],
    ['dao', 'Nervos DAO', 'DEPOSITED'],
  ])('prints the %s asset\'s one headline under its kind', (kind, aside, value) => {
    const asset = page(cellReadingPages(KINDS[kind]), 'facts')!.facts[0];
    expect(asset).toMatchObject({ aside, value });
  });

  it('prints a plain Cell\'s kind as the value, with no headline to make room for', () => {
    const asset = page(cellReadingPages(KINDS.plain), 'facts')!.facts[0];
    expect(asset.value).toBe('Native CKB');
    expect(asset.aside).toBeUndefined();
  });

  it('puts the lock\'s owner under its kind, and holds that line while a record is on its way', () => {
    const facts = page(cellReadingPages(KINDS.plain), 'facts')!.facts;
    expect(facts[1]).toMatchObject({ aside: 'Default Lock', value: 'ckb1qzda0c…f8a2xq9k' });
    const held = page(cellReadingPages({ ...KINDS.plain, pending: true, lock: { ...KINDS.plain.lock, owner: null } }), 'facts')!.facts;
    expect(held[1]).toMatchObject({ aside: 'Default Lock', value: '—', pending: true });
    const none = page(cellReadingPages({ ...KINDS.plain, lock: { ...KINDS.plain.lock, owner: null } }), 'facts')!.facts;
    expect(none[1]).toMatchObject({ value: 'Default Lock' });
    expect(none[1].aside).toBeUndefined();
  });

  it('draws CAPACITY\'s budget as a bar with its share, and only when the record itemized the bytes', () => {
    const capacity = page(cellReadingPages(KINDS.plain), 'facts')!.facts[2];
    expect(capacity).toMatchObject({ value: '217 CKB', meter: 0.41, note: '41%' });
    const bare = page(cellReadingPages(model({ capacity: { value: '61 CKB', utilization: null, percent: null, meterColor: '#FFD29A' } })), 'facts')!.facts[2];
    expect(bare.meter).toBeUndefined();
    expect(bare.note).toBeUndefined();
  });

  it.each([
    ['393×852', 171],
    ['393×659', 171],
    ['360×668', 171],
    ['852×393', 219],
  ])('fits the reading plate without a scroll at %s (plate %i px)', (_, plateHeight) => {
    const room = platePageHeightPx(plateHeight);
    const row = plateFactRowPx(room);
    // Three rows of a third of the page, never taller than 48: whatever the
    // plate, they fit it…
    expect(PLATE_FACT_ROWS_PER_PAGE * row).toBeLessThanOrEqual(room + 1e-9);
    // …and each row holds a label line and a value line with air around them.
    expect(row).toBeGreaterThanOrEqual(PLATE_FACT_LINE_PX * 2 + PLATE_FACT_LINE_GAP_PX + 8);
    expect(row).toBeLessThanOrEqual(PLATE_FACT_ROW_MAX_PX);
  });

  it('states the room it is given: 124 px under the tags in portrait, 172 on its side', () => {
    expect(platePageHeightPx(171)).toBe(124);
    expect(platePageHeightPx(219)).toBe(172);
    expect(plateFactRowPx(124)).toBeCloseTo(41.33, 2);
    expect(plateFactRowPx(172)).toBe(48);
    expect(PLATE_FACT_ROW_MIN_PX).toBe(PLATE_FACT_LINE_PX * 2 + PLATE_FACT_LINE_GAP_PX + 8);
  });
});

describe('cellReadingPages — one fact, printed once', () => {
  it.each(Object.keys(KINDS))('prints nothing twice across FACTS and ASSET — %s', (kind) => {
    const pages = cellReadingPages(KINDS[kind]);
    const facts = page(pages, 'facts')!.facts;
    const asset = page(pages, 'asset')?.facts ?? [];
    const keys = [...facts, ...asset].map((fact) => fact.key);
    expect(new Set(keys).size).toBe(keys.length);
    const words = printed([...facts, ...asset]);
    expect(words.filter((word, index) => words.indexOf(word) !== index)).toEqual([]);
  });

  it('moves the headline to FACTS and leaves the rest of the type cluster on ASSET', () => {
    const spore = page(cellReadingPages(KINDS.spore), 'asset')!.facts;
    expect(spore.map((fact) => fact.key)).toEqual(['cluster-id', 'population', 'object', 'composition']);
    const udt = page(cellReadingPages(KINDS.udt), 'asset')!.facts;
    expect(udt.map((fact) => fact.key)).toEqual(['identity']);
    const dao = page(cellReadingPages(KINDS.dao), 'asset')!.facts;
    expect(dao.map((fact) => fact.key)).toEqual(['dao-deposited', 'dao-apc', 'dao-compensation']);
  });

  it('takes AMOUNT over COLLECTION over a DAO position, and one only', () => {
    const rows: CellReadingTypeRow[] = [
      { role: 'dao-position', label: 'POSITION', value: 'DEPOSITED' },
      { role: 'collection', label: 'COLLECTION', value: 'Unicorn Club' },
      { role: 'amount', label: 'AMOUNT', value: '5 NTT' },
    ];
    const pages = cellReadingPages(model({ asset: { kind: 'xUDT', color: '#95EAD3', typed: true, rows } }));
    expect(page(pages, 'facts')!.facts[0].value).toBe('5 NTT');
    expect(page(pages, 'asset')!.facts.map((fact) => fact.value)).toEqual(['DEPOSITED', 'Unicorn Club']);
  });

  it('gives a value too long for one column the whole row, and the two long readings always', () => {
    const spore = page(cellReadingPages(KINDS.spore), 'asset')!.facts;
    const span = Object.fromEntries(spore.map((fact) => [fact.key, fact.span]));
    expect(span).toEqual({ 'cluster-id': 1, population: 2, object: 1, composition: 2 });
  });
});

describe('cellReadingPages — SCRIPTS', () => {
  it('stands lock and type side by side, CODE beside CODE, every hash copied whole', () => {
    const facts = page(cellReadingPages(KINDS.spore), 'scripts')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual([
      'lock-code', 'type-code', 'lock-script', 'type-script', 'lock-args', 'type-args',
    ]);
    expect(facts.every((fact) => fact.span === 1)).toBe(true);
    expect(facts.map((fact) => fact.copy)).toEqual([
      HASH('9b'), HASH('4a'), HASH('aa'), HASH('bb'), `0x${'36'.repeat(20)}`, `0x${'c1'.repeat(32)}`,
    ]);
    expect(facts.every((fact) => fact.value.length <= CELL_READING_HALF_CHARS)).toBe(true);
    expect(facts.map((fact) => fact.note ?? null)).toEqual(['TYPE', 'DATA1', null, null, null, null]);
    expect(gridRows(facts)).toBe(3);
  });

  it('gives a lone lock the whole row and more of every hash', () => {
    const facts = page(cellReadingPages(KINDS.plain), 'scripts')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual(['lock-code', 'lock-script', 'lock-args']);
    expect(facts.every((fact) => fact.span === 2)).toBe(true);
    expect(facts.every((fact) => fact.value.length <= CELL_READING_FULL_CHARS)).toBe(true);
    expect(facts[0].value.length).toBeGreaterThan(CELL_READING_HALF_CHARS);
  });

  it('says EMPTY for args that are not there, and copies nothing for them', () => {
    const facts = page(cellReadingPages(model({
      scripts: { ...KINDS.plain.scripts, lock: { ...KINDS.plain.scripts.lock!, args: '0x' } },
    })), 'scripts')!.facts;
    expect(facts[2]).toMatchObject({ key: 'lock-args', value: 'EMPTY' });
    expect(facts[2].copy).toBeUndefined();
  });

  it('prints only the canonical CODE rows when no record arrived', () => {
    const facts = page(cellReadingPages(model({
      scripts: {
        ...typedScripts,
        lock: { ...typedScripts.lock, scriptHash: null, args: null },
        type: { ...typedScripts.type, scriptHash: null, args: null },
      },
    })), 'scripts')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual(['lock-code', 'type-code']);
  });

  it('keeps a column\'s place when one script has fewer rows than its neighbour', () => {
    const facts = page(cellReadingPages(model({
      scripts: { ...typedScripts, type: { ...typedScripts.type, scriptHash: null, args: null } },
    })), 'scripts')!.facts;
    expect(facts.map((fact) => (fact.blank ? 'blank' : fact.key))).toEqual([
      'lock-code', 'type-code', 'lock-script', 'blank', 'lock-args',
    ]);
  });
});

describe('cellReadingPages — ORIGIN', () => {
  it('leads with the creating transaction, copied whole, then its clock and the index anchor, then MEMORY TRACE', () => {
    const facts = page(cellReadingPages(KINDS.plain), 'origin')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual(['origin-tx', 'born', 'proof', 'memory-trace']);
    expect(facts[0]).toMatchObject({ copy: HASH('9e'), note: 'EXACT', span: 2 });
    expect(facts[0].value).toBe('0x9e9e…9e9e9e9e · 2 IN → 3 OUT');
    expect(facts[3]).toMatchObject({ action: 'trace', enabled: false, note: 'READ WHERE · DATA · COMMIT' });
    // Three rows: it fits the portrait page, as FACTS does.
    expect(gridRows(facts)).toBe(3);
  });

  it('prints the transaction\'s shape once — on ORIGIN TX, never again on the trace entry', () => {
    const facts = page(cellReadingPages(KINDS.plain), 'origin')!.facts;
    expect(facts.filter((fact) => fact.value.includes('IN → '))).toHaveLength(1);
  });

  it('lets the index\'s own evidence follow, where the page may scroll', () => {
    const facts = page(cellReadingPages(model({
      origin: {
        ...model().origin,
        fee: { value: '1,234 SHANNONS' },
        cycles: '2,410,331',
        consumed: { txHash: HASH('77'), block: '#15,100,000' },
      },
    })), 'origin')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual([
      'origin-tx', 'born', 'proof', 'memory-trace', 'fee', 'cycles', 'consumed',
    ]);
    expect(facts.at(-1)).toMatchObject({ copy: HASH('77'), span: 2 });
  });
});

describe('cellReadingPages — TRACE, and which page stands open', () => {
  it('stands the recall\'s stage and count, then one pressable row per evidence source', () => {
    const facts = page(cellReadingPages(KINDS.trace), 'trace')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual(['trace-stage', 'trace-count', 'evidence-11', 'evidence-12']);
    expect(facts[3]).toMatchObject({ action: 'evidence', sourceId: 12, on: true, note: 'ROUTING', span: 2 });
  });

  it('opens what was asked while it stands, ORIGIN when a recall it opened ends, FACTS otherwise', () => {
    const plain = cellReadingPages(KINDS.plain);
    expect(cellReadingOpenPage(plain, null)).toBe('facts');
    expect(cellReadingOpenPage(plain, 'scripts')).toBe('scripts');
    expect(cellReadingOpenPage(plain, 'trace')).toBe('origin');
    expect(cellReadingOpenPage(plain, 'asset')).toBe('facts');
    const held = cellReadingPages({ ...KINDS.udt, pending: true, asset: { ...KINDS.udt.asset, rows: [] } });
    expect(cellReadingOpenPage(held, 'asset')).toBe('facts');
  });

  it('cuts a hash to the width it stands in', () => {
    const hash = HASH('ab');
    expect(readingHash(hash, 1)).toHaveLength(CELL_READING_HALF_CHARS);
    expect(readingHash(hash, 2)).toHaveLength(CELL_READING_FULL_CHARS);
    expect(readingHash('0x1234', 1)).toBe('0x1234');
  });
});

describe('cellReadingPages — ORIGIN with no record', () => {
  const recordless = (born: string | null) => model({
    origin: {
      ...model().origin,
      born,
      proof: null,
      statusLine: 'the enrichment source could not serve this detail',
      statusLineColor: '#FF3B3B',
      statusWord: 'UNAVAILABLE',
    },
  });

  it('says why beside the clock in one word, and keeps the page to three rows', () => {
    const facts = page(cellReadingPages(recordless('2026-11-16 18:03 UTC')), 'origin')!.facts;
    expect(facts.map((fact) => fact.key)).toEqual(['origin-tx', 'born', 'index-status', 'memory-trace']);
    expect(facts[2]).toMatchObject({ value: 'UNAVAILABLE', title: 'the enrichment source could not serve this detail', span: 1 });
    expect(gridRows(facts)).toBe(3);
  });

  it('gives the whole sentence the row when there is no clock to stand beside', () => {
    const facts = page(cellReadingPages(recordless(null)), 'origin')!.facts;
    expect(facts[1]).toMatchObject({ key: 'index-status', value: 'the enrichment source could not serve this detail', span: 2 });
    expect(gridRows(facts)).toBe(3);
  });
});
