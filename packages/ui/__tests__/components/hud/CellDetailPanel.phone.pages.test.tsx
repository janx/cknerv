// A PHONE'S READING PLATE (T13): the register re-edited as pages a tag row
// turns. Rendered through the dossier itself, with real records, so what is
// pinned here is what a phone shows — the tag row standing where the head
// stood, each page's facts, one fact printed once, nothing set under the
// type floor, and every press doing what the desktop's does.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCellDataMemo } from '@cknerv/cache';
import type { Cell, CellLink, CellSemanticRecord, EnrichmentSourceStatus } from '@cknerv/types';
import type { ConsensusMemoryTraceReadout } from '../../../src/nerve/consensusMemoryTrace';
import type { CellIdentityProofBinding } from '../../../src/derives/cellIdentityProof.derive';

vi.mock('../../../src/components/hud/CellNucleusPortrait', () => ({
  default: () => <div data-testid="cell-nucleus-portrait" />,
}));

import CellDetailPanel from '../../../src/components/hud/CellDetailPanel';
import { createCellConstellationHandles } from '../../../src/components/hud/cellConstellationFrame';
import { HUD_COLORS, HUD_TYPE, rgba } from '../../../src/components/hud/hudTheme';
import { CONTENT_BANDS } from '../../../src/components/hud/cellFormat';
import { PLATE_ROW_RAIL_ALPHA } from '../../../src/components/hud/primitives';
import { PLATE_FACT_ROW_HEIGHT } from '../../../src/components/hud/PlatePages';

const PHONE = { specimenWidth: 158, readingWidth: 377, chipMaxWidth: 377 };
const SOURCE: EnrichmentSourceStatus = { source: 'ckbadger', status: 'ready', capabilities: ['cell_detail'], lag_blocks: 0 };

const base: Cell = {
  id: 4242, born_at_ms: 1_755_236_820_000, death_at_ms: null, birth_block: 15025566,
  tag: 'wallet', pos_seed: [0, 0, 0],
  out_point: { tx_hash: `0x9eeb${'ab'.repeat(28)}374ecbb5`, index: 0 },
  capacity: 21_700_000_000, data_hex: `0x${'59'.repeat(89)}`, data_bytes: 89,
  content_hash: `0x${'11'.repeat(32)}`, lock_kind: 'sighash', asset_kind: 'native',
  lock_shape_seed: [1, 2], type_shape_seed: null, data_shape_seed: [3, 4],
  lock_script: { code_hash: `0x${'9b'.repeat(32)}`, hash_type: 'type' },
};

const spore: Cell = {
  ...base,
  asset_kind: 'spore',
  type_shape_seed: [5, 6],
  type_script: { code_hash: `0x${'4a'.repeat(32)}`, hash_type: 'data1' },
};

const plainNoData: Cell = { ...base, data_hex: '0x', data_bytes: 0 };

function record(cell: Cell, extra: Partial<CellSemanticRecord> = {}): CellSemanticRecord {
  return {
    out_point: cell.out_point,
    source: 'ckbadger',
    as_of: { block: 15025600, hash: '0xanchor' },
    observed_at_block: cell.birth_block,
    updated_at_ms: 1,
    address: `ckb1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xws${'q'.repeat(10)}f8a2xq9k`,
    lock_script: {
      script_hash: `0x${'aa'.repeat(32)}`,
      code_hash: cell.lock_script!.code_hash,
      hash_type: 'type',
      args: `0x${'36'.repeat(20)}`,
      name: 'Default Lock',
    },
    common_knowledge: {
      total_bytes: 89,
      capacity_field_bytes: 8,
      lock_script_bytes: 53,
      type_script_bytes: 0,
      data_bytes: 28,
    },
    facets: [],
    ...extra,
  };
}

