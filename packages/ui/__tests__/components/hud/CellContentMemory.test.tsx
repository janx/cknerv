import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { CellSemanticRecord, EnrichmentSourceStatus } from '@cknerv/types';
import CellContentMemory, {
  CELL_CONTENT_ANALYSIS_RESERVED_PX,
  READING_DECODE_LINE_PX,
  READING_GUESS_ROW_PX,
  READING_SEGMENT_ROW_PX,
  READING_SLOT_CHROME_PX,
  READING_STATUS_LINE_PX,
  READING_TALLEST_DECODE_ROWS,
  cellContentReadingLayout,
  type CellContentReadingInput,
} from '../../../src/components/hud/CellContentMemory';
import { PLATE_ROW_HOT_WASH_ALPHA, PLATE_ROW_SELECTED_WASH_ALPHA } from '../../../src/components/hud/primitives';

afterEach(() => { cleanup(); });

const source: EnrichmentSourceStatus = {
  source: 'ckbadger',
  status: 'ready',
  capabilities: ['cell_detail'],
  lag_blocks: 0,
};

const DATA_HEX = `0x7b2261223a317d${'00'.repeat(33)}`;

function record(): CellSemanticRecord {
  return {
    out_point: { tx_hash: `0x${'ab'.repeat(32)}`, index: 2 },
    source: 'ckbadger',
    as_of: { block: 16204800, hash: '0xanchor' },
    observed_at_block: 16204800,
    updated_at_ms: 1,
    asset: {
      type_script_hash: '0xtype',
      symbol: 'NTT',
      name: 'Nervos Test Token',
      standard: 'xUDT',
      amount: '12345',
      decimals: 2,
    },
    content: {
      data_hex: DATA_HEX,
      total_bytes: 40,
      deterministic: {
        kind: 'json_document',
        summary: 'UTF-8 JSON object decoded from Cell data',
        segments: [
          {
            start_byte: 0,
            end_byte: 1,
            label: 'object_start',
            value: '{',
            meaning: 'JSON object opening delimiter',
          },
          {
            start_byte: 1,
            end_byte: 7,
            label: 'document_body',
            value: '"a":1}',
            meaning: 'JSON body',
          },
        ],
      },
      heuristics: [
        {
          kind: 'text_encoding',
          confidence: 'high',
          reason: 'valid UTF-8',
          mime_type: 'application/json',
          value: '{"a":1}',
        },
      ],
    },
    facets: [
      {
        namespace: 'ckb',
        kind: 'dao',
        state: 'deposit',
        attributes: [{ key: 'deposit_block', value: '16204800', unit: 'block' }],
      },
    ],
  } as CellSemanticRecord;
}

/** Every stage row the window stages, in the order it stages them. */
function stageRows(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll('[data-cell-content-reveal-item]'),
  ) as HTMLElement[];
}

function displays(container: HTMLElement): string[] {
  return (Array.from(container.querySelectorAll('*')) as HTMLElement[])
    .map((node) => node.style.display);
}

