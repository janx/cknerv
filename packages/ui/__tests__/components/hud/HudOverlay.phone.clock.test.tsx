// A PHONE'S RIBBON AND THE SHARED CLOCK.
//
// ECG·04's tab prints the seconds since the last block, so something on a
// phone's HUD changes every second. Five ticks must reach that one span and
// nothing else — not the overlay root, not `PhoneHud`, not the bar, not the
// ribbon — which is what `HudOverlay.clock.test.tsx` holds for the rails, said
// again for the phone's own tree.
import { emptyScriptCensus } from '@cknerv/cache';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChainEntry, ChainNode, Peer } from '@cknerv/types';
import type { CellsStats } from '../../../src/derives/cellsStats.derive';
import type { StreamHealthChannels } from '../../../src/derives/streamHealth.derive';
import {
  completeBootPhase,
  resetBootSequenceForTest,
  type BootPhaseId,
} from '../../../src/boot/bootSequence';
import { resetHudClockForTest } from '../../../src/components/hud/hudClock';

const { renders, bump, counted } = vi.hoisted(() => {
  const renders = new Map<string, number>();
  const bump = (name: string) => renders.set(name, (renders.get(name) ?? 0) + 1);
  const counted = (name: string) => async (
    importOriginal: () => Promise<Record<string, unknown>>,
  ) => {
    const original = await importOriginal();
    const { createElement, memo } = await import('react');
    type Props = Record<string, unknown>;
    const Original = original.default as import('react').ComponentType<Props>;
    return {
      ...original,
      default: memo(function Counted(props: Props) {
        bump(name);
        return createElement(Original, props);
      }),
    };
  };
  return { renders, bump, counted };
});

vi.mock('../../../src/components/hud/PhoneHud', counted('PhoneHud'));
vi.mock('../../../src/components/hud/ModuleTabs', counted('ModuleTabs'));
vi.mock('../../../src/components/hud/StatusStrip', counted('StatusStrip'));
// The overlay's body reads the stream phase once per render: counted there.
vi.mock('../../../src/derives/streamHealth.derive', async (importOriginal) => {
  const original = await importOriginal<
    typeof import('../../../src/derives/streamHealth.derive')
  >();
  return {
    ...original,
    deriveStreamHealthPhase: (channels: StreamHealthChannels) => {
      bump('HudOverlay');
      return original.deriveStreamHealthPhase(channels);
    },
  };
});

import HudOverlay from '../../../src/components/hud/HudOverlay';

const BOOT_RECORD_PHASES: readonly Exclude<BootPhaseId, 'seeding'>[] = [
  'instrument', 'snapshot', 'decode', 'gl', 'first_light', 'fabric', 'data_plane',
];

beforeEach(() => {
  resetBootSequenceForTest();
  for (const id of BOOT_RECORD_PHASES) completeBootPhase(id);
  renders.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-16T10:00:00Z'));
  // A phone in portrait: the HUD's one query answers by width.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /max-width:\s*560px/.test(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  resetHudClockForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetBootSequenceForTest();
});

const peers: Peer[] = [{ node_id: 'n', addr: 'a', direction: 'outbound', version: '0.201.0', latency_ms: 84, best_known: 16204887, connected_ms: 1000 }];
const localNode: ChainNode = { id: 'ckb:local', label: 'local', is_miner: false, version: '0.201.0', connections: 47 };
const cellsStats: CellsStats = { born: 28431, live: 19204, dead: 9227, byKind: { wallet: 11302, dex: 4118, cf: 2401, ckbloom: 1383, generic: 0 }, capacityShannons: 0, inView: 19204, dataBearing: 0, byLock: { sighash: 0, multisig: 0, acp: 0, omnilock: 0, other: 0 }, byAsset: { native: 0, sudt: 0, xudt: 0, dao: 0, spore: 0, other: 0, object: 0, identity: 0 }, scripts: emptyScriptCensus() };

describe('a phone\'s module tabs and the shared clock', () => {
  it('lets five ticks reach ECG·04\'s value and nothing else', () => {
    const now = Date.now();
    const chain: ChainEntry = {
      tip: 16204887, recent_blocks: [], recent_tx_hashes: [], total_blocks: 4217, total_txs: 9338,
      mempool: { pending: 312, proposed: 64, orphan: 0, total_tx_size: 0, total_tx_cycles: 0, min_fee_rate: 0 },
      epoch: { number: 11042, index: 842, length: 1800 }, median_time_ms: 0, difficulty: '0x0',
      chain_name: 'ckb', reorgs: 0, recent_block_intervals_ms: [8000], recent_block_tx_counts: [2], recent_block_sizes: [500],
      ibd: false, best_known_block: 16204887,
      producers: [], producer_window: [], producer_window_blocks: 0,
      last_block_ts_ms: now - 2_000,
    };
    const streamHealth: StreamHealthChannels = {
      chain: { phase: 'live', attempt: 0, lastMessageAtMs: now, reason: null },
      cells: { phase: 'live', attempt: 0, lastMessageAtMs: now, reason: null },
    };
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} streamHealth={streamHealth} />,
    );
    // Past the count-off, which renders the root once a beat.
    for (let beat = 0; beat < 10; beat += 1) act(() => { vi.advanceTimersByTime(130); });
    const pulse = () => container.querySelector('[data-module-tab="pulse"] [data-module-tab-value]')?.textContent;
    const before = Object.fromEntries(
      ['HudOverlay', 'PhoneHud', 'ModuleTabs', 'StatusStrip'].map((name) => [name, renders.get(name) ?? 0]),
    );
    expect(before.ModuleTabs).toBeGreaterThan(0);
    const first = pulse();
    expect(first).toMatch(/^\d+\.\dS$/);

    act(() => { vi.advanceTimersByTime(5_000); });

    expect(pulse()).toMatch(/^\d+\.\dS$/);
    expect(pulse()).not.toBe(first);
    expect(Object.fromEntries(
      ['HudOverlay', 'PhoneHud', 'ModuleTabs', 'StatusStrip'].map((name) => [name, renders.get(name) ?? 0]),
    )).toEqual(before);
  });
});
