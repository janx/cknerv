// Subjects for the phone entity cards' tests (T15): one of each dialect, each
// carrying every reading its card can print, so a fact printed twice would
// show.
import type {
  ChainEntry,
  ChainNode,
  Peer,
  PeerSightingRecord,
  RosterNode,
} from '@cknerv/types';
import type { PeerSightingState } from '../../src/components/hud/PeerSightingPlate';
import type { MinerNodeSubject } from '../../src/components/hud/MinerNodeCard';
import type {
  ProducerLedgerWindow,
  ProducerStanding,
} from '../../src/derives/blockProducers.derive';

export const NOW_MS = 1_700_000_000_000;
export const TIP = 21_026_203;
export const LOCAL_VERSION = '0.210.0';

export function peer(overrides: Partial<Peer> = {}): Peer {
  return {
    node_id: 'QmZgcFN3ab0123456789',
    addr: '20.52.236.172:54308',
    direction: 'outbound',
    version: LOCAL_VERSION,
    latency_ms: 397,
    best_known: TIP - 1,
    connected_ms: 46 * 3_600_000 + 57 * 60_000,
    ...overrides,
  };
}

export function sightingRecord(overrides: Partial<PeerSightingRecord> = {}): PeerSightingRecord {
  return {
    source: 'ckbadger',
    as_of: { block: TIP, hash: '0xanchor' },
    updated_at_ms: NOW_MS,
    node_id: 'QmZgcFN3ab0123456789',
    country: 'DE',
    asn: 'AS8075 MICROSOFT CORPORATION',
    client_version: LOCAL_VERSION,
    protocols: ['/ckb/syn'],
    first_seen_ms: NOW_MS - 20 * 86_400_000,
    last_seen_ms: NOW_MS - (69 * 60_000),
    reachable: true,
    rtt_ms: 961,
    advertiser_peer_count: 78,
    advertised_address_count: 121,
    ...overrides,
  } as PeerSightingRecord;
}

export function sighting(overrides: Partial<PeerSightingRecord> = {}): PeerSightingState {
  return { phase: 'ready', record: sightingRecord(overrides) };
}

/** A peer the network names and nobody ever verified, with the evidence. */
export function unverified(): PeerSightingState {
  return {
    phase: 'unsighted',
    reason: 'advertised_unverified',
    advertised: {
      last_advertised_at_ms: NOW_MS - 3 * 3_600_000,
      latest_positive_observed_ms: NOW_MS - 5 * 3_600_000,
      furthest_result: 'no_authenticated_session_before_deadline',
      furthest_address: '/ip4/203.0.113.44/tcp/8115/p2p/QmUnverified0123',
      dialed_address_count: 3,
      consecutive_exhausted_rounds: 2,
      advertiser_peer_count: 12,
    },
  };
}

export const node: ChainNode = {
  id: 'ckb:local',
  label: 'CKB',
  is_miner: false,
  version: LOCAL_VERSION,
  connections: 12,
} as ChainNode;

export const chain = {
  tip: TIP,
  chain_name: 'ckb',
  epoch: { number: 15_304, index: 488, length: 1200 },
  best_known_block: TIP,
  ibd: false,
} as unknown as ChainEntry;

/** A colony with one peer past our head (the lag) and one silent. */
export const PEERS: Peer[] = [
  peer({ node_id: 'QmOutA', latency_ms: 51 }),
  peer({ node_id: 'QmOutB', best_known: TIP - 9 }),
  peer({ node_id: 'QmInA', direction: 'inbound', best_known: TIP }),
  peer({ node_id: 'QmInB', direction: 'inbound', best_known: TIP + 6 }),
  peer({ node_id: 'QmInC', direction: 'inbound', best_known: null, latency_ms: null }),
];

export const WEEK: ProducerLedgerWindow = {
  days: 7,
  fromDate: '2026-08-26',
  toDate: '2026-09-01',
  totalBlocks: 67_800,
  fetchedAtMs: 1_756_800_000_000,
  indexedTip: 20_337_488,
};

export function standing(overrides: Partial<ProducerStanding> = {}): ProducerStanding {
  return {
    role: 'producer',
    key: `0x${'eb0c0007'}${'9f76e90b'.repeat(7)}`,
    message: '0.209.0 (d166e28 2026-07-29)  bpool',
    blocks: 96,
    windowBlocks: 200,
    share: 0.48,
    lastSeenMs: NOW_MS - 300_000,
    fan: { drawn: false, reason: 'modal', matchedVersion: null, matched: 0, shareOfVersioned: 0 },
    ledger: {
      blocks: 41_824,
      share: 41_824 / WEEK.totalBlocks,
      address: 'ckb1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq0tpsqq08mkay9ewrfrdwlcghv62qw704s93hhsj',
      balanceShannons: '9829812162369360',
      liveCells: 155_450,
      txCount: 4_094_449,
      lastRewardShannons: null,
      lastRewardBlock: null,
    },
    ...overrides,
  } as ProducerStanding;
}

export function cohort(overrides: Partial<MinerNodeSubject> = {}): MinerNodeSubject {
  return {
    producer: standing(),
    versionedRosterSize: 32,
    ledgerWindow: WEEK,
    networkHashRateHs: Number(715_193_027_957_320_751n) / 8.48,
    ...overrides,
  };
}

export function rosterNode(overrides: Partial<RosterNode> = {}): RosterNode {
  return {
    node_id: 'QmSightedAlpha0123456789',
    addr: '/ip4/203.0.113.44/tcp/8115/p2p/QmSightedAlpha0123456789abcdef',
    state: 'reachable',
    version: '0.116.1',
    country: 'Germany',
    asn: 'AS24940',
    rtt_ms: 212,
    last_reachable_ms: NOW_MS - 120_000,
    last_advertised_ms: NOW_MS - 120_000,
    last_observed_ms: NOW_MS - 120_000,
    latest_positive_observed_ms: NOW_MS - 120_000,
    ...overrides,
  } as RosterNode;
}

export function hearsayNode(): RosterNode {
  return rosterNode({
    state: 'advertised_unverified',
    version: undefined,
    country: undefined,
    asn: undefined,
    rtt_ms: undefined,
    last_reachable_ms: undefined,
    last_observed_ms: NOW_MS - 240_000,
  });
}
