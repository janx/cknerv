import { emptyScriptCensus } from '@cknerv/cache';
import type { EnrichmentSourceStatus, NetworkAtlasRecord, TransactionHorizonRecord } from '@cknerv/types';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CellsPanel from '../../../src/components/hud/CellsPanel';
import NetworkPanel from '../../../src/components/hud/NetworkPanel';
import StageCapacityPanel from '../../../src/components/hud/StageCapacityPanel';
import TaxonomyBar from '../../../src/components/hud/TaxonomyBar';
import TopBand from '../../../src/components/hud/TopBand';
import TransactionHorizonReadout from '../../../src/components/hud/TransactionHorizonReadout';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';
import { barFillStyle, Gauge } from '../../../src/components/hud/primitives';
import type { CellsStats } from '../../../src/derives/cellsStats.derive';
import type { ScriptFamilyBucket } from '../../../src/derives/scriptFamilies.derive';
import { populationReviewScenarios } from '../../fixtures/cellPopulationFieldReview';

// N-1 (report A, 1): no bar in the rails travelled. Every fill the rails draw
// now moves its measure on `enter` through one helper; `hudDiscipline` finds
// the fills by construct, and these read each one in the DOM — the transition
// it carries, and that a new measure is written onto the SAME element, which
// is what lets the transition run at all (a remounted fill would land).

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const travel = (edge: string) => `${edge} ${HUD_MOTION.enter}ms ${HUD_MOTION.enterEase}`;
/** T34b (B-1): a segment that answers a pointer with a gloss also brightens or
 *  dims on `flip` — ink beside its travel, and the only thing left of its
 *  transition under reduced motion. */