const sporeRecord = record(spore, {
  type_script: {
    script_hash: `0x${'bb'.repeat(32)}`,
    code_hash: spore.type_script!.code_hash,
    hash_type: 'data1',
    args: `0x${'c1'.repeat(32)}`,
    name: 'Spore',
  },
  facets: [
    {
      namespace: 'spore',
      kind: 'collection',
      state: 'Unicorn Club',
      attributes: [
        { key: 'role', value: 'item' },
        { key: 'collection_id', value: `0x${'2f'.repeat(32)}` },
        { key: 'live_items', value: '1234' },
        { key: 'holders', value: '567' },
      ],
    },
  ],
});

const udt: Cell = {
  ...base,
  asset_kind: 'xudt',
  type_shape_seed: [5, 6],
  type_script: { code_hash: `0x${'5d'.repeat(32)}`, hash_type: 'type' },
  data_hex: `0x${'00'.repeat(16)}`,
  data_bytes: 16,
};

const udtRecord = record(udt, {
  type_script: {
    script_hash: `0x${'cc'.repeat(32)}`,
    code_hash: udt.type_script!.code_hash,
    hash_type: 'type',
    args: `0x${'d2'.repeat(32)}`,
    name: 'xUDT',
  },
  asset: {
    standard: 'xUDT',
    symbol: 'USDI',
    name: 'Stable USD',
    amount: '1000500000',
    decimals: 6,
    type_script_hash: `0x${'cc'.repeat(32)}`,
  },
});

beforeEach(() => {
  clearCellDataMemo();
  // Reduced motion: the walk is classified at once, so the facts are
  // pressable from the first frame (the desktop tests' deterministic path).
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function phone(cell: Cell, semanticRecord: CellSemanticRecord | null, extra: Record<string, unknown> = {}) {
  return render(
    <CellDetailPanel
      cell={cell}
      handles={createCellConstellationHandles()}
      phone={PHONE}
      semanticSource={SOURCE}
      semanticPhase="ready"
      semanticRecord={semanticRecord}
      onClose={() => {}}
      {...extra}
    />,
  );
}

const plate = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-cell-constellation-panel="analysis"]')!;
const tags = (container: HTMLElement) => Array.from(
  container.querySelectorAll<HTMLElement>('[data-plate-page-tag]'),
);
const tagText = (container: HTMLElement) => tags(container).map((tag) => tag.textContent);
const openPage = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-plate-page]')!;
const factLabels = (container: HTMLElement) => Array.from(
  openPage(container).querySelectorAll<HTMLElement>('[data-plate-fact]'),
).map((fact) => fact.querySelector('span > span')?.textContent ?? '');
const fact = (container: HTMLElement, key: string) => container.querySelector<HTMLElement>(`[data-cell-reading-fact="${key}"]`)!;
const valueOf = (element: HTMLElement) => element.querySelector('[data-plate-fact-value]')?.textContent ?? '';
const turn = (container: HTMLElement, id: string) => {
  fireEvent.click(container.querySelector(`[data-plate-page-tag="${id}"]`)!);
};

/** Every piece of text on the plate, with the size it is set in — the nearest
 *  inline `font-size` up its ancestry, which is how every surface in this HUD
 *  sets type. A text with no stated size is reported as 0: the floor cannot
 *  be argued for a size nobody chose. */
function textSizes(root: HTMLElement): Array<{ text: string; px: number }> {
  const out: Array<{ text: string; px: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    if (text === '') continue;
    let element: HTMLElement | null = node.parentElement;
    let px = 0;
    while (element && element !== root.parentElement) {
      const size = element.style.fontSize;
      if (size) { px = Number.parseFloat(size); break; }
      element = element.parentElement;
    }
    out.push({ text, px });
  }
  return out;
}

