import { Profiler } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import type {
  ActivityFeedRecord,
  AssetEcosystemRecord,
  ChainEntry,
  EnrichmentSourceStatus,
  ProtocolEraRecord,
  TransactionHorizonRecord,
} from '@cknerv/types';
import BlockchainReadout, { tipAcknowledges } from '../../../src/components/hud/BlockchainReadout';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';

/** jsdom hands inline colours back as `rgb()`. */
function rgbOf(hex: string): string {
  const h = hex.replace('#', '');
  const channel = (at: number) => parseInt(h.slice(at, at + 2), 16);
  return `rgb(${channel(0)}, ${channel(2)}, ${channel(4)})`;
}

afterEach(cleanup);

const chain: ChainEntry = {
  tip: 16204887, recent_blocks: [], recent_tx_hashes: [], total_blocks: 4217, total_txs: 9338,
  mempool: { pending: 312, proposed: 64, orphan: 0, total_tx_size: 0, total_tx_cycles: 0, min_fee_rate: 0 },
  epoch: { number: 11042, index: 842, length: 1800 }, median_time_ms: 0, difficulty: '0x0',
  chain_name: 'ckb', reorgs: 0, recent_block_intervals_ms: [8000, 7000], recent_block_tx_counts: [2, 3], recent_block_sizes: [500, 800],
  ibd: false, best_known_block: 16204887,
  producers: [], producer_window: [], producer_window_blocks: 0,
};

const source: EnrichmentSourceStatus = {
  source: 'ckbadger',
  status: 'ready',
  capabilities: ['asset_ecosystem', 'dao_state', 'protocol_era', 'activity_feed', 'transaction_horizon', 'fork_watch'],
  validated_anchor: { block: 100, hash: '0xblock100' },
};

const assetEcosystem: AssetEcosystemRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  updated_at_ms: Date.now(),
  total_live_capacity_shannons: '5776320963848791674',
  total_knowledge_bytes: 159_890_202,
  capacity_breakdown: [
    { category: 'dao', capacity_shannons: '837590809032221706', share_bps: 1450 },
    { category: 'other', capacity_shannons: '4938730154816569968', share_bps: 8550 },
  ],
  top_assets: [],
};

const activityFeed: ActivityFeedRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  updated_at_ms: Date.now(),
  window_ms: 3_600_000,
  kinds: [
    {
      kind: 'transfer',
      in_window: 42,
      in_window_capped: false,
      latest: {
        tx_hash: `0x${'22'.repeat(32)}`,
        block: 99,
        timestamp_ms: Date.now(),
        category: 'transfer',
        participant_count: 2,
        amount_shannons: '52668983337',
      },
    },
    { kind: 'dao', in_window: 6, in_window_capped: false },
    { kind: 'token', in_window: 0, in_window_capped: false },
    { kind: 'object', in_window: 0, in_window_capped: false },
    { kind: 'identity', in_window: 0, in_window_capped: false },
    { kind: 'protocol', in_window: 0, in_window_capped: false },
    {
      kind: 'script',
      in_window: 100,
      in_window_capped: true,
      latest: {
        tx_hash: `0x${'11'.repeat(32)}`,
        block: 100,
        timestamp_ms: Date.now(),
        category: 'script',
        label: '.bit Time Info',
        participant_count: 1,
      },
    },
  ],
};

const protocolEra: ProtocolEraRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  updated_at_ms: Date.now(),
  network: 'mainnet',
  indexed_tip_block: 100,
  indexed_tip_epoch: 11_042,
  current: {
    name: 'Mirana',
    edition_year: 2021,
    activation_epoch: 5_414,
    activation_block: 70,
  },
};

const transactionHorizon: TransactionHorizonRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  updated_at_ms: Date.now(),
  current_hour: 12,
  current_day: 345,
  hourly_counts: [0, 6, 12],
  daily_counts: [300, 321, 345],
};

