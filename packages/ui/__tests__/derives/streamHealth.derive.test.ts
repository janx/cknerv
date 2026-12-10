import { describe, expect, it } from 'vitest';
import type { StreamHealth } from '@cknerv/cache';

import {
  deriveNodeStreamHealth,
  deriveStreamHealthSummary,
  formatStreamAge,
  formatStreamChannels,
  NODE_STAMP_PUBLISH_STEP_MS,
  nodeStreamHealthLifecycleChanged,
  nodeStreamHealthNeedsPublish,
  joinStreamChannels,
  streamInterruptedChannels,
  streamOutageEarnsRecovery,
  type NodeStreamHealth,
} from '../../src/derives/streamHealth.derive';
import { hudDocumentTitle, titleTipFrozen } from '../../src/derives/documentTitle.derive';
import { HUD_MOTION } from '../../src/components/hud/hudTheme';

function health(
  phase: StreamHealth['phase'],
  lastMessageAtMs: number | null,
  attempt = 0,
): StreamHealth {
  return { phase, lastMessageAtMs, attempt, reason: null };
}

describe('deriveStreamHealthSummary', () => {
  it('keeps both live streams nominal and reports the older heartbeat age', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('live', 9_000),
      cells: health('live', 8_000),
    }, 10_000);

    expect(summary).toEqual({
      phase: 'live',
      affectedChannels: [],
      lastMessageAgeMs: 2_000,
      attempt: 0,
      nodeFault: null,
    });
  });

  it('lets stale win while attributing every non-live channel explicitly', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('retrying', 7_000, 2),
      cells: health('stale', 6_000, 3),
    }, 10_000);

    expect(summary.phase).toBe('stale');
    expect(summary.affectedChannels).toEqual(['chain', 'cells']);
    expect(summary.attempt).toBe(3);
    expect(summary.lastMessageAgeMs).toBe(4_000);
  });

  it('does not invent freshness before both transports receive a frame', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('connecting', null),
      cells: health('live', 9_000),
    }, 10_000);
    expect(summary.lastMessageAgeMs).toBeNull();
    expect(formatStreamAge(summary.lastMessageAgeMs)).toBe('AWAITING FRAME');
  });

  it('surfaces a dead semantics stream while the core streams stay live', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('live', 9_000),
      cells: health('live', 9_500),
      semantics: health('stale', 2_000, 4),
    }, 10_000);

    expect(summary.phase).toBe('stale');
    expect(summary.affectedChannels).toEqual(['semantics']);
    expect(summary.attempt).toBe(4);
    expect(formatStreamChannels(summary.affectedChannels)).toBe('SEMANTICS');
  });

  it('times the frozen channel, not a live one whose stamp stopped advancing', () => {
    // A live tracker publishes lifecycle changes only, so `chain`/`cells` still
    // carry the stamp from the instant they went live — here, session start.
    // The banner must report how long SEMANTICS has been silent.
    const summary = deriveStreamHealthSummary({
      chain: health('live', 1_000),
      cells: health('live', 1_200),
      semantics: health('stale', 9_000, 2),
    }, 10_000);

    expect(summary.lastMessageAgeMs).toBe(1_000);
  });

  it('behaves identically with the optional channel absent or undefined', () => {
    const twoChannels = deriveStreamHealthSummary({
      chain: health('live', 9_000),
      cells: health('live', 8_000),
    }, 10_000);
    const explicitUndefined = deriveStreamHealthSummary({
      chain: health('live', 9_000),
      cells: health('live', 8_000),
      semantics: undefined,
    }, 10_000);
    expect(explicitUndefined).toEqual(twoChannels);
  });
});

describe('stream health formatting', () => {
  it('formats channel attribution and bounded ages', () => {
    expect(formatStreamChannels(['chain', 'cells'])).toBe('CHAIN + CELLS');
    expect(formatStreamAge(67_800)).toBe('1M 07S');
  });

  // D-11, U-20: one clock, one spelling. The silence pads its second unit as
  // `formatAge` does, so the band's line holds its length while it counts.
  it('pads the second unit the way a clock reads, and never the first', () => {
    expect(formatStreamAge(9_400)).toBe('9S');
    expect(formatStreamAge(60_000)).toBe('1M 00S');
    expect(formatStreamAge(69_000)).toBe('1M 09S');
    expect(formatStreamAge(70_000)).toBe('1M 10S');
    expect(formatStreamAge(605_000)).toBe('10M 05S');
    // Inside the minutes tier the reading never changes length as the seconds wrap.
    const lengths = new Set<number>();
    for (let second = 60; second < 600; second += 1) lengths.add(formatStreamAge(second * 1000).length);
    expect([...lengths]).toEqual(['1M 00S'.length]);
  });
});