describe('CellDetailPanel on a phone — the reading plate is paged (T13)', () => {
  it('stands its tag row where the head stood: no title, no close, the open page marked', () => {
    const { container } = phone(spore, sporeRecord);
    const head = container.querySelector('[data-cell-panel-head="analysis"]')!;
    expect(head.querySelector('[data-plate-page-tags]')).not.toBeNull();
    expect(head.querySelector('[data-cell-panel-title]')).toBeNull();
    expect(head.querySelector('button[aria-label="close"]')).toBeNull();
    expect(tagText(container)).toEqual(['FACTS', 'ASSET', 'SCRIPTS', 'ORIGIN', 'BYTES']);
    expect(tags(container)[0].getAttribute('aria-selected')).toBe('true');
    expect(tags(container)[0].style.boxShadow).toContain('inset 0 -2px 0');
    expect(container.querySelector('[data-plate-page-code]')?.textContent).toBe('SCAN·01');
    // The plate has no foot fade: a page fits or scrolls by its own word.
    expect(container.querySelector('[data-cell-panel-fade="analysis"]')).toBeNull();
  });

  it('makes every tag a hand\'s reach', () => {
    const { container } = phone(spore, sporeRecord);
    for (const tag of tags(container)) {
      expect(tag.style.height).toBe('44px');
      expect(tag.style.minWidth).toBe('44px');
    }
  });

  it.each([
    ['a plain Cell', base, record(base), ['FACTS', 'SCRIPTS', 'ORIGIN', 'BYTES']],
    ['a UDT Cell', udt, udtRecord, ['FACTS', 'ASSET', 'SCRIPTS', 'ORIGIN', 'BYTES']],
    ['a Spore', spore, sporeRecord, ['FACTS', 'ASSET', 'SCRIPTS', 'ORIGIN', 'BYTES']],
    ['a Cell with no data', plainNoData, record(plainNoData), ['FACTS', 'SCRIPTS', 'ORIGIN']],
  ])('turns %s through %j', (_, cell, semanticRecord, expected) => {
    const { container } = phone(cell as Cell, semanticRecord as CellSemanticRecord);
    expect(tagText(container)).toEqual(expected);
  });

  it('opens on FACTS: six facts, the headline under the kind, and a page that declares it fits', () => {
    const { container } = phone(udt, udtRecord);
    expect(openPage(container).dataset.platePage).toBe('facts');
    expect(openPage(container).dataset.platePageScroll).toBe('none');
    expect(factLabels(container)).toEqual(['ASSET', 'LOCK', 'CAPACITY', 'DATA', 'WHERE', 'COMMIT']);
    expect(fact(container, 'asset').querySelector('[data-plate-fact-aside]')?.textContent).toBe('xUDT');
    expect(valueOf(fact(container, 'asset'))).toBe('1000.5 USDI');
    expect(fact(container, 'lock').querySelector('[data-plate-fact-aside]')?.textContent).toBe('Default Lock');
    expect(valueOf(fact(container, 'lock'))).toMatch(/^ckb1qzda0c…/);
    expect(valueOf(fact(container, 'capacity'))).toBe('217 CKB');
    expect(fact(container, 'capacity').querySelector('[data-plate-fact-meter]')).not.toBeNull();
    expect(valueOf(fact(container, 'where'))).toBe('LIVE');
    expect(valueOf(fact(container, 'commit'))).toBe('#15,025,566');
    // The rows are a third of the page, at most 48 px — stated at the source,
    // because jsdom drops a `clamp()` it cannot evaluate.
    expect(PLATE_FACT_ROW_HEIGHT).toBe('clamp(38px, calc(100cqh / 3), 48px)');
  });

  it('prints the UDT\'s identity on ASSET and its amount nowhere else', () => {
    const { container } = phone(udt, udtRecord);
    turn(container, 'asset');
    expect(factLabels(container)).toEqual(['IDENTITY']);
    expect(openPage(container).textContent).not.toContain('1000.5 USDI');
  });

  it('prints the Spore\'s collection on FACTS and the rest of its cluster on ASSET', () => {
    const { container } = phone(spore, sporeRecord);
    expect(valueOf(fact(container, 'asset'))).toBe('Unicorn Club');
    turn(container, 'asset');
    expect(factLabels(container)).toEqual(['CLUSTER', 'POPULATION']);
    expect(openPage(container).textContent).not.toContain('Unicorn Club');
    expect(openPage(container).dataset.platePageScroll).toBe('auto');
  });

  it('turns to a page on a press, and the code follows the page\'s instrument', () => {
    const { container } = phone(spore, sporeRecord);
    turn(container, 'bytes');
    expect(openPage(container).dataset.platePage).toBe('bytes');
    expect(container.querySelector('[data-plate-page-code]')?.textContent).toBe('SCAN·02');
    expect(container.querySelector('[data-cell-data-reader]')).not.toBeNull();
    turn(container, 'scripts');
    expect(container.querySelector('[data-plate-page-code]')?.textContent).toBe('SCAN·01');
    expect(factLabels(container)).toEqual([
      'LOCK CODE', 'ASSET CODE', 'LOCK SCRIPT', 'ASSET SCRIPT', 'LOCK ARGS', 'ASSET ARGS',
    ]);
  });

  it('opens a new Cell on FACTS', () => {
    const { container, rerender } = phone(spore, sporeRecord);
    turn(container, 'origin');
    expect(openPage(container).dataset.platePage).toBe('origin');
    const next = { ...udt, id: 5151 };
    rerender(
      <CellDetailPanel cell={next} handles={createCellConstellationHandles()} phone={PHONE} semanticSource={SOURCE} semanticPhase="ready" semanticRecord={record(next)} onClose={() => {}} />,
    );
    expect(openPage(container).dataset.platePage).toBe('facts');
  });

  it.each(['facts', 'asset', 'scripts', 'origin', 'bytes'])(
    'sets nothing on the %s page under the section rung',
    (id) => {
      const { container } = phone(spore, sporeRecord);
      turn(container, id);
      const sizes = textSizes(plate(container));
      expect(sizes.length).toBeGreaterThan(5);
      expect(sizes.filter((entry) => entry.px < HUD_TYPE.section)).toEqual([]);
    },
  );

  it('reads an identity proof from WHERE, DATA and COMMIT, and selects every register fact, as the desktop does', () => {
    const onIdentityProofRead = vi.fn();
    const onInspectionFieldChange = vi.fn();
    const { container } = phone(base, record(base), { onIdentityProofRead, onInspectionFieldChange });
    fireEvent.click(fact(container, 'where'));
    expect(onIdentityProofRead).toHaveBeenCalledWith('address', base.id, true);
    expect(fact(container, 'where').getAttribute('aria-pressed')).toBe('true');
    expect(onInspectionFieldChange).toHaveBeenLastCalledWith('state');
    fireEvent.click(fact(container, 'commit'));
    expect(onIdentityProofRead).toHaveBeenLastCalledWith('anchor', base.id, true);
    fireEvent.click(fact(container, 'capacity'));
    expect(onInspectionFieldChange).toHaveBeenLastCalledWith('capacity');
    expect(fact(container, 'where').querySelector('[data-cell-detail-proof-mark]')?.textContent).toBe('◇');
  });

  it('copies a whole hash on a tap and says so on its own label line', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { container } = phone(spore, sporeRecord);
    turn(container, 'scripts');
    await act(async () => { fireEvent.click(fact(container, 'lock-code')); });
    expect(writeText).toHaveBeenCalledWith(spore.lock_script!.code_hash);
    expect(fact(container, 'lock-code').querySelector('[data-plate-fact-note]')?.textContent).toBe('COPIED');
  });

  it('marks every cell a tap copies with the pressable ◇ FACTS\' proofs wear, and no standing COPY word (O-23)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { container } = phone(spore, sporeRecord);
    turn(container, 'scripts');
    const copyable = Array.from(openPage(container).querySelectorAll<HTMLElement>('[data-cell-reading-copy]'));
    expect(copyable.length).toBeGreaterThanOrEqual(4);
    for (const cell of copyable) {
      const mark = cell.querySelector<HTMLElement>('[data-cell-reading-copy-mark]');
      expect(mark?.textContent, cell.dataset.cellReadingFact).toBe('◇');
      // FACTS' unread proof mark, glyph for glyph and rung for rung.
      expect(mark?.style.fontSize).toBe(`${HUD_TYPE.section}px`);
      expect(cell.textContent).not.toMatch(/\bCOPY\b/);
    }
    // A cell nothing copies wears no mark (an empty ARGS reads EMPTY).
    for (const cell of Array.from(openPage(container).querySelectorAll<HTMLElement>('[data-plate-fact]:not([data-cell-reading-copy])'))) {
      expect(cell.querySelector('[data-cell-reading-copy-mark]')).toBeNull();
    }
    // The tap still says what it did where it stands, beside the mark.
    await act(async () => { fireEvent.click(copyable[0]); });
    expect(copyable[0].querySelector('[data-plate-fact-note]')?.textContent).toBe('COPIED');
    expect(copyable[0].querySelector('[data-cell-reading-copy-mark]')?.textContent).toBe('◇');
    // FACTS keeps its own marks: the proofs, and no copy mark.
    turn(container, 'facts');
    expect(openPage(container).querySelector('[data-cell-reading-copy-mark]')).toBeNull();
    expect(openPage(container).querySelectorAll('[data-cell-detail-proof-mark]').length).toBe(3);
  });

  it('arms MEMORY TRACE from ORIGIN once the proofs are read, and the recall opens its own page', () => {
    const onTraceWrite = vi.fn();
    const origin: CellLink = {
      seq: 18, tx_hash: base.out_point.tx_hash, block: base.birth_block,
      from_ids: [1, 2], to_ids: [base.id], endpoint_anchors: [], parents: [], tag: base.tag, at_ms: 12_000,
    };
    const binding: CellIdentityProofBinding = {
      cellId: base.id, resolvedKinds: ['address', 'content', 'anchor'], phase: 'verified',
      revision: 3, changedAtMs: 100, lastResolvedKind: 'anchor', reducedMotion: true,
    };
    const props = { recentLinks: [origin], identityProofBinding: binding, onTraceWrite, traceSource: 'input' as const };
    const { container, rerender } = phone(base, record(base), props);
    turn(container, 'origin');
    expect(factLabels(container)).toEqual(['ORIGIN TX', 'BORN', 'PROOF', 'MEMORY TRACE']);
    const entry = fact(container, 'memory-trace');
    expect(entry.getAttribute('data-trace-armed')).toBe('true');
    fireEvent.click(entry);
    expect(onTraceWrite).toHaveBeenCalledWith(18);

    const readout: ConsensusMemoryTraceReadout = {
      key: `18:${base.id}:1`, targetCellId: base.id, sourceKind: 'input', stage: 'converging',
      sourceCount: 2, consumedInputs: [], arrivedSourceCount: 1, resolvedSourceCount: 0,
      evidence: [11, 12].map((sourceId, index) => ({
        sourceId, ordinal: index + 1, contentHash: `0x${String(index + 1).repeat(64)}`,
        state: index === 0 ? 'arrived' as const : 'routing' as const,
        sourceOutPoint: { tx_hash: `0x${String(index + 1).repeat(64)}`, index },
        sourceBirthBlock: 100 + index, route: [sourceId, 99, base.id], hopCount: 2, routeDurationMs: 520,
      })),
    };
    rerender(
      <CellDetailPanel cell={base} handles={createCellConstellationHandles()} phone={PHONE} semanticSource={SOURCE} semanticPhase="ready" semanticRecord={record(base)} onClose={() => {}} {...props} tracedWriteSeq={18} traceReadout={readout} />,
    );
    expect(tagText(container)).toEqual(['FACTS', 'SCRIPTS', 'ORIGIN', 'BYTES', 'TRACE']);
    expect(openPage(container).dataset.platePage).toBe('trace');
    expect(container.querySelector('[data-plate-page-code]')?.textContent).toBe('SCAN·03');
    expect(valueOf(fact(container, 'trace-count'))).toBe('1/2 ARRIVED');
    // No fourth plate on a phone: the recall is a page.
    expect(container.querySelector('[data-cell-constellation-panel="trace"]')).toBeNull();
  });

  it('leaves the desktop dossier exactly as it was', () => {
    const { container } = render(
      <CellDetailPanel cell={spore} semanticSource={SOURCE} semanticPhase="ready" semanticRecord={sporeRecord} onClose={() => {}} />,
    );
    expect(container.querySelector('[data-plate-page-tags]')).toBeNull();
    expect(container.querySelector('[data-cell-panel-title="analysis"]')?.textContent).toBe('CKBYTES ANALYSIS');
    expect(container.querySelector('[data-cell-analysis-register]')).not.toBeNull();
    expect(container.querySelector('[data-cell-panel-fade="analysis"]')).not.toBeNull();
  });
});

