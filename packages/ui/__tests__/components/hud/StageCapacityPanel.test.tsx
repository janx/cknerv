import { emptyScriptCensus } from '@cknerv/cache';
import type { ScriptCensus } from '@cknerv/types';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

/** T34b (B-1): what a bar says as a whole is its gloss now — the caption under
 *  a mouse lights it in the legend's own line (jsdom: a MouseEvent carrying the
 *  pointer's type). */
function glossOfCaption(caption: Element): string {
  const over = new MouseEvent('pointerover', { bubbles: true });
  Object.defineProperty(over, 'pointerType', { value: 'mouse' });
  fireEvent(caption, over);
  const line = caption.closest('[data-taxonomy-bar], [data-network-atlas-strip]')?.querySelector('[data-hud-gloss-line]');
  const text = line?.textContent ?? '';
  const out = new MouseEvent('pointerout', { bubbles: true });
  Object.defineProperty(out, 'pointerType', { value: 'mouse' });
  fireEvent(caption, out);
  return text;
}

import StageCapacityPanel from '../../../src/components/hud/StageCapacityPanel';
import {
  POPULATION_SCOPE,
  chainLiveRow,
  formatPopulationRatio,
  populationCompositionMixes,
  populationMediumRows,
  populationRows,
  stageTipWindowRow,
} from '../../../src/components/hud/cellPopulation.presentation';
import type { CellsStats } from '../../../src/derives/cellsStats.derive';
import {
  populationReviewScenarios,
  type PopulationReviewScenario,
} from '../../fixtures/cellPopulationFieldReview';

afterEach(cleanup);

const stats: CellsStats = {
  born: 28_431,
  live: 19_204,
  dead: 9_227,
  byKind: { wallet: 0, dex: 0, cf: 0, ckbloom: 0, generic: 19_204 },
  capacityShannons: 121_000_000_000_000_000,
  inView: 4_983,
  dataBearing: 1_545,
  byLock: { sighash: 3_200, multisig: 1_100, acp: 450, omnilock: 0, other: 233 },
  byAsset: { native: 3_500, sudt: 900, xudt: 350, dao: 200, spore: 33, other: 0, object: 0, identity: 0 },
  scripts: emptyScriptCensus(),
};

const scenarios = populationReviewScenarios();

function scenario(id: string): PopulationReviewScenario {
  const found = scenarios.find((entry) => entry.id === id);
  if (!found) throw new Error(`unknown review scenario: ${id}`);
  return found;
}

function renderScenario(id: string) {
  return render(
    <StageCapacityPanel stats={stats} model={scenario(id).model} />,
  );
}

function textOf(id: string): string {
  return renderScenario(id).container.textContent ?? '';
}

describe('formatPopulationRatio', () => {
  it('keeps the precision the magnitude deserves', () => {
    // 4.2 rounded to 4 loses the point; 1,574 gains nothing from a decimal.
    expect(formatPopulationRatio(4.17)).toBe('1 : 4.2');
    expect(formatPopulationRatio(122.6)).toBe('1 : 123');
    expect(formatPopulationRatio(1574.2)).toBe('1 : 1,574');
    expect(formatPopulationRatio(0)).toBe('—');
  });
});

describe('every count carries the scope it is true in', () => {
  it('never prints an unqualified population number', () => {
    for (const entry of scenarios) {
      for (const row of populationRows(entry.model)) {
        expect(row.scope, `${entry.id} / ${row.label}`).not.toBe('');
      }
    }
  });

  it('calls the observation window what CELL·03 calls it, not a chain total', () => {
    // ⚠️ The same window CELL·03's `OBSERVED LIVE` counts, so the two surfaces
    // wear one word out of `POPULATION_SCOPE`. It said `REPLAY WINDOW` here
    // and `OBSERVED` there — one scope, two vocabularies (report A, A-13).
    const rows = populationRows(scenario('retained-scope').model);
    const observed = rows.find((row) => row.label === 'Observed');

    expect(observed?.scope).toBe(POPULATION_SCOPE.observed);
    expect(POPULATION_SCOPE.observed).toBe('OBSERVED');
  });

  it('refuses to call a fallback scan a complete retained window', () => {
    const full = populationRows(scenario('retained-scope').model)
      .find((row) => row.label === 'Retained');
    const partial = populationRows(scenario('partial-retained-stats').model)
      .find((row) => row.label === 'Retained');

    expect(full?.scope).toBe('LOCAL WINDOW');
    expect(partial?.scope).toBe('RECEIVED ROWS');
  });

  it('keeps chain truth out of the local funnel', () => {
    // The census renders in the chain block, under its own anchor. A chain
    // total between two local windows is the exact interleaving this layout
    // was rebuilt to remove.
    for (const entry of scenarios) {
      const labels = populationRows(entry.model).map((row) => row.label);
      expect(labels, entry.id).not.toContain('Chain live');
    }
  });
});