describe('the node channel', () => {
  const probe = (
    over: Partial<Parameters<typeof deriveNodeStreamHealth>[0]> = {},
  ) => deriveNodeStreamHealth({
    degraded: false,
    adapters: [{ name: 'cknerv-adapter-ckb', alive: true }],
    tipAgeMs: 4_000,
    quarantinedProjections: [],
    ...over,
  }, 10_000);

  it('is live while the server is well, and stamps the tip it last saw', () => {
    expect(probe()).toEqual({
      phase: 'live',
      attempt: 0,
      lastMessageAtMs: 6_000,
      reason: null,
      fault: null,
    });
  });

  it('freezes the moment the adapter to the node is gone', () => {
    const health = probe({
      degraded: true,
      adapters: [{ name: 'cknerv-adapter-ckb', alive: false }],
    });
    expect(health.phase).toBe('stale');
    expect(health.reason).toBe('closed');
    expect(health.fault).toEqual({ kind: 'unreachable' });
    // No dwell and no attempt count: the supervisor it reads flips an adapter
    // dead once and never back, so one reading is already settled.
    expect(health.attempt).toBe(0);
  });

  it('does not blame the node for a fault that is not the node\'s', () => {
    // `degraded` is true for a quarantined projection too, and the adapter
    // list is what says whether the NODE is the reason. With nothing named in
    // the roster there is no reading here at all.
    expect(probe({ degraded: true }).phase).toBe('live');
    expect(probe({ degraded: true }).fault).toBeNull();
  });

  it('freezes with its own word when a view of the chain stopped being built', () => {
    const health = probe({ degraded: true, quarantinedProjections: ['cells'] });
    // Same register as the node's own outage — a panel is showing a number
    // that will not change again — and a different cause.
    expect(health.phase).toBe('stale');
    expect(health.fault).toEqual({ kind: 'quarantined', projections: ['cells'] });
    // `lagged`, not `closed`: nothing closed. A quarantined projection is a
    // view that stopped keeping up with the mutations behind it.
    expect(health.reason).toBe('lagged');
  });

  it('ranks a node that is gone above a view that stopped', () => {
    // Both true. The graver one is the one worth an errand, and the ranking is
    // the channel's rather than the banner's.
    expect(probe({
      degraded: true,
      adapters: [{ name: 'cknerv-adapter-ckb', alive: false }],
      quarantinedProjections: ['cells', 'semantics'],
    }).fault).toEqual({ kind: 'unreachable' });
  });

  it('reads the roster only through the gate the server states', () => {
    // A roster with nothing wrong beside it is not a quarantine: `degraded` is
    // the server's own answer to "is one of these worth reading", and a body
    // that contradicts itself is read the calm way.
    expect(probe({ quarantinedProjections: ['cells'] }).phase).toBe('live');
  });

  it('reports a tip it has never seen as no stamp rather than as age zero', () => {
    expect(probe({ tipAgeMs: null }).lastMessageAtMs).toBeNull();
  });

  it('lets the node channel carry the summary and name itself', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('live', 9_500),
      cells: health('live', 9_400),
      node: probe({
        degraded: true,
        adapters: [{ name: 'cknerv-adapter-ckb', alive: false }],
      }),
    }, 10_000);
    expect(summary.phase).toBe('stale');
    expect(summary.affectedChannels).toEqual(['node']);
    expect(formatStreamChannels(summary.affectedChannels)).toBe('NODE');
    // The age the band prints is the tip's own, which is the whole point of
    // carrying `tip_age_ms` as the stamp.
    expect(summary.lastMessageAgeMs).toBe(4_000);
    // …and the CAUSE rides with it. Folding it into the phase would lose it,
    // and the banner is handed nothing but this summary.
    expect(summary.nodeFault).toEqual({ kind: 'unreachable' });
  });

  it('carries no cause at all when no node channel is subscribed', () => {
    const summary = deriveStreamHealthSummary({
      chain: health('stale', 5_000),
      cells: health('live', 9_400),
    }, 10_000);
    expect(summary.nodeFault).toBeNull();
  });
});