const inkFade = `filter ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
const answering = (edge: string) => `${travel(edge)}, ${inkFade}`;
const ANSWERING = '[data-reach-segment], [data-atlas-bucket], [data-taxonomy-segment], [data-transaction-hour-count]';

function askForStillness(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const stats: CellsStats = {
  born: 28_431, live: 19_204, dead: 9_227,
  byKind: { wallet: 0, dex: 0, cf: 0, ckbloom: 0, generic: 19_204 },
  capacityShannons: 121_000_000_000_000_000,
  inView: 4_983, dataBearing: 1_545,
  byLock: { sighash: 3_200, multisig: 1_100, acp: 450, omnilock: 0, other: 233 },
  byAsset: { native: 3_500, sudt: 900, xudt: 350, dao: 200, spore: 33, other: 0, object: 0, identity: 0 },
  scripts: emptyScriptCensus(),
};

const consensus = (atTip: number, behind: number, ahead: number) => ({
  atTip, behind, ahead, unknown: 0, total: atTip + behind + ahead, aheadRatio: ahead / (atTip + behind + ahead), maxAhead: ahead,
});
const summary = { peerCount: 47, outbound: 8, inbound: 39, version: '0.201.0', connections: 47, medianPingMs: 84, syncLabel: 'AT TIP', bestKnown: 16_204_887 };
const enrichmentSource: EnrichmentSourceStatus = {
  source: 'ckbadger',
  status: 'ready',
  capabilities: ['network_atlas', 'transaction_horizon'],
  validated_anchor: { block: 100, hash: `0x${'aa'.repeat(32)}` },
};
const atlas = (sg: number): NetworkAtlasRecord => ({
  source: 'ckbadger',
  as_of: enrichmentSource.validated_anchor!,
  updated_at_ms: Date.now(),
  crawl_round: 7,
  crawl_finished_at_s: 1_700_000_000,
  candidate_peers: 61,
  last_round_reachable: 9,
  foreign_peers: 1,
  exhausted_candidates: 51,
  verified_unavailable_peers: 33,
  verified_retained_peers: 42,
  new_verified_peers: 3,
  indexed_peers: 42,
  countries: [{ label: 'SG', count: sg }, { label: 'US', count: 42 - sg }],
  versions: [{ label: '0.119.0', count: 30 }, { label: '0.118.0', count: 12 }],
});
const bucket = (key: string, count: number, color: string): ScriptFamilyBucket => ({ key, label: key.toUpperCase(), count, color, named: true, families: 1 });
const horizon = (current: number): TransactionHorizonRecord => ({
  source: 'ckbadger',
  as_of: { block: 100, hash: `0x${'aa'.repeat(32)}` },
  updated_at_ms: Date.now(),
  current_hour: current,
  current_day: 11_204,
  hourly_counts: [...Array.from({ length: 23 }, (_, index) => 400 + index * 11), current],
  daily_counts: Array.from({ length: 7 }, (_, index) => 9_000 + index * 120),
});

describe('barFillStyle', () => {
  it('moves the edge it is given on the enter rung, with the one bezier', () => {
    for (const edge of ['width', 'height', 'left'] as const) {
      expect(barFillStyle(edge, false)).toEqual({ transition: travel(edge) });
    }
    expect(HUD_MOTION.enter).toBe(360);
  });

  it('lands under reduced motion: a bar\'s end crossing a panel is travel, not a fade', () => {
    for (const edge of ['width', 'height', 'left'] as const) {
      expect(barFillStyle(edge, true)).toEqual({ transition: 'none' });
    }
  });

  it('adds the ink of a segment that answers a pointer beside its travel, and keeps only the ink when motion stops', () => {
    expect(barFillStyle('width', false, true)).toEqual({ transition: answering('width') });
    expect(barFillStyle('height', true, true)).toEqual({ transition: inkFade });
  });
});

describe('every fill the rails draw travels to its measure (report A, 1)', () => {
  it('CELL·03: BORN and DIED travel out of their empty tracks when the first block measures them', () => {
    const { container, rerender } = render(<CellsPanel stats={stats} churn={null} />);
    const born = container.querySelector<HTMLElement>('[data-cell-flow-fill="BORN"]')!;
    const died = container.querySelector<HTMLElement>('[data-cell-flow-fill="DIED"]')!;
    expect(born.style.width).toBe('0%');
    expect(born.style.transition).toBe(travel('width'));

    rerender(<CellsPanel stats={stats} churn={{ bornPerBlock: 3.2, spentPerBlock: 2.4, netPerBlock: 0.8 }} />);
    expect(container.querySelector('[data-cell-flow-fill="BORN"]')).toBe(born);
    expect(container.querySelector('[data-cell-flow-fill="DIED"]')).toBe(died);
    expect(born.style.width).toBe('100%');
    expect(died.style.width).toBe(`${(2.4 / 3.2) * 100}%`);
    expect(died.style.transition).toBe(travel('width'));

    rerender(<CellsPanel stats={stats} churn={{ bornPerBlock: 3.2, spentPerBlock: 2.4, netPerBlock: 0.8 }} reducedMotion />);
    expect(born.style.transition).toBe('none');
    expect(died.style.transition).toBe('none');
  });

  it('the replay plate\'s gauge', () => {
    const { container, rerender } = render(<Gauge ratio={0.2} color={HUD_COLORS.cyanWire} />);
    const fill = container.querySelector<HTMLElement>('[data-fill]')!;
    expect(fill.style.transition).toBe(travel('width'));
    rerender(<Gauge ratio={0.6} color={HUD_COLORS.cyanWire} />);
    expect(container.querySelector('[data-fill]')).toBe(fill);
    expect(fill.style.width).toBe('60%');
  });

  it('the composing band\'s edge', () => {
    const { container, rerender } = render(<TopBand accent={HUD_COLORS.cyanWire} title="COMPOSING" top={0} fill={0.25} />);
    const fill = container.querySelector<HTMLElement>('[data-top-band-fill]')!;
    expect(fill.style.transition).toBe(travel('width'));
    rerender(<TopBand accent={HUD_COLORS.cyanWire} title="COMPOSING" top={0} fill={0.5} />);
    expect(container.querySelector('[data-top-band-fill]')).toBe(fill);
    expect(fill.style.width).toBe('50%');
  });

  it('PEER·02: the head consensus, the catch-up gauge and the atlas strips', () => {
    const props = { summary, enrichmentSource, syncRatio: 0.4 };
    const { container, rerender } = render(<NetworkPanel {...props} consensus={consensus(44, 2, 1)} networkAtlas={atlas(28)} />);
    const atTip = container.querySelector<HTMLElement>('[data-consensus-segment="at-tip"]')!;
    const fills = [
      ...Array.from(container.querySelectorAll<HTMLElement>('[data-consensus-segment]')),
      container.querySelector<HTMLElement>('[data-network-sync-fill]')!,
      ...Array.from(container.querySelectorAll<HTMLElement>('[data-reach-segment]')),
      ...Array.from(container.querySelectorAll<HTMLElement>('[data-atlas-bucket]')),
    ];
    expect(fills.length).toBe(3 + 1 + 3 + 4);
    for (const fill of fills) {
      expect(fill.style.transition).toBe(fill.matches(ANSWERING) ? answering('width') : travel('width'));
    }

    const sg = container.querySelector<HTMLElement>('[data-atlas-bucket="SG"]')!;
    const sgBefore = sg.style.width;
    rerender(<NetworkPanel {...props} syncRatio={0.7} consensus={consensus(45, 1, 1)} networkAtlas={atlas(30)} />);
    expect(container.querySelector('[data-consensus-segment="at-tip"]')).toBe(atTip);
    expect(atTip.style.width).toBe(`${(45 / 47) * 100}%`);
    expect(container.querySelector('[data-atlas-bucket="SG"]')).toBe(sg);
    expect(sg.style.width).not.toBe(sgBefore);
    expect(container.querySelector<HTMLElement>('[data-network-sync-fill]')!.style.width).toBe('70%');
  });

  it('CKB·01\'s census bar', () => {
    const { container, rerender } = render(<TaxonomyBar title="CELL TYPES" buckets={[bucket('sudt', 30, HUD_COLORS.cyanWire), bucket('dao', 70, HUD_COLORS.orange)]} />);
    const sudt = container.querySelector<HTMLElement>('[data-taxonomy-segment="sudt"]')!;
    expect(sudt.style.transition).toBe(answering('width'));
    rerender(<TaxonomyBar title="CELL TYPES" buckets={[bucket('sudt', 40, HUD_COLORS.cyanWire), bucket('dao', 60, HUD_COLORS.orange)]} />);
    expect(container.querySelector('[data-taxonomy-segment="sudt"]')).toBe(sudt);
    expect(sudt.style.width).toBe('40%');
  });

  it('TX HORIZON\'s hours grow by their height', () => {
    const { container, rerender } = render(<TransactionHorizonReadout source={enrichmentSource} record={horizon(100)} />);
    const hours = () => Array.from(container.querySelectorAll<HTMLElement>('[data-transaction-hour-count]'));
    expect(hours()).toHaveLength(24);
    for (const hour of hours()) expect(hour.style.transition).toBe(answering('height'));
    const now = hours()[23];
    const before = now.style.height;
    rerender(<TransactionHorizonReadout source={enrichmentSource} record={horizon(500)} />);
    expect(hours()[23]).toBe(now);
    expect(now.style.height).not.toBe(before);
  });

  it('STAGE·07\'s funnel and its mixes', () => {
    const scenario = populationReviewScenarios().find((entry) => entry.id === 'chain-scope-mainnet')!;
    const { container } = render(<StageCapacityPanel stats={stats} model={scenario.model} />);
    const fills = [
      ...Array.from(container.querySelectorAll<HTMLElement>('[data-funnel-fill]')),
      ...Array.from(container.querySelectorAll<HTMLElement>('[data-mix-segment]')),
    ];
    expect(fills.length).toBeGreaterThan(3);
    for (const fill of fills) expect(fill.style.transition).toBe(travel('width'));
  });

  it('and every one of them lands at its measure when motion has been asked to stop', () => {
    askForStillness();
    const scenario = populationReviewScenarios().find((entry) => entry.id === 'chain-scope-mainnet')!;
    const { container } = render(
      <>
        <Gauge ratio={0.2} color={HUD_COLORS.cyanWire} />
        <TopBand accent={HUD_COLORS.cyanWire} title="COMPOSING" top={0} fill={0.25} />
        <NetworkPanel summary={summary} enrichmentSource={enrichmentSource} syncRatio={0.4} consensus={consensus(44, 2, 1)} networkAtlas={atlas(28)} />
        <TaxonomyBar title="CELL TYPES" buckets={[bucket('sudt', 30, HUD_COLORS.cyanWire)]} />
        <TransactionHorizonReadout source={enrichmentSource} record={horizon(100)} />
        <StageCapacityPanel stats={stats} model={scenario.model} />
      </>,
    );
    const fills = Array.from(container.querySelectorAll<HTMLElement>(
      '[data-fill], [data-top-band-fill], [data-consensus-segment], [data-network-sync-fill], [data-reach-segment], [data-atlas-bucket], [data-taxonomy-segment], [data-transaction-hour-count], [data-funnel-fill], [data-mix-segment]',
    ));
    expect(fills.length).toBeGreaterThan(40);
    // Nothing travels; a segment with a gloss keeps its ink fade (a DOM fade).
    for (const fill of fills) expect(fill.style.transition).toBe(fill.matches(ANSWERING) ? inkFade : 'none');
  });
});