describe('chainLiveRow', () => {
  it('says UNAVAILABLE rather than substituting a number it cannot prove', () => {
    expect(chainLiveRow(null, false)).toEqual({
      value: 'UNAVAILABLE',
      tag: 'NO VALIDATED CENSUS',
      dim: true,
    });
  });

  it('carries no scope word and no anchor of its own', () => {
    // The row wore `CHAIN` and, when the census trailed the header, its own
    // `AS OF #n`; the user struck both as noise (2026-09-08). Under CELL
    // CENSUS the section is the chain's and the header states the anchor
    // once, so the count prints bare — the scope word stays in
    // `POPULATION_SCOPE` for a chain count that stands anywhere else.
    const census = scenario('chain-scope-mainnet').model.chainCensus!;
    expect(chainLiveRow(census, false)).toEqual({
      value: census.live_cells.toLocaleString('en-US'),
      tag: null,
      dim: false,
    });
    expect(POPULATION_SCOPE.chain).toBe('CHAIN');
  });

  it('keeps a stale census, labeled and dimmed', () => {
    const model = scenario('stale-census').model;
    const row = chainLiveRow(model.chainCensus, model.censusStale);
    expect(row.tag).toBe('STALE');
    expect(row.dim).toBe(true);
  });
});

describe('the funnel', () => {
  it('lists the local windows in widening order', () => {
    const labels = populationRows(scenario('chain-scope-mainnet').model)
      .map((row) => row.label);
    expect(labels).toEqual(['Rendered', 'Retained', 'Observed']);
  });

  it('discloses both numbers under a manual clamp', () => {
    const rows = populationRows(scenario('manual-clamp').model);
    const labels = rows.map((row) => row.label);

    expect(labels).toContain('Rendered');
    expect(labels).toContain('Server stage');
    expect(rows.find((row) => row.label === 'Server stage')?.scope)
      .toBe('MEMBERS');
  });

  it('shows only one addressable row when the budget covers the stage', () => {
    const labels = populationRows(scenario('chain-scope-mainnet').model)
      .map((row) => row.label);

    expect(labels).not.toContain('Server stage');
  });

  it('draws every step on one shared scale', () => {
    const model = scenario('chain-scope-mainnet').model;
    const { container } = renderScenario('chain-scope-mainnet');
    const rows = populationRows(model);
    const max = Math.max(...rows.map((row) => row.count), 1);

    const widths = rows.map((row) => parseFloat(
      container.querySelector<HTMLElement>(
        `[data-funnel-fill="${row.label}"]`,
      )!.style.width,
    ));
    rows.forEach((row, index) => {
      expect(widths[index]).toBeCloseTo((row.count / max) * 100, 5);
    });
    // The widest local window fills the track; the staircase down from it is
    // the narrowing a reader is meant to see without computing digits.
    expect(Math.max(...widths)).toBe(100);
    expect(widths[0]).toBeLessThan(widths[widths.length - 1]);
  });
});

