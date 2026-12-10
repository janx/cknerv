import { describe, expect, it } from 'vitest';
import type { Peer } from '@cknerv/types';
import {
  derivePeerLinkInstrument,
  formatLinkUptime,
  PEER_LINK_ACCENT_HEX,
  PEER_LINK_FACETS,
  peerSyncReadout,
  peerVersionMismatch,
  selectedPeerLinkAccent,
  type PeerLinkFacet,
} from '../../src/derives/peerLinkInstrument.derive';
import { latencyToRadius01, peerAngle, PEER_COLORS } from '../../src/derives/peers.derive';
import { PEER_NETWORK_HEX, PEER_NETWORK_PALETTE } from '../../src/visualPalette';
import { HUD_COLORS } from '../../src/components/hud/hudTheme';

const LOCAL_VERSION = '0.201.0';
const TIP = 16_204_887;

function peer(overrides: Partial<Peer> = {}): Peer {
  return {
    node_id: 'QmPeerAlpha0123456789',
    addr: '10.0.0.1:8115',
    direction: 'outbound',
    version: LOCAL_VERSION,
    latency_ms: 84,
    best_known: TIP,
    connected_ms: 3_725_000,
    ...overrides,
  };
}

function factColor(p: Peer, facet: PeerLinkFacet, tip = TIP): string | undefined {
  return derivePeerLinkInstrument(p, tip, LOCAL_VERSION).facts
    .find((fact) => fact.facet === facet)?.color;
}

function factValue(p: Peer, facet: PeerLinkFacet, tip = TIP): string {
  const row = derivePeerLinkInstrument(p, tip, LOCAL_VERSION).facts
    .find((fact) => fact.facet === facet);
  if (!row) throw new Error(`no ${facet} fact row`);
  return row.value;
}

describe('peerLinkInstrument derive — scene geometry', () => {
  it('delegates the compass ring to the scene mapping, mid ring when unknown', () => {
    expect(derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION).ring01)
      .toBe(latencyToRadius01(84));
    expect(derivePeerLinkInstrument(peer({ latency_ms: null }), TIP, LOCAL_VERSION).ring01)
      .toBe(0.5);
    expect(derivePeerLinkInstrument(peer({ latency_ms: undefined }), TIP, LOCAL_VERSION).ring01)
      .toBe(0.5);
    // The rim is the cap, not the largest sample seen.
    expect(derivePeerLinkInstrument(peer({ latency_ms: 4000 }), TIP, LOCAL_VERSION).ring01)
      .toBe(1);
  });

  it('reads the bearing from the same id hash the colony places nodes with', () => {
    const p = peer({ node_id: 'QmSomeOtherPeer' });
    expect(derivePeerLinkInstrument(p, TIP, LOCAL_VERSION).bearingRad)
      .toBe(peerAngle('QmSomeOtherPeer'));
  });

  it('marks unmeasured latency instead of printing the fallback as a reading', () => {
    const unknown = derivePeerLinkInstrument(peer({ latency_ms: null }), TIP, LOCAL_VERSION);
    expect(unknown.latencyKnown).toBe(false);
    expect(unknown.latencyMs).toBeNull();
    expect(unknown.ring01).toBe(0.5);

    const measured = derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION);
    expect(measured.latencyKnown).toBe(true);
    expect(measured.latencyMs).toBe(84);
  });
});