describe('BlockchainReadout · the tip is the hero', () => {
  it('prints the chain head at the hero rung, in a row tall enough for it', () => {
    // CKB·01 wore the hero INK on a 14 px stat-row value: the ink claimed the
    // rank and the size withheld it, and the chain's own head landed fourth on
    // an idle screen (report A, A-3). Hero rung, lifted row.
    const { container } = render(<BlockchainReadout chain={chain} />);
    const row = container.querySelector('[data-hud-stat-lift="hero"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain('#16,204,887');
    const numeral = row.querySelector('span:last-child > span') as HTMLElement;
    expect(numeral.style.fontSize).toBe('22px');
    expect(numeral.style.lineHeight).toBe('1');
  });

  it('keeps the hero when the rail folds — the five chain rows never fold', () => {
    const { container } = render(<BlockchainReadout chain={chain} folded />);
    const row = container.querySelector('[data-hud-stat-lift="hero"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain('#16,204,887');
  });
});

describe('BlockchainReadout · a lifetime tally is not an alarm', () => {
  const reorged = { ...chain, reorgs: 109 };
  const reorgRow = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>('div'))
      .find((row) => (row.textContent ?? '').startsWith('Reorgs'));

  it('prints a session-long count in plain ink while nothing is reorging', () => {
    // 109 reorgs is an ordinary uncle rate, not 109 problems: the count was
    // red for the life of every session, beside `● NOMINAL` in the strip
    // (report A, A-5).
    const { container } = render(<BlockchainReadout chain={reorged} />);
    const value = reorgRow(container)?.lastElementChild as HTMLElement;
    expect(value.textContent).toBe('109');
    expect(value.style.color).toBe(rgbOf(HUD_COLORS.ink));
    expect(value.style.color).not.toBe(rgbOf(HUD_COLORS.danger));
  });

  it('wears the severity while one is actually happening', () => {
    const { container } = render(<BlockchainReadout chain={reorged} reorgLive />);
    const value = reorgRow(container)?.lastElementChild as HTMLElement;
    expect(value.textContent).toBe('109');
    expect(value.style.color).toBe(rgbOf(HUD_COLORS.danger));
  });
});

describe('BlockchainReadout', () => {
  it('renders the tip and key chain stats', () => {
    const { container } = render(
      <BlockchainReadout chain={chain} />,
    );
    expect(container.textContent).toContain('#16,204,887');
    expect(container.querySelector('[data-epoch-number]')?.textContent).toBe('#11,042');
    expect(container.querySelector('[data-epoch-progress]')?.textContent?.trim()).toBe('842 / 1,800');
    expect(container.textContent).not.toContain('11042.842/1800');
    expect(container.textContent).not.toContain('Blocks');
    expect(container.textContent).not.toContain('Txs');
    expect(container.textContent).not.toContain('Tps');
    expect(container.textContent).toContain('312 · 64');
    expect(container.textContent).toContain('COMMON KNOWLEDGE BASE');
    expect(container.textContent).toContain('共识基');
    // Capacity is a different scope per surface now: the chain section
    // appears only with a proven chain measurement, and the local slice
    // lives on the mesh rail as its own STAGE SAMPLE panel — never as a
    // section of this one.
    expect(container.textContent).not.toContain('CELL CENSUS');
    expect(container.textContent).not.toContain('STAGE SAMPLE');
    expect(container.textContent).not.toContain('Interval');
    expect(container.textContent).not.toContain('NERVOS DAO');
    expect(container.textContent).not.toContain('ACTIVITY');
    expect(container.textContent).not.toContain('TX HORIZON');
    expect(container.querySelector('[data-protocol-era-state]')).toBeNull();
  });

  it('fuses protocol context into the canonical Epoch row', () => {
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        protocolEra={protocolEra}
      />,
    );
    const badge = container.querySelector<HTMLElement>('[data-protocol-era-state="ready"]');

    expect(container.textContent).toContain('#11,042· MIRANA 2021');
    expect(container.textContent).not.toContain('IDX');
    expect(badge?.dataset.protocolEraLabel).toBe('MIRANA 2021');
    expect(badge?.title).toContain('epoch 5,414, block #70');
    expect(container.textContent).not.toContain('PROTOCOL ERA');
  });

  it('renders the optional activity table, one row per kind', () => {
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        activityFeed={activityFeed}
      />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('ACTIVITY');
    expect(text).toContain('LAST HOUR');
    expect(text).toContain('.bit Time Info');
    expect(text).toContain('526.69 CKB');
    expect(container.querySelectorAll('[data-activity-kind]')).toHaveLength(7);
  });

  it('keeps the whole activity table in a short viewport', () => {
    // The seven rows ARE the section — the fingerprint bar this used to keep
    // instead of them is gone — so a short viewport tightens the frame and
    // drops nothing.
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        activityFeed={activityFeed}
        compactActivity
      />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('ACTIVITY');
    expect(text).toContain('LAST HOUR');
    expect(text).toContain('.bit Time Info');
    expect(container.querySelector('[data-activity-feed-compact="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-activity-kind]')).toHaveLength(7);
  });

  it('renders the hourly horizon without a TPS row', () => {
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        transactionHorizon={transactionHorizon}
      />,
    );
    const text = container.textContent ?? '';
    expect(text).not.toContain('Tps');
    expect(text).toContain('TX HORIZON');
    expect(text).toContain('3/24H');
    expect(text).toContain('HOUR 12');
    expect(text).toContain('DAY 345');
    expect(text).toContain('PEAK/H 12');
    expect(container.querySelectorAll('[data-transaction-hour-count]')).toHaveLength(3);
  });

  it('keeps a compact horizon before activity on short viewports', () => {
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        transactionHorizon={transactionHorizon}
        activityFeed={activityFeed}
        compactActivity
      />,
    );
    const text = container.textContent ?? '';
    expect(text).not.toContain('Tps');
    expect(text).toContain('TX HORIZON');
    expect(text).toContain('H12/D345');
    expect(text.indexOf('TX HORIZON')).toBeLessThan(text.indexOf('ACTIVITY'));
    expect(text).not.toContain('NERVOS DAO');
    expect(text).not.toContain('INDEXED');
    expect(text).not.toContain('IDX');
    expect(text).not.toContain('CKBADGER');
    expect(container.querySelector('[data-transaction-horizon-state="ready"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-transaction-hour-count]')).toHaveLength(0);
  });

  it('orders capacity before horizon and activity', () => {
    const { container } = render(
      <BlockchainReadout
        chain={chain}
        enrichmentSource={source}
        assetEcosystem={assetEcosystem}
        transactionHorizon={transactionHorizon}
        activityFeed={activityFeed}
      />,
    );
    const text = container.textContent ?? '';
    const canonicalAt = text.indexOf('Reorgs');
    const cellCensusAt = text.indexOf('CELL CENSUS');
    const horizonAt = text.indexOf('TX HORIZON');
    const activityAt = text.indexOf('ACTIVITY');

    expect(canonicalAt).toBeGreaterThanOrEqual(0);
    expect(canonicalAt).toBeLessThan(cellCensusAt);
    expect(cellCensusAt).toBeLessThan(horizonAt);
    expect(horizonAt).toBeLessThan(activityAt);
    expect(text).not.toContain('STAGE SAMPLE');
    expect(text).not.toContain('NERVOS DAO');
  });
});