describe('nodeStreamHealthLifecycleChanged', () => {
  const live = (lastMessageAtMs: number): NodeStreamHealth => ({
    phase: 'live', attempt: 0, lastMessageAtMs, reason: null, fault: null,
  });
  const quarantined = (projections: string[]): NodeStreamHealth => ({
    phase: 'stale',
    attempt: 0,
    lastMessageAtMs: 1_000,
    reason: 'lagged',
    fault: { kind: 'quarantined', projections },
  });

  it('reads a moved freshness stamp as no event at all', () => {
    // `lastMessageAtMs` is `now − tipAgeMs`: it moves on every 2 s poll, and
    // the banner prints nothing at all while every channel is live. Publishing
    // for it re-rendered App and the HUD twice a second (report L6-6).
    expect(nodeStreamHealthLifecycleChanged(live(1_000), live(3_000))).toBe(false);
  });

  it('reads the phase, the reason and the fault as the channel speaking', () => {
    expect(nodeStreamHealthLifecycleChanged(live(1_000), {
      ...live(1_000), phase: 'stale',
    })).toBe(true);
    expect(nodeStreamHealthLifecycleChanged(live(1_000), {
      ...live(1_000), reason: 'closed',
    })).toBe(true);
    expect(nodeStreamHealthLifecycleChanged(live(1_000), {
      ...live(1_000), fault: { kind: 'unreachable' },
    })).toBe(true);
  });

  it('tells two faults of the same rank apart by their named list', () => {
    // The banner prints the names, so a quarantine of a different view is a
    // different sentence — and the same list restated is not.
    expect(nodeStreamHealthLifecycleChanged(
      quarantined(['cells']), quarantined(['cells']),
    )).toBe(false);
    expect(nodeStreamHealthLifecycleChanged(
      quarantined(['cells']), quarantined(['semantics']),
    )).toBe(true);
    expect(nodeStreamHealthLifecycleChanged(
      quarantined(['cells']), quarantined(['cells', 'semantics']),
    )).toBe(true);
    expect(nodeStreamHealthLifecycleChanged(
      quarantined(['cells']), { ...quarantined(['cells']), fault: { kind: 'unreachable' } },
    )).toBe(true);
  });

  it('treats silence as a reading of its own, once', () => {
    // `null` is this channel's word for "the server will not answer, and that
    // is the SOCKETS' story" — an event when it arrives, and not again.
    expect(nodeStreamHealthLifecycleChanged(null, null)).toBe(false);
    expect(nodeStreamHealthLifecycleChanged(live(1_000), null)).toBe(true);
    expect(nodeStreamHealthLifecycleChanged(null, live(1_000))).toBe(true);
  });
});

describe('nodeStreamHealthNeedsPublish', () => {
  const live = (lastMessageAtMs: number): NodeStreamHealth => ({
    phase: 'live', attempt: 0, lastMessageAtMs, reason: null, fault: null,
  });
  const quarantined = (lastMessageAtMs: number | null): NodeStreamHealth => ({
    phase: 'stale',
    attempt: 0,
    lastMessageAtMs,
    reason: 'lagged',
    fault: { kind: 'quarantined', projections: ['cells'] },
  });

  it('publishes every lifecycle event, whatever the stamp did', () => {
    expect(nodeStreamHealthNeedsPublish(live(1_000), quarantined(1_000))).toBe(true);
    expect(nodeStreamHealthNeedsPublish(quarantined(1_000), live(1_000))).toBe(true);
    expect(nodeStreamHealthNeedsPublish(null, quarantined(1_000))).toBe(true);
    expect(nodeStreamHealthNeedsPublish(quarantined(1_000), null)).toBe(true);
    expect(nodeStreamHealthNeedsPublish(null, null)).toBe(false);
  });

  it('hands nothing over for a live channel\'s stamp, however far it moved', () => {
    // The banner prints nothing at all while every channel is live (L6-6).
    expect(nodeStreamHealthNeedsPublish(live(1_000), live(60_000))).toBe(false);
  });

  it('hands a frozen channel\'s stamp over once it has moved a printable second', () => {
    expect(nodeStreamHealthNeedsPublish(quarantined(10_000), quarantined(10_999))).toBe(false);
    expect(nodeStreamHealthNeedsPublish(
      quarantined(10_000), quarantined(10_000 + NODE_STAMP_PUBLISH_STEP_MS),
    )).toBe(true);
    // Either way: a stamp that went back is an age that went up.
    expect(nodeStreamHealthNeedsPublish(quarantined(10_000), quarantined(9_001))).toBe(false);
    expect(nodeStreamHealthNeedsPublish(quarantined(10_000), quarantined(9_000))).toBe(true);
    // A stamp that did not move is no reading at all — a node that is gone.
    expect(nodeStreamHealthNeedsPublish(quarantined(10_000), quarantined(10_000))).toBe(false);
  });

  it('tells an age from no age at all', () => {
    // `AWAITING FRAME` and `0S` are different readouts.
    expect(nodeStreamHealthNeedsPublish(quarantined(null), quarantined(10_000))).toBe(true);
    expect(nodeStreamHealthNeedsPublish(quarantined(10_000), quarantined(null))).toBe(true);
    expect(nodeStreamHealthNeedsPublish(quarantined(null), quarantined(null))).toBe(false);
  });
});