describe('composition disclosure', () => {
  it('shows the two mixes side by side, never one as the other', () => {
    const mixes = populationCompositionMixes(scenario('chain-scope-mainnet').model);

    expect(mixes.map((mix) => mix.label)).toEqual(['Stage mix', 'Chain mix']);
    // The curated stage is 20:70:10 by policy; mainnet is nothing like it.
    expect(mixes[0]).toMatchObject({ dao: '20%', typed: '70%', plain: '10%' });
    expect(mixes[1]).toMatchObject({ dao: '2%', typed: '32%', plain: '66%' });
    // Not just "curated": the tag names the law the sample follows.
    expect(mixes[0].scope).toBe('CURATED · CAP-RANKED');
    expect(mixes[1].scope).toContain('AS OF #');
  });

  it('does not call an insertion-order prefix a curation choice', () => {
    const mixes = populationCompositionMixes(scenario('uncurated-stage').model);
    expect(mixes[0].scope).toBe('INSERTION ORDER');
  });

  it('discloses no composition at all without a proven partition', () => {
    expect(populationCompositionMixes(scenario('census-without-classes').model))
      .toEqual([]);
    expect(textOf('census-without-classes')).not.toContain('Chain mix');
  });

  it('never rounds a bin holding real Cells down to absence', () => {
    const mixes = populationCompositionMixes(scenario('chain-scope-testnet').model);
    // Testnet DAO is 0.04% of the chain. It exists, so it must not read 0%,
    // and its bar segment keeps a visible sliver instead of vanishing.
    expect(mixes[1].dao).toBe('<1%');

    const { container } = renderScenario('chain-scope-testnet');
    const chainMix = container.querySelector('[data-population-mix="Chain mix"]')!;
    const segment = chainMix.querySelector<HTMLElement>('[data-mix-segment="dao"]')!;
    expect(segment.style.minWidth).toBe('1px');
  });

  it('draws both mixes as bars a reader can compare at a glance', () => {
    const { container } = renderScenario('chain-scope-mainnet');
    const stage = container.querySelector('[data-population-mix="Stage mix"]')!;
    const chain = container.querySelector('[data-population-mix="Chain mix"]')!;

    for (const mix of [stage, chain]) {
      expect(mix.querySelectorAll('[data-mix-segment]').length).toBe(3);
    }
    const stageDao = parseFloat(
      stage.querySelector<HTMLElement>('[data-mix-segment="dao"]')!.style.width,
    );
    const chainDao = parseFloat(
      chain.querySelector<HTMLElement>('[data-mix-segment="dao"]')!.style.width,
    );
    // The stage's deliberate DAO bias must be visible as geometry.
    expect(stageDao).toBeGreaterThan(chainDao * 5);
  });

  it('dims a mix measured against a stale census', () => {
    const { container } = renderScenario('stale-census');
    expect(container.querySelector<HTMLElement>(
      '[data-population-mix="Chain mix"]',
    )?.style.opacity).toBe('0.6');
    expect(container.querySelector<HTMLElement>(
      '[data-population-mix="Stage mix"]',
    )?.style.opacity).toBe('1');
  });
});