describe('CellContentMemory reveal staging', () => {
  it('lays every stage out from the first frame and stages only the ink', () => {
    const { container, rerender } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={0}
      />,
    );

    const section = container.querySelector(
      '[data-cell-content-memory]',
    ) as HTMLElement;
    // Nothing is read yet — and everything is already standing where it will
    // stand when it is. A row that mounts late is a row that pushed the rest
    // of the card down while somebody was reading it.
    expect(section.dataset.cellContentRevealCount).toBe('0');
    expect(section.style.display).toBe('block');
    const dark = stageRows(container);
    expect(dark.length).toBeGreaterThanOrEqual(2);
    for (const row of dark) {
      expect(row.style.display).not.toBe('none');
      expect(row.style.opacity).toBe('0.18');
      expect(row.style.pointerEvents).toBe('none');
      expect(row.getAttribute('aria-hidden')).toBe('true');
    }
    const geometryWhileDark = displays(container);

    rerender(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
      />,
    );
    expect(section.dataset.cellContentRevealState).toBe('resolved');
    for (const row of stageRows(container)) {
      expect(row.style.opacity).toBe('1');
      expect(row.style.pointerEvents).toBe('auto');
      expect(row.getAttribute('aria-hidden')).toBeNull();
    }
    // Same elements, same display values: the reveal changed ink only.
    expect(displays(container)).toEqual(geometryWhileDark);
  });

  it('walks the stages one at a time without moving the ones behind it', () => {
    const frames = [0, 0.25, 0.5, 0.75, 1].map((reveal) => {
      cleanup();
      const { container } = render(
        <CellContentMemory
          dataHex={DATA_HEX}
          source={source}
          phase="ready"
          record={record()}
          reveal={reveal}
          onSegmentFocus={() => {}}
        />,
      );
      const section = container.querySelector(
        '[data-cell-content-memory]',
      ) as HTMLElement;
      return {
        count: Number(section.dataset.cellContentRevealCount),
        displays: displays(container),
        lit: stageRows(container)
          .filter((row) => row.style.opacity === '1').length,
      };
    });

    // The walk really does advance, over the two stages this record brings —
    // DECODE and the segment rows — at `floor(progress × 2 + 0.45)`. It was
    // five: VALUE and ROLE went to the register that already spelled them, and
    // the heuristic cannot stage beside a decode any more.
    expect(frames.map((frame) => frame.count)).toEqual([0, 0, 1, 1, 2]);
    expect(frames[4].lit).toBeGreaterThan(frames[0].lit);
    // …and never once by laying anything out differently.
    for (const frame of frames) {
      expect(frame.displays).toEqual(frames[0].displays);
      expect(frame.displays).not.toContain('none');
    }
  });

  it('hands over the segment rows only once the decode is read', () => {
    const onSegmentFocus = vi.fn();
    const { container, rerender } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={0}
        onSegmentFocus={onSegmentFocus}
      />,
    );
    const row = (index: number) => container.querySelector(
      `[data-cell-content-segment="${index}"]`,
    ) as HTMLButtonElement;

    // Both segments are on screen from the first frame — the stepper that
    // showed one at a time is gone — and both are readable-but-inert until the
    // walk reaches the stage that names them.
    expect(container.textContent).toContain('OBJECT START');
    expect(container.textContent).toContain('DOCUMENT BODY');
    expect(row(0).disabled).toBe(true);
    expect(row(1).disabled).toBe(true);
    expect(row(1).style.pointerEvents).toBe('none');
    expect(row(1).style.opacity).toBe('0.4');
    fireEvent.click(row(1));
    expect(onSegmentFocus).not.toHaveBeenCalled();

    rerender(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
        onSegmentFocus={onSegmentFocus}
      />,
    );
    expect(row(1).disabled).toBe(false);
    expect(row(1).style.opacity).toBe('1');
    fireEvent.click(row(1));
    // The row does not select anything here — it POINTS, at bytes on another
    // surface — so what it hands over is the index and nothing else.
    expect(onSegmentFocus).toHaveBeenCalledWith(1);
  });

  it('presses the row the card says the reader is standing on', () => {
    const { container, rerender } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
        focusedSegment={1}
        onSegmentFocus={() => {}}
      />,
    );
    const row = (index: number) => container.querySelector(
      `[data-cell-content-segment="${index}"]`,
    ) as HTMLButtonElement;

    expect(row(0).getAttribute('aria-pressed')).toBe('false');
    expect(row(1).getAttribute('aria-pressed')).toBe('true');
    expect(row(1).getAttribute('data-cell-content-segment-range')).toBe('1:7');

    // A byte click down in the reader takes the focus away, and the row
    // unpresses — the window never remembered a press of its own.
    rerender(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
        focusedSegment={null}
        onSegmentFocus={() => {}}
      />,
    );
    expect(row(1).getAttribute('aria-pressed')).toBe('false');
  });

  it('prints no byte of the payload anywhere', () => {
    // The user's direction of 2026-09-05: 「cell detail 中原有的 cell data hex
    // reading 可以去掉，避免 UX 冗余」. CKBYTES under the CELL SCAN square draws
    // every byte with an offset and its ASCII; thirty-two of them drawn again
    // up here, with neither, were the redundancy.
    const { container } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
      />,
    );
    expect(container.querySelector('[data-cell-content-raw]')).toBeNull();
    expect(container.querySelector('[data-cell-content-bytes]')).toBeNull();
    expect(container.querySelectorAll('[data-cell-content-byte]')).toHaveLength(0);
    expect(container.querySelector('[data-cell-content-ascii]')).toBeNull();
    expect(container.querySelector('[data-cell-content-read-all]')).toBeNull();
    expect(container.textContent).not.toContain('ASCII');
    expect(container.textContent).not.toContain('READ ALL');
    expect(container.textContent).not.toContain('OBSERVED');
    expect(container.textContent).not.toContain('INDEX ANALYSIS');
    // …and what a segment row says instead: where the bytes are, how many, and
    // what they decoded to.
    expect(container.querySelector('[data-cell-content-segment="1"]')?.textContent)
      .toBe('DOCUMENT BODY[1..7) · 6 B"a":1}');
  });

  // An empty output renders NOTHING here. The window's job is to say what the
  // bytes are; with no bytes, the DATA fact above it in the dossier already
  // reads `Empty`, and a `CONTENT · EMPTY  0 B` line under it was the same
  // absence stated a second and third time. Nothing to reveal means nothing
  // to restack either, at either end of the walk.
  it('renders no window at all for a validly empty output', () => {
    const { container, rerender } = render(
      <CellContentMemory dataHex="0x" reveal={0} />,
    );
    expect(container.querySelector('[data-cell-content-memory]')).toBeNull();
    expect(container.textContent).toBe('');

    rerender(<CellContentMemory dataHex="0x" reveal={1} />);
    expect(container.querySelector('[data-cell-content-memory]')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('holds the analysis rows\' height while the record is still on its way', () => {
    const { container, rerender } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={{ ...source, status: 'syncing' }}
        phase="loading"
        pending
        reveal={1}
      />,
    );
    const zone = () => container.querySelector(
      '[data-cell-content-analysis]',
    ) as HTMLElement;

    // Pending, the zone shows one status line and holds the rest of the room
    // DECODE and seven segment rows will need.
    expect(zone().dataset.cellContentAnalysisReserved).toBe('true');
    expect(zone().style.minHeight)
      .toBe(`${CELL_CONTENT_ANALYSIS_RESERVED_PX}px`);
    expect(container.textContent)
      .toContain('RESOLVING INDEXED CONTENT ANALYSIS');

    // It lands: the rows take the room that was held for them, and the
    // reservation drops ONCE rather than stacking under them.
    rerender(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
      />,
    );
    expect(zone().dataset.cellContentAnalysisReserved).toBeUndefined();
    expect(zone().style.minHeight).toBe('');
    expect(container.querySelector('[data-cell-content-segment="0"]'))
      .not.toBeNull();
  });

  it('reserves nothing once the answer is in, however it came out', () => {
    // Resolved absent is an answer: nothing more is expected, so nothing is
    // held. Same for a record that arrived — pending is the parent's verdict,
    // and a record beside it means the verdict is stale.
    const { container, rerender } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="unavailable"
        pending={false}
        reveal={1}
      />,
    );
    const zone = () => container.querySelector(
      '[data-cell-content-analysis]',
    ) as HTMLElement;
    expect(zone().style.minHeight).toBe('');

    rerender(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        pending
        reveal={1}
      />,
    );
    expect(zone().style.minHeight).toBe('');
  });

  it('renders nothing at all for a Cell nobody indexed', () => {
    // ⭐ NO INDEX, NO WINDOW (2026-09-05). This used to open a `DIRECT NODE ·
    // RAW` hex view — CKBYTES' own ancestor — for the ~98% of Cells no index
    // has answered for. The reader under the CELL SCAN square draws all of
    // those bytes now, with offsets and ASCII and the whole payload behind
    // them, so what was left up here was a heading over nothing.
    const { container } = render(
      <CellContentMemory dataHex="0xdeadbeefcafe1234567890" reveal={1} />,
    );
    expect(container.querySelector('[data-cell-content-memory]')).toBeNull();
    expect(container.textContent).toBe('');
    expect(container.textContent).not.toContain('DIRECT NODE');
  });
});