describe('CellDetailPanel on a phone — a family nothing could name', () => {
  /** A colour as the DOM spells it back, so a hex and an rgba compare. */
  const css = (property: 'color' | 'borderLeft', value: string) => {
    const probe = document.createElement('i');
    probe.style[property] = value;
    return probe.style[property];
  };

  it('rails it in the unlisted band and prints its word in instrument grey', () => {
    const unnamed: Cell = { ...base, lock_kind: 'other' };
    const { container } = phone(unnamed, null);
    const lock = fact(container, 'lock');
    expect(valueOf(lock)).toBe('UNLISTED');
    expect((lock.querySelector('[data-plate-fact-value]') as HTMLElement).style.color)
      .toBe(css('color', HUD_COLORS.dim));
    expect(lock.style.borderLeft)
      .toBe(css('borderLeft', `1px solid ${rgba(CONTENT_BANDS.unlisted, PLATE_ROW_RAIL_ALPHA)}`));
  });
});

describe('CellDetailPanel on a phone — BYTES at eight a row (T14)', () => {
  it('mounts the reader at eight bytes a row, in its phone dress', () => {
    const { container } = phone(spore, sporeRecord);
    turn(container, 'bytes');
    const reader = container.querySelector<HTMLElement>('[data-plate-page="bytes"] [data-cell-data-reader]')!;
    expect(reader.getAttribute('data-cell-data-reader-rows')).toBe(String(Math.ceil(89 / 8)));
    expect(reader.querySelector('[data-cell-data-reader-head="phone"]')).not.toBeNull();
    expect(reader.querySelector('[data-cell-data-reader-row="1"]')?.firstElementChild?.textContent).toBe('00008');
  });
});