describe('peerLinkInstrument derive — sync tri-state', () => {
  it('reports at-tip only on an exact match', () => {
    const at = peerSyncReadout(TIP, TIP);
    expect(at.state).toBe('at-tip');
    expect(at.delta).toBe(0);
    expect(at.label).toBe('AT TIP');
    expect(at.color).toBe(HUD_COLORS.nominal);
  });

  it('reports behind with the block distance', () => {
    const behind = peerSyncReadout(TIP - 7, TIP);
    expect(behind.state).toBe('behind');
    expect(behind.delta).toBe(7);
    expect(behind.label).toBe('7 BEHIND');
    expect(behind.color).toBe(HUD_COLORS.caution);
  });

  it('surfaces AHEAD rather than collapsing it into AT TIP — it means WE lag', () => {
    // The rail panel this card replaces printed `AT TIP` for best_known >= tip,
    // hiding the one state that is actionable for the local node.
    const ahead = peerSyncReadout(TIP + 1, TIP);
    expect(ahead.state).toBe('ahead');
    expect(ahead.state).not.toBe('at-tip');
    expect(ahead.delta).toBe(1);
    expect(ahead.label).toBe('1 AHEAD');
    // Loudest of the three tiers.
    expect(ahead.color).toBe(HUD_COLORS.danger);
  });

  it('holds the boundary exactly at tip, tip+1 and tip-1', () => {
    expect(peerSyncReadout(TIP, TIP).state).toBe('at-tip');
    expect(peerSyncReadout(TIP + 1, TIP).state).toBe('ahead');
    expect(peerSyncReadout(TIP - 1, TIP).state).toBe('behind');
  });

  it('treats absent or non-finite heights as uncharted, never as at-tip', () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const readout = peerSyncReadout(value, TIP);
      expect(readout.state).toBe('unknown');
      expect(readout.delta).toBe(0);
      expect(readout.label).toBe('UNCHARTED');
      expect(readout.color).toBe(HUD_COLORS.dim);
    }
  });

  it('groups large deltas the way the rest of the HUD prints heights', () => {
    expect(peerSyncReadout(TIP - 12_345, TIP).label).toBe('12,345 BEHIND');
  });
});

describe('peerLinkInstrument derive — accent agrees with the scene', () => {
  it('resolves the same hue the colony tints the measured node with', () => {
    const outbound = derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION);
    expect(outbound.colorKind).toBe('outbound');
    expect(outbound.accent).toBe(PEER_NETWORK_HEX.outbound);

    const inbound = derivePeerLinkInstrument(
      peer({ direction: 'inbound' }),
      TIP,
      LOCAL_VERSION,
    );
    expect(inbound.accent).toBe(PEER_NETWORK_HEX.inbound);
  });

  it('lets a version mismatch win over direction, in the scene violet', () => {
    const mismatched = derivePeerLinkInstrument(
      peer({ version: '0.114.0' }),
      TIP,
      LOCAL_VERSION,
    );
    expect(mismatched.versionMismatch).toBe(true);
    expect(mismatched.colorKind).toBe('version');
    expect(mismatched.accent).toBe(PEER_NETWORK_HEX.version);
    // Same constant the ColonyNodes float triple is converted from — one hue,
    // two encodings, never a second violet.
    expect(PEER_LINK_ACCENT_HEX.version).toBe(PEER_NETWORK_HEX.version);
    expect(PEER_COLORS.version).toBe(PEER_NETWORK_PALETTE.version);
  });

  it('calls an unreported version silence, not disagreement', () => {
    expect(peerVersionMismatch(peer({ version: '' }), LOCAL_VERSION)).toBe(false);
    expect(peerVersionMismatch(peer(), '')).toBe(false);
    expect(peerVersionMismatch(peer({ version: '0.114.0' }), LOCAL_VERSION)).toBe(true);
  });
});