describe('the tip window', () => {
  it('states the seats the newest live Cells standingly hold', () => {
    // A curated stage divides its seats between two laws: the composition
    // samples 10,800 and the recency window standingly holds 1,200 for the
    // newest births on the chain.
    expect(stageTipWindowRow(scenario('chain-scope-mainnet').model)).toEqual({
      label: 'Tip window',
      value: '1,200',
      scope: 'NEWEST BIRTHS',
    });
  });

  it('says the whole stage is the window when nothing curated it', () => {
    // Without a composition there is no field to sit beside: the window is
    // the entire resting set, and the stage IS the latest live Cells. The
    // count excludes the transient activity seats rather than rounding them
    // in — a widened claim is the one error these rows exist to prevent.
    expect(stageTipWindowRow(scenario('uncurated-stage').model)).toEqual({
      label: 'Tip window',
      value: '11,488',
      scope: 'WHOLE STAGE',
    });
  });

  it('draws it above the mixes, scoped, and never on the funnel staircase', () => {
    const { container } = renderScenario('chain-scope-mainnet');
    const row = container.querySelector('[data-stage-reserve="Tip window"]')!;

    expect(row).not.toBeNull();
    expect(row.textContent).toContain('NEWEST BIRTHS');
    expect(row.textContent).toContain('1,200');
    // A reserve inside a funnel step is not a step: no depth bar, and no
    // entry on the shared scale the staircase is read from.
    expect(row.querySelector('[data-funnel-fill]')).toBeNull();
    expect(
      row.compareDocumentPosition(
        container.querySelector('[data-population-mix="Stage mix"]')!,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('carries a scope in every scenario, like every other count here', () => {
    for (const entry of scenarios) {
      expect(stageTipWindowRow(entry.model).scope, entry.id).not.toBe('');
    }
  });
});

describe('the medium legend', () => {
  it('explains the two channels before anyone can try to click the field', () => {
    const text = textOf('chain-scope-mainnet');

    expect(text).toContain('Bright bodies');
    expect(text).toContain('INTERACTIVE CELLS');
    expect(text).toContain('Faint swarm');
    expect(text).toContain('NON-ADDRESSABLE');
  });

  it('states the scope the swarm claims and how far the stage falls short', () => {
    const mainnet = populationMediumRows(scenario('chain-scope-mainnet').model)[1].meaning;
    const testnet = populationMediumRows(scenario('chain-scope-testnet').model)[1].meaning;
    const retained = populationMediumRows(scenario('retained-scope').model)[1].meaning;

    expect(mainnet).toContain('CHAIN SCOPE');
    expect(mainnet).toContain('1 : 123');
    expect(testnet).toContain('1 : 1,574');
    expect(mainnet).not.toBe(testnet);
    expect(retained).toContain('RETAINED SCOPE');
  });

  it('says nothing is unresolved when nothing is', () => {
    const meaning = populationMediumRows(scenario('stage-covers-scope').model)[1].meaning;

    expect(meaning).toContain('NOTHING UNRESOLVED');
    expect(meaning).not.toContain('NON-ADDRESSABLE ·');
  });

  it('never prints the renderer gain', () => {
    for (const entry of scenarios) {
      const meanings = populationMediumRows(entry.model)
        .map((row) => row.meaning).join(' ');
      const gain = entry.model.gain.toFixed(2);
      if (entry.model.gain > 0) {
        expect(meanings, entry.id).not.toContain(gain);
      }
    }
  });
});

describe('the block', () => {
  it('holds local truth only, with the chain mix present as a labeled comparison', () => {
    const text = textOf('chain-scope-mainnet');

    expect(text).toContain('STAGE SAMPLE');
    // Its own panel identity, in the shared header system.
    expect(text).toContain('样本');
    expect(text).toContain('STAGE·07');
    // Capacity is a CKB amount, so it reads in the HUD-wide K/M/G family.
    expect(text).toContain('1.21 G·CKB');
    expect(text).not.toContain('CELL CENSUS');
    expect(text).not.toContain('Live capacity');
    expect(text).not.toContain('Chain live');
    // The one chain-scope line it keeps is the comparison the curation
    // disclosure exists for, and that line carries its own anchor.
    expect(text).toContain('Chain mix');
    expect(text).toContain('AS OF #');
  });

  it('keeps the classified bars while nothing has counted the stage', () => {
    // A fresh boot before the stage is composed, a server shipping no display
    // plane at all, or a galaxy restored from state written before script
    // identities existed: an empty census is not a distribution.
    const { container } = render(<StageCapacityPanel stats={stats} model={null} />);
    const text = container.textContent ?? '';
    expect(text).toContain('default 64%');
    expect(text).toContain('multisig 22%');
    // And they say so, as the first word of each title: these counts are the
    // local retained window, which is the one thing this panel must not
    // quietly present as its stage.
    expect(container.querySelector('[data-taxonomy-bar="LOCAL WINDOW TYPES"]')).not.toBeNull();
    expect(container.querySelector('[data-taxonomy-bar="LOCAL WINDOW LOCKS"]')).not.toBeNull();
    expect(text).not.toContain('STAGE TYPES');
    expect(container.querySelector('[data-taxonomy-scope]')).toBeNull();
  });

  it('bars the real script families once the stage is counted by identity', () => {
    const hash = (byte: string) => `0x${byte.repeat(32)}`;
    const counted: ScriptCensus = {
      locks: [
        { script: { code_hash: hash('9b'), hash_type: 'type' }, count: 3_000 },
        { script: { code_hash: hash('d0'), hash_type: 'type' }, count: 1_500 },
      ],
      locks_tail_cells: 0,
      locks_tail_scripts: 0,
      types: [{ script: { code_hash: hash('50'), hash_type: 'data1' }, count: 400 }],
      types_tail_cells: 0,
      types_tail_scripts: 0,
      types_absent: 4_100,
      unidentified: 0,
    };
    const { container } = render(
      <StageCapacityPanel
        stats={stats}
        stageScripts={counted}
        model={null}
        scriptRegistry={{
          source: 'ckbadger',
          as_of: { block: 100, hash: '0xblock100' },
          updated_at_ms: 1,
          entries: [
            { code_hash: hash('9b'), hash_type: 'type', name: 'Default Lock', deprecated: false },
            { code_hash: hash('50'), hash_type: 'data1', name: 'xUDT', deprecated: false },
          ],
          unresolved: 1,
        }}
      />,
    );
    const text = container.textContent ?? '';

    expect(text).toContain('Default Lock 67%');
    expect(text).toContain('xUDT 9%');
    expect(text).not.toMatch(/ 0%/);
    // The one family nothing named keeps its identity instead of joining a
    // bucket with everything else cknerv cannot place.
    expect(text).toContain('0xd0d0…0d0 33%');
    // And the four-family fallback vocabulary is gone, not shown alongside.
    expect(text).not.toContain('multisig');
    expect(text).not.toContain('sUDT');
  });

  it('draws the stage when the two censuses disagree, and says which', () => {
    // The exact failure this panel had: the backend counts its whole retained
    // window (~50k rows, 99% plain CKB) while the stage is a curated 12,000
    // whose whole point is a different mix. Both are true; only one of them
    // is the population this panel is named after.
    const hash = (byte: string) => `0x${byte.repeat(32)}`;
    const retained: CellsStats = {
      ...stats,
      scripts: {
        locks: [{ script: { code_hash: hash('9b'), hash_type: 'type' }, count: 49_600 }],
        locks_tail_cells: 0,
        locks_tail_scripts: 0,
        types: [{ script: { code_hash: hash('50'), hash_type: 'data1' }, count: 335 }],
        types_tail_cells: 0,
        types_tail_scripts: 0,
        types_absent: 49_622,
        unidentified: 0,
      },
    };
    const staged: ScriptCensus = {
      locks: [{ script: { code_hash: hash('9b'), hash_type: 'type' }, count: 12_000 }],
      locks_tail_cells: 0,
      locks_tail_scripts: 0,
      types: [
        { script: { code_hash: hash('4a'), hash_type: 'data1' }, count: 3_494 },
        { script: { code_hash: hash('50'), hash_type: 'data1' }, count: 3_302 },
      ],
      types_tail_cells: 0,
      types_tail_scripts: 0,
      types_absent: 1_800,
      unidentified: 0,
    };
    const { container } = render(
      <StageCapacityPanel
        stats={retained}
        stageScripts={staged}
        model={null}
        scriptRegistry={{
          source: 'ckbadger',
          as_of: { block: 100, hash: '0xblock100' },
          updated_at_ms: 1,
          entries: [
            { code_hash: hash('4a'), hash_type: 'data1', name: 'Spore', deprecated: false },
            { code_hash: hash('50'), hash_type: 'data1', name: 'xUDT', deprecated: false },
          ],
          unresolved: 0,
        }}
      />,
    );
    const text = container.textContent ?? '';

    // The stage's mix, where the retained window's would have read CKB 99%.
    expect(text).toContain('Spore 41%');
    expect(text).toContain('xUDT 38%');
    expect(text).toContain('CKB 21%');
    expect(text).not.toContain('CKB 99%');
    // And every bar carries the population it counted, in its title.
    expect(container.querySelector('[data-taxonomy-bar="STAGE TYPES"]')).not.toBeNull();
    expect(container.querySelector('[data-taxonomy-bar="STAGE LOCKS"]')).not.toBeNull();
    expect(text).not.toContain('LOCAL WINDOW TYPES');
    expect(container.querySelector('[data-taxonomy-scope]')).toBeNull();
  });

  it('collapses the legend names a 99% bar cannot show', () => {
    const hash = (byte: string) => `0x${byte.repeat(32)}`;
    const dominated: ScriptCensus = {
      locks: [
        { script: { code_hash: hash('9b'), hash_type: 'type' }, count: 10_000 },
        { script: { code_hash: hash('d0'), hash_type: 'type' }, count: 20 },
      ],
      locks_tail_cells: 30,
      locks_tail_scripts: 16,
      types: [],
      types_tail_cells: 0,
      types_tail_scripts: 0,
      types_absent: 10_050,
      unidentified: 0,
    };
    const { container } = render(
      <StageCapacityPanel
        stats={stats}
        stageScripts={dominated}
        model={null}
        scriptRegistry={{
          source: 'ckbadger',
          as_of: { block: 100, hash: '0xblock100' },
          updated_at_ms: 1,
          entries: [
            { code_hash: hash('9b'), hash_type: 'type', name: 'Default Lock', deprecated: false },
            { code_hash: hash('d0'), hash_type: 'type', name: 'JoyID', deprecated: false },
          ],
          unresolved: 0,
        }}
      />,
    );
    const text = container.textContent ?? '';

    // A name whose share the bar cannot draw is not a legend entry — it is a
    // claim of presence beside no visible presence. It folds into one honest
    // tail count and survives in full on the bar's tooltip.
    expect(text).not.toContain('JoyID');
    expect(text).toContain('+17 <1%');
    // …on the bar's own gloss, which was its tooltip (T34b).
    const glosses = Array.from(container.querySelectorAll<HTMLElement>('[data-taxonomy-bar] [data-hud-answers]:not([data-taxonomy-segment])'))
      .map((caption) => glossOfCaption(caption));
    expect(glosses.some((gloss) => gloss.includes('JoyID <1%'))).toBe(true);
  });

  it('shows the plain retained count for a consumer that derives no model', () => {
    const { container } = render(<StageCapacityPanel stats={stats} model={null} />);
    const text = container.textContent ?? '';

    expect(text).toContain('4,983');
    expect(text).toContain('LOCAL WINDOW');
    expect(container.querySelector('[data-funnel-fill]')).toBeNull();
    expect(container.querySelector('[data-population-medium]')).toBeNull();
    expect(container.querySelector('[data-population-mix]')).toBeNull();
  });

  it('reads the drawn colony as an inference, never as a census', () => {
    const { container } = render(
      <StageCapacityPanel stats={stats} model={null} colonyCount={277} />,
    );
    const text = container.textContent ?? '';

    expect(text).toContain('Colony');
    expect(text).toContain('~277 nodes · inferred');
  });

  it('names every tier the colony count is made of, sighted nodes included', () => {
    const { container } = render(
      <StageCapacityPanel stats={stats} model={null} colonyCount={277} />,
    );
    const title = Array.from(container.querySelectorAll('[title]'))
      .map((node) => node.getAttribute('title') ?? '')
      .find((value) => value.startsWith('Nodes the scene draws'));

    expect(title).toBe(
      'Nodes the scene draws · measured peers, crawler-sighted nodes, inferred ghosts, and this node',
    );
  });

  it('prints no colony row for a consumer that stands up no scene', () => {
    const { container } = render(<StageCapacityPanel stats={stats} model={null} />);
    expect(container.textContent).not.toContain('Colony');
  });
});

describe('the review scenarios', () => {
  it('renders every one of them without throwing', () => {
    for (const entry of scenarios) {
      const { container, unmount } = render(
        <StageCapacityPanel stats={stats} model={entry.model} />,
      );
      expect(container.textContent, entry.id).toContain('STAGE SAMPLE');
      expect(
        container.querySelector('[data-population-scope-claim]'),
        entry.id,
      ).not.toBeNull();
      unmount();
    }
  });

  it('covers each condition the design has to survive, with distinct ids', () => {
    const ids = scenarios.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const required of [
      'empty-galaxy',
      'stage-covers-scope',
      'retained-scope',
      'chain-scope-mainnet',
      'chain-scope-testnet',
      'stale-census',
      'census-withdrawn',
      'manual-clamp',
      'selected-cell-overlay',
      'partial-retained-stats',
      'no-display-plane',
      'uncurated-stage',
      'census-without-classes',
    ]) {
      expect(ids).toContain(required);
    }
  });

  it('pins the gain each condition should be judged at', () => {
    // A reviewer looking at the live medium is looking at exactly these
    // numbers. Changing one should be a deliberate act with a diff.
    const gains = Object.fromEntries(
      scenarios.map((entry) => [entry.id, Number(entry.model.gain.toFixed(3))]),
    );

    expect(gains['empty-galaxy']).toBe(0);
    expect(gains['stage-covers-scope']).toBe(0);
    expect(gains['retained-scope']).toBeCloseTo(0.172, 3);
    expect(gains['chain-scope-mainnet']).toBeCloseTo(0.58, 2);
    expect(gains['chain-scope-testnet']).toBeCloseTo(0.888, 2);
    // A withdrawn census keeps a field, at a lower amount.
    expect(gains['census-withdrawn']).toBe(gains['retained-scope']);
    expect(gains['census-withdrawn']).toBeLessThan(gains['chain-scope-mainnet']);
  });
});