describe('CellDetailPanel on a phone — a write held but not replayable', () => {
  it('states that the write is held, offers nothing to press, and promises no arming', () => {
    const origin: CellLink = {
      seq: 7, tx_hash: base.out_point.tx_hash, block: base.birth_block,
      from_ids: [], to_ids: [base.id], endpoint_anchors: [], parents: [], tag: base.tag, at_ms: 12_000,
    };
    const { container } = phone(base, null, { recentLinks: [origin] });
    turn(container, 'origin');
    const entry = fact(container, 'memory-trace');
    expect(valueOf(entry)).toBe('HELD IN MEMORY');
    expect(entry.getAttribute('data-trace-armed')).toBe('false');
    expect((entry as HTMLButtonElement).disabled).toBe(true);
    expect(entry.querySelector('[data-plate-fact-note]')).toBeNull();
    expect(openPage(container).textContent).not.toContain('VERIFY');
  });

  it('keeps a record-less ORIGIN to three rows: the clock beside the index\'s one word', () => {
    const { container } = render(
      <CellDetailPanel cell={base} handles={createCellConstellationHandles()} phone={PHONE} semanticSource={SOURCE} semanticPhase="error" semanticMessage="the enrichment source could not serve this detail" semanticRecord={null} onClose={() => {}} />,
    );
    turn(container, 'origin');
    expect(factLabels(container)).toEqual(['ORIGIN TX', 'BORN', 'INDEX']);
    expect(valueOf(fact(container, 'index-status'))).toBe('UNAVAILABLE');
  });
});