// N-2 (report A, 4; D-1): the number that IS the block made no gesture when a
// block landed. It kicks once now — the hop lock's pulse on `enter` — and only
// for one block arriving.
describe('the tip acknowledges a block', () => {
  const KICK = `cknerv-route-hop-lock-pulse ${HUD_MOTION.enter}ms ${HUD_MOTION.enterEase} 1`;
  const tipOf = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-chain-tip]')!;

  it('kicks for one block arriving, and for nothing else', () => {
    expect(tipAcknowledges(16_204_886, 16_204_887, false)).toBe(true);
    expect(tipAcknowledges(null, 16_204_887, false)).toBe(false);          // a panel opening
    expect(tipAcknowledges(16_204_884, 16_204_887, false)).toBe(false);    // a catch-up
    expect(tipAcknowledges(16_204_887, 16_204_887, false)).toBe(false);    // the same tip
    expect(tipAcknowledges(16_204_888, 16_204_887, false)).toBe(false);    // a reorg
    expect(tipAcknowledges(16_204_886, 16_204_887, true)).toBe(false);     // stillness or a replay
  });

  it('plays the kick once on the new numeral, and keeps it through a render for anything else', () => {
    const { container, rerender } = render(<BlockchainReadout chain={chain} />);
    const first = tipOf(container);
    expect(first.dataset.chainTip).toBe('still');
    expect(first.style.animation).toBe('');

    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 1 }} />);
    const kicked = tipOf(container);
    // A new span: the keyframe plays from its start, once.
    expect(kicked).not.toBe(first);
    expect(kicked.textContent).toBe('#16,204,888');
    expect(kicked.dataset.chainTip).toBe('kick');
    expect(kicked.style.animation).toBe(KICK);
    expect(kicked.style.getPropertyValue('--route-hop-pulse-color')).not.toBe('');

    // A mempool tick inside the kick neither restarts it nor cuts it.
    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 1, mempool: { ...chain.mempool, pending: 400 } }} />);
    expect(tipOf(container)).toBe(kicked);
    expect(kicked.style.animation).toBe(KICK);
  });

  it('stays still for a catch-up, a replay and a visitor who asked for stillness', () => {
    const { container, rerender } = render(<BlockchainReadout chain={chain} />);
    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 3 }} />);
    expect(tipOf(container).dataset.chainTip).toBe('still');
    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 4 }} replaying />);
    expect(tipOf(container).dataset.chainTip).toBe('still');
    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 5 }} reducedMotion />);
    expect(tipOf(container).dataset.chainTip).toBe('still');
    expect(tipOf(container).style.animation).toBe('');
    rerender(<BlockchainReadout chain={{ ...chain, tip: chain.tip + 6 }} />);
    expect(tipOf(container).dataset.chainTip).toBe('kick');
  });

  it('costs no render beyond the one the tip already causes', () => {
    let renders = 0;
    const view = (tip: number) => (
      <Profiler id="ckb" onRender={() => { renders += 1; }}>
        <BlockchainReadout chain={{ ...chain, tip }} />
      </Profiler>
    );
    const { rerender } = render(view(chain.tip));
    expect(renders).toBe(1);
    rerender(view(chain.tip + 1));
    expect(renders).toBe(2);
  });
});