// ——— The rows, and where they send the reader ——————————————————————————————
//
// The window used to page: `‹ W 1/2 ›`, thirty-two bytes at a time, through the
// bytes the browser happened to be holding — then a fixed preview with a
// `READ ALL` door beside it. Both are gone. CKBYTES stands under the CELL SCAN
// square for every Cell that holds a byte, so there is nothing to open and
// nothing to preview; what this window has instead is the table of contents,
// one row per decoded segment, and a press moves the reader.

describe('CellContentMemory segment rows', () => {
  /** 64 bytes, so the second segment begins well past anything a preview
   *  would ever have shown — which is no longer a distinction the window
   *  makes, and that is what this fixture is here to pin. */
  const FAR_DATA_HEX = `0x7b2261223a317d${'00'.repeat(57)}`;

  function farRecord(): CellSemanticRecord {
    const base = record();
    return {
      ...base,
      content: {
        ...base.content!,
        data_hex: FAR_DATA_HEX,
        total_bytes: 64,
        deterministic: {
          kind: 'json_document',
          summary: 'UTF-8 JSON object decoded from Cell data',
          segments: [
            {
              start_byte: 0,
              end_byte: 1,
              label: 'object_start',
              value: '{',
              meaning: 'JSON object opening delimiter',
            },
            {
              start_byte: 40,
              end_byte: 64,
              label: 'extension_payload',
              value: '0x00…',
              meaning: 'xUDT extension data',
            },
          ],
        },
      },
    } as CellSemanticRecord;
  }

  it('lists every segment, however far into the payload it starts', () => {
    const onSegmentFocus = vi.fn();
    const { container } = render(
      <CellContentMemory
        dataHex={FAR_DATA_HEX}
        source={source}
        phase="ready"
        record={farRecord()}
        reveal={1}
        onSegmentFocus={onSegmentFocus}
      />,
    );

    const rows = container.querySelectorAll('[data-cell-content-segment]');
    expect(rows).toHaveLength(2);
    expect(container.textContent).toContain('OBJECT START');
    expect(container.textContent).toContain('EXTENSION PAYLOAD');
    // A segment starting at byte 40 was once "outside the preview" and had to
    // be handed over with an apology. There is no preview and no apology: the
    // row states its range, and the reader below has all 64 bytes.
    expect(container.textContent).not.toContain('DECODE RANGE OUTSIDE THE PREVIEW');
    expect(rows[1].getAttribute('data-cell-content-segment-range')).toBe('40:64');

    fireEvent.click(rows[1]);
    expect(onSegmentFocus).toHaveBeenCalledWith(1);
  });

  it('answers a hand as the facts above it do: a rail, and a wash that fades', () => {
    const draw = (focusedSegment: number | null) => (
      <CellContentMemory
        dataHex={FAR_DATA_HEX}
        source={source}
        phase="ready"
        record={farRecord()}
        reveal={1}
        focusedSegment={focusedSegment}
        onSegmentFocus={() => {}}
      />
    );
    const { container, rerender } = render(draw(null));
    const row = container.querySelector<HTMLElement>('[data-cell-content-segment="1"]')!;
    const wash = row.querySelector<HTMLElement>('[data-hud-wash]')!;
    expect(wash).not.toBeNull();
    // The wash is the row's last child: the dot still leads it.
    expect(row.lastElementChild).toBe(wash);
    expect(Number(wash.style.opacity)).toBe(0);
    const rail = row.style.borderLeftColor;
    expect(rail).not.toBe('');

    const enter = (pointerType: string) => {
      const event = new MouseEvent('pointerover', { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      fireEvent(row, event);
    };
    // A finger's tap is not a hover…
    enter('touch');
    expect(Number(wash.style.opacity)).toBe(0);
    fireEvent(row, new MouseEvent('pointerout', { bubbles: true }));
    // …a mouse's is: half the wash, and the rail at full.
    enter('mouse');
    expect(Number(wash.style.opacity)).toBe(PLATE_ROW_HOT_WASH_ALPHA);
    expect(row.style.borderLeftColor).not.toBe(rail);
    fireEvent(row, new MouseEvent('pointerout', { bubbles: true }));
    expect(row.style.borderLeftColor).toBe(rail);
    // The pressed row holds the whole wash, through the same child.
    rerender(draw(1));
    expect(Number(wash.style.opacity)).toBe(PLATE_ROW_SELECTED_WASH_ALPHA);
    expect(row.style.transition).toContain('border-color');
    expect(row.style.transition).not.toMatch(/(?<![\w-])background(?![\w-])/);
  });

  it('puts the steppers on the control class, so they brighten under a hand and on a press', () => {
    const base = record();
    const guesses = {
      ...base,
      content: {
        ...base.content!,
        deterministic: undefined,
        heuristics: [
          { kind: 'text_encoding', confidence: 'high', reason: 'valid UTF-8', mime_type: 'application/json' },
          { kind: 'binary', confidence: 'low', reason: 'entropy' },
        ],
      },
    } as CellSemanticRecord;
    const { container } = render(
      <CellContentMemory dataHex={DATA_HEX} source={source} phase="ready" record={guesses} reveal={1} />,
    );
    const steppers = Array.from(container.querySelectorAll<HTMLButtonElement>('[aria-label$=" heuristic"]'));
    expect(steppers.map((button) => button.getAttribute('aria-label'))).toEqual(['previous heuristic', 'next heuristic']);
    for (const button of steppers) expect(button.classList.contains('cknerv-hud-control-button')).toBe(true);
  });

  it('lists the segments for a window nobody wired a reader to', () => {
    // The tuning lab and a bare-window test render this component with no
    // reader behind it. The rows are the READING and stay; only the press has
    // nowhere to go, and a press with nowhere to go is a no-op rather than a
    // throw.
    const { container } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
      />,
    );
    const row = container.querySelector(
      '[data-cell-content-segment="0"]',
    ) as HTMLButtonElement;
    expect(row).not.toBeNull();
    expect(() => fireEvent.click(row)).not.toThrow();
  });
});


// ——— The height the reader is handed ——————————————————————————————————————
//
// The window stands in CKBYTES now (2026-09-08), over the dump, and the dump's
// row count is `floor((plate − 288 − (62 + THIS)) / 13.5)` — computed by the
// PANEL, a frame before this window exists to be measured. So the height is a
// pure function of the record, the same function answers whether there is a
// window at all, and both of those are pinned here: a number that drifted from
// what the window actually draws is a dump one row too tall and a foot line
// clipped by the bottom of a zone that hides its overflow.

describe('cellContentReadingLayout', () => {
  /** A decode with `count` fields, which is `count` segment rows. */
  function decoded(count: number): CellSemanticRecord {
    const base = record();
    return {
      ...base,
      content: {
        ...base.content!,
        deterministic: {
          kind: 'spore_cell',
          summary: 'molecule-encoded payload',
          segments: Array.from({ length: count }, (_, index) => ({
            start_byte: index * 4,
            end_byte: index * 4 + 4,
            label: `field_${index}`,
            value: String(index),
            meaning: `field ${index}`,
          })),
        },
      },
    } as CellSemanticRecord;
  }

  /** No decode, one guess — the stack a card offers when it has nothing
   *  better. */
  function guessed(): CellSemanticRecord {
    const base = record();
    return {
      ...base,
      content: {
        ...base.content!,
        deterministic: undefined,
        heuristics: [{
          kind: 'text_encoding',
          confidence: 'high',
          reason: 'valid UTF-8',
          mime_type: 'application/json',
        }],
      },
    } as CellSemanticRecord;
  }

  /** A record whose content the index could neither decode nor guess at: one
   *  line saying so, and nothing under it. */
  function undecoded(): CellSemanticRecord {
    const base = record();
    return {
      ...base,
      content: { ...base.content!, deterministic: undefined, heuristics: [] },
    } as CellSemanticRecord;
  }

  const cases: {
    name: string;
    input: CellContentReadingInput;
    rendered: boolean;
    heightPx: number;
  }[] = [
    {
      name: 'a Cell nobody indexed: no source and no phase, so no window',
      input: { dataHex: DATA_HEX },
      rendered: false,
      heightPx: 0,
    },
    {
      name: 'a validly empty output: the DATA fact already reads `Empty`',
      input: { dataHex: '0x', source, phase: 'ready' },
      rendered: false,
      heightPx: 0,
    },
    {
      name: 'pending, no record yet: the tallest decode, held',
      input: { dataHex: DATA_HEX, source, phase: 'loading', pending: true },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX + CELL_CONTENT_ANALYSIS_RESERVED_PX,
    },
    {
      name: 'one segment: the xUDT layout',
      input: { dataHex: DATA_HEX, source, phase: 'ready', record: decoded(1) },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX
        + READING_DECODE_LINE_PX + READING_SEGMENT_ROW_PX,
    },
    {
      name: 'seven segments: the spore layout, the tallest decode there is',
      input: { dataHex: DATA_HEX, source, phase: 'ready', record: decoded(7) },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX
        + READING_DECODE_LINE_PX + 7 * READING_SEGMENT_ROW_PX,
    },
    {
      name: 'no decode, one guess',
      input: { dataHex: DATA_HEX, source, phase: 'ready', record: guessed() },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX
        + READING_STATUS_LINE_PX + READING_GUESS_ROW_PX,
    },
    {
      name: 'no decode and no guess: one status line',
      input: { dataHex: DATA_HEX, source, phase: 'ready', record: undecoded() },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX + READING_STATUS_LINE_PX,
    },
    {
      name: 'the index answered nothing: one status line, nothing held',
      input: {
        dataHex: DATA_HEX,
        source,
        phase: 'unavailable',
        pending: false,
      },
      rendered: true,
      heightPx: READING_SLOT_CHROME_PX + READING_STATUS_LINE_PX,
    },
  ];

  it('sums the terms of every shape the reading has', () => {
    // The plan's §2 table, as arithmetic: 161 for a spore, 41 for an xUDT,
    // 47 for a guess, 24 for a bare status line, and 0 where there is no
    // window to stand.
    expect(cases.map((entry) => cellContentReadingLayout(entry.input)))
      .toEqual(cases.map((entry) => ({
        rendered: entry.rendered,
        heightPx: entry.heightPx,
      })));
    expect(cases.map((entry) => entry.heightPx))
      .toEqual([0, 0, 161, 41, 161, 47, 24, 24]);
  });

  it('reserves exactly the tallest decode and settles down, never up', () => {
    // The reservation is summed from the same terms the rows are, so the
    // spore — the tallest decode the index emits — settles into the room it
    // was held EXACTLY. Every shorter reading gives the dump rows back.
    expect(CELL_CONTENT_ANALYSIS_RESERVED_PX).toBe(152);
    expect(CELL_CONTENT_ANALYSIS_RESERVED_PX).toBe(
      READING_DECODE_LINE_PX
        + READING_TALLEST_DECODE_ROWS * READING_SEGMENT_ROW_PX,
    );
    const held = cellContentReadingLayout({
      dataHex: DATA_HEX,
      source,
      phase: 'loading',
      pending: true,
    });
    for (const entry of cases) {
      expect(entry.heightPx, entry.name).toBeLessThanOrEqual(held.heightPx);
    }
    expect(cellContentReadingLayout({
      dataHex: DATA_HEX,
      source,
      phase: 'ready',
      record: decoded(READING_TALLEST_DECODE_ROWS),
    }).heightPx).toBe(held.heightPx);
  });

  it('answers `rendered` with exactly what the component draws', () => {
    // ⭐ ONE GATE. The panel reserves the band from this function and the
    // component returns `null` from the same one; a disagreement is either a
    // reserved band with no window in it or a window standing in a band
    // nobody left room for.
    for (const entry of cases) {
      cleanup();
      const { container } = render(
        <CellContentMemory
          dataHex={entry.input.dataHex}
          source={entry.input.source}
          phase={entry.input.phase}
          record={entry.input.record}
          pending={entry.input.pending}
          reveal={1}
        />,
      );
      const drawn = container.querySelector('[data-cell-content-memory]');
      expect(Boolean(drawn), entry.name).toBe(entry.rendered);
      expect(cellContentReadingLayout(entry.input).rendered, entry.name)
        .toBe(entry.rendered);
    }
  });

  it('holds no margin of its own over the reading', () => {
    // The 6 px over this window used to be its own, held off the DATA fact
    // above it in the analysis plate. The reader's slot owns both gaps now,
    // and a margin here would be a second one nobody counted — including the
    // arithmetic above, which counts the slot's and not this.
    const { container } = render(
      <CellContentMemory
        dataHex={DATA_HEX}
        source={source}
        phase="ready"
        record={record()}
        reveal={1}
      />,
    );
    const section = container.querySelector(
      '[data-cell-content-memory]',
    ) as HTMLElement;
    expect(section.style.marginTop).toBe('');
  });
});