// C-9: an outage that ends. Its ending is said only when the fault stood long
// enough to have been read — one hold — and it names the channels it was about.
describe('an outage that ends', () => {
  it('earns its ending after one hold, and a blip does not', () => {
    expect(streamOutageEarnsRecovery(10_000, 10_000 + HUD_MOTION.hold)).toBe(true);
    expect(streamOutageEarnsRecovery(10_000, 10_000 + HUD_MOTION.hold - 1)).toBe(false);
    expect(streamOutageEarnsRecovery(10_000, 10_000)).toBe(false);
  });

  it('names the channels that are down, with no clock', () => {
    expect(streamInterruptedChannels({
      chain: health('live', 1),
      cells: health('stale', 1),
      semantics: health('retrying', 1),
    })).toEqual(['cells', 'semantics']);
    expect(streamInterruptedChannels({ chain: health('live', 1), cells: health('live', 1) })).toEqual([]);
  });

  it('gathers the channels an outage was about in the band\'s own order, not the order they fell in', () => {
    expect(joinStreamChannels(['semantics'], ['cells'])).toEqual(['cells', 'semantics']);
    expect(joinStreamChannels(['semantics', 'cells'], ['chain'])).toEqual(['chain', 'cells', 'semantics']);
    expect(joinStreamChannels([], ['node', 'chain'])).toEqual(['chain', 'node']);
    expect(joinStreamChannels(['cells'], ['cells'])).toEqual(['cells']);
  });

  it('lets the tab say FROZEN before a tip it can no longer vouch for', () => {
    expect(hudDocumentTitle(undefined, 20_361_090, false)).toBe('CKNERV · #20,361,090');
    expect(hudDocumentTitle(undefined, 20_361_090, true)).toBe('FROZEN · CKNERV · #20,361,090');
    expect(hudDocumentTitle('Red Panda', 7, true)).toBe('FROZEN · CKNERV · Red Panda · #7');
  });

  it('calls the tab\'s tip frozen only when the tip itself is (U-30)', () => {
    const live = { phase: 'live' as const, attempt: 0, lastMessageAtMs: 1, reason: null };
    const stale = { phase: 'stale' as const, attempt: 2, lastMessageAtMs: 1, reason: 'closed' as const };
    expect(titleTipFrozen(undefined)).toBe(false);
    expect(titleTipFrozen({ chain: live, cells: live })).toBe(false);
    expect(titleTipFrozen({ chain: stale, cells: live })).toBe(true);
    // The tip still advances under these: the band names them, the tab does not.
    expect(titleTipFrozen({ chain: live, cells: stale })).toBe(false);
    expect(titleTipFrozen({ chain: live, cells: live, semantics: stale })).toBe(false);
    expect(titleTipFrozen({ chain: { ...stale, phase: 'retrying' }, cells: live })).toBe(false);
    expect(titleTipFrozen({
      chain: live, cells: live, node: { ...stale, fault: { kind: 'quarantined', projections: ['cells'] } },
    })).toBe(false);
    // A dead adapter freezes the tip behind a live chain socket.
    expect(titleTipFrozen({ chain: live, cells: live, node: { ...stale, fault: { kind: 'unreachable' } } })).toBe(true);
  });
});