describe('selectedPeerLinkAccent', () => {
  const base = { peer: peer(), tip: TIP, localVersion: LOCAL_VERSION };

  it('falls back to the base scene accent with no facet selected', () => {
    expect(selectedPeerLinkAccent(base, null)).toBe(PEER_NETWORK_HEX.outbound);
    expect(selectedPeerLinkAccent(base, 'addr')).toBe(PEER_NETWORK_HEX.outbound);
    expect(selectedPeerLinkAccent(base, 'direction')).toBe(PEER_NETWORK_HEX.outbound);
    expect(selectedPeerLinkAccent(base, 'uptime')).toBe(PEER_NETWORK_HEX.outbound);
  });

  it('tints the SYNC facet by the sync state', () => {
    expect(selectedPeerLinkAccent(base, 'sync')).toBe(HUD_COLORS.nominal);
    expect(selectedPeerLinkAccent(
      { ...base, peer: peer({ best_known: TIP - 5 }) },
      'sync',
    )).toBe(HUD_COLORS.caution);
    expect(selectedPeerLinkAccent(
      { ...base, peer: peer({ best_known: TIP + 5 }) },
      'sync',
    )).toBe(HUD_COLORS.danger);
    expect(selectedPeerLinkAccent(
      { ...base, peer: peer({ best_known: null }) },
      'sync',
    )).toBe(HUD_COLORS.dim);
  });

  it('tints the VERSION facet violet only on a real mismatch', () => {
    expect(selectedPeerLinkAccent(
      { ...base, peer: peer({ version: '0.114.0' }) },
      'version',
    )).toBe(PEER_NETWORK_HEX.version);

    // Agreement is not a colour. This branch used to answer `nominal` — a
    // green that appears nowhere else on this card and means "state OK"
    // everywhere else in the HUD — over a fact row whose own colour is
    // `undefined`, so the line and the row it pointed at were two different
    // things. Two versions that match is the ordinary condition of a link, and
    // the ordinary condition has no tint of its own.
    expect(selectedPeerLinkAccent(base, 'version')).toBe(PEER_NETWORK_HEX.outbound);
    expect(factColor(peer(), 'version')).toBeUndefined();
  });

  it('has no PING facet to tint, the register having given the reading up', () => {
    // PING carried the identical oversight in the identical shape — chrome
    // `cyanWire` for a facet with no colour of its own — and it is no longer a
    // facet at all (C-6): the compass IS the latency, the strip's header
    // brackets it, and the dossier compares it with the crawler's dial.
    expect([...PEER_LINK_FACETS]).not.toContain('ping');
    const instrument = derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION);
    expect(instrument.facts.map((fact) => fact.facet)).not.toContain('ping');
    // …and the reading itself is still on the instrument, for the compass and
    // the strip to draw.
    expect(instrument.latencyMs).toBe(84);
    expect(instrument.ring01).toBeGreaterThan(0);
  });

  it('never tints a tether a colour the card is not already showing', () => {
    // The general form, and the one that would have caught both of the above
    // the day they were written. The connector's whole contract is that it
    // wears "the colour that facet's own instrument is already speaking", so
    // there are exactly two legal answers per facet: the fact row's own
    // colour, or the card accent the row falls back to when it carries none. A
    // third colour is a line pointing at a fact painted in something the fact
    // is not wearing.
    //
    // Walked over the whole branch space rather than pinned facet by facet —
    // a mismatched version and a peer that dialed us both move the card
    // accent, and a rule stated on one peer would say nothing about the other.
    const subjects = [
      peer(),
      peer({ direction: 'inbound' }),
      peer({ version: '0.114.0' }),
      peer({ version: '0.114.0', direction: 'inbound' }),
      peer({ best_known: TIP - 5 }),
      peer({ best_known: TIP + 5 }),
      peer({ best_known: null, latency_ms: null, version: '', addr: '' }),
    ];
    const offenders: string[] = [];
    for (const subject of subjects) {
      const instrument = derivePeerLinkInstrument(subject, TIP, LOCAL_VERSION);
      for (const facet of PEER_LINK_FACETS) {
        const row = instrument.facts.find((fact) => fact.facet === facet);
        const allowed = new Set([instrument.accent, ...(row?.color ? [row.color] : [])]);
        const tether = selectedPeerLinkAccent(
          { peer: subject, tip: TIP, localVersion: LOCAL_VERSION },
          facet,
        );
        if (allowed.has(tether)) continue;
        offenders.push(
          `${subject.direction}/${subject.version || 'no version'}/${facet}`
          + ` → ${tether}, which the card is wearing nowhere`,
        );
      }
    }

    expect(offenders).toEqual([]);
  });

  it('keeps the mismatch violet as the base accent under a neutral facet', () => {
    const mismatched = { ...base, peer: peer({ version: '0.114.0' }) };
    expect(selectedPeerLinkAccent(mismatched, 'addr')).toBe(PEER_NETWORK_HEX.version);
    expect(selectedPeerLinkAccent(mismatched, null)).toBe(PEER_NETWORK_HEX.version);
  });
});

describe('peerLinkInstrument derive — LINE FACTS rows', () => {
  it('emits the five facts in reveal order', () => {
    const instrument = derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION);
    expect(instrument.facts.map((fact) => fact.facet)).toEqual([...PEER_LINK_FACETS]);
    expect(instrument.facts.map((fact) => fact.label)).toEqual([
      'ADDR', 'DIRECTION', 'VERSION', 'SYNC', 'UPTIME',
    ]);
  });

  it('decodes a fully populated peer', () => {
    const p = peer({ best_known: TIP - 7 });
    expect(factValue(p, 'addr')).toBe('10.0.0.1:8115');
    expect(factValue(p, 'direction')).toBe('OUTBOUND');
    expect(factValue(p, 'version')).toBe(LOCAL_VERSION);
    expect(factValue(p, 'sync')).toBe('7 BEHIND');
    expect(factValue(p, 'uptime')).toBe('1H 02M');
  });

  it('prints an em dash for every value the node did not report', () => {
    const blank = peer({
      addr: '',
      version: '',
      latency_ms: null,
      best_known: null,
      connected_ms: 0,
    });
    expect(factValue(blank, 'addr')).toBe('—');
    expect(factValue(blank, 'version')).toBe('—');
    expect(factValue(blank, 'sync')).toBe('UNCHARTED');
    // Direction and uptime are always reported by the RPC.
    expect(factValue(blank, 'direction')).toBe('OUTBOUND');
    expect(factValue(blank, 'uptime')).toBe('0S');
  });

  it('colors the rows that carry their own semantics', () => {
    const rows = derivePeerLinkInstrument(
      peer({ direction: 'inbound', version: '0.114.0', best_known: TIP + 3 }),
      TIP,
      LOCAL_VERSION,
    ).facts;
    const by = (facet: PeerLinkFacet) => rows.find((row) => row.facet === facet);
    expect(by('direction')?.color).toBe(PEER_NETWORK_HEX.inbound);
    expect(by('version')?.color).toBe(PEER_NETWORK_HEX.version);
    expect(by('sync')?.color).toBe(HUD_COLORS.danger);
    expect(by('addr')?.color).toBeUndefined();
    expect(by('uptime')?.color).toBeUndefined();
  });

  it('shortens the peer id to the header form and keeps the badge', () => {
    const instrument = derivePeerLinkInstrument(
      peer({ node_id: 'QmABCDEFGHIJKLMNOP', direction: 'inbound' }),
      TIP,
      LOCAL_VERSION,
    );
    // D-13: the head starts after the constant `Qm` every peer id opens with.
    expect(instrument.id8).toBe('ABCDEFGH');
    expect(instrument.directionBadge).toBe('IN');
    expect(derivePeerLinkInstrument(peer(), TIP, LOCAL_VERSION).directionBadge).toBe('OUT');
  });
});

describe('formatLinkUptime', () => {
  it('steps s → m → h without inventing precision', () => {
    expect(formatLinkUptime(0)).toBe('0S');
    expect(formatLinkUptime(9_400)).toBe('9S');
    expect(formatLinkUptime(59_999)).toBe('59S');
    expect(formatLinkUptime(60_000)).toBe('1M');
    expect(formatLinkUptime(3_599_000)).toBe('59M');
    expect(formatLinkUptime(3_600_000)).toBe('1H 00M');
    expect(formatLinkUptime(3_725_000)).toBe('1H 02M');
    expect(formatLinkUptime(11_520_000)).toBe('3H 12M');
  });

  // D-11, U-20: one clock, one spelling — the second unit padded as
  // `formatAge` pads it; a lone unit and the leading unit never.
  it('pads the second unit the way a clock reads, and never the first', () => {
    expect(formatLinkUptime(9 * 60_000)).toBe('9M');
    expect(formatLinkUptime(3_600_000 + 9 * 60_000)).toBe('1H 09M');
    expect(formatLinkUptime(3_600_000 + 10 * 60_000)).toBe('1H 10M');
    expect(formatLinkUptime(10 * 3_600_000 + 5 * 60_000)).toBe('10H 05M');
    // Inside the hours tier the line never changes length as the minutes wrap.
    const lengths = new Set<number>();
    for (let minute = 60; minute < 600; minute += 1) lengths.add(formatLinkUptime(minute * 60_000).length);
    expect([...lengths]).toEqual(['1H 00M'.length]);
  });

  it('never prints a negative or non-finite age', () => {
    expect(formatLinkUptime(-1)).toBe('0S');
    expect(formatLinkUptime(Number.NaN)).toBe('0S');
  });
});
