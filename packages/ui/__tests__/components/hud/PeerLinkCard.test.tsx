import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Peer, PeerSightingRecord } from '@cknerv/types';
import PeerLinkCard from '../../../src/components/hud/PeerLinkCard';
import { NODE_SELF_ACCENT } from '../../../src/components/hud/NodeSelfCard';
import type { PeerSightingState } from '../../../src/components/hud/PeerSightingPlate';
import type { PeerMiningCandidacy } from '../../../src/derives/blockProducers.derive';
import { PEER_LATENCY_CAP_MS } from '../../../src/derives/peers.derive';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';
import { PEER_NETWORK_HEX } from '../../../src/visualPalette';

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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderCard(props: Partial<Parameters<typeof PeerLinkCard>[0]> = {}) {
  return render(
    <PeerLinkCard
      peer={peer()}
      tip={TIP}
      localVersion={LOCAL_VERSION}
      layoutSide="left"
      onClose={() => {}}
      {...props}
    />,
  );
}

describe('PeerLinkCard header', () => {
  it('identifies hosted telemetry as measured by the service node', () => {
    const { container } = renderCard({ hostedNodeLabel: 'Little Otter', sighting: sighting() });
    const ladder = container.querySelector('[data-peer-probe-module="sync"]');
    expect(ladder?.textContent).toContain('NODE');
    expect(ladder?.textContent).not.toContain('LOCAL');
    expect(ladder?.querySelector('[title="Little Otter"]')).not.toBeNull();
    expect(container.querySelector('[data-peer-probe-sync-local]')?.textContent)
      .toBe(`#${TIP.toLocaleString('en-US')}`);
    expect(container.textContent).toContain('NODE PING 84 MS');
    expect(container.textContent).not.toContain('OUR PING');
  });

  it('names the peer by its first eight id characters and states its evidence', () => {
    const { container } = renderCard();
    const text = container.textContent ?? '';
    expect(text).toContain('PEER // PeerAlph');
    expect(text).toContain('对端');
    // The masthead chip is the EVIDENCE CLASS on all four network dialects
    // (C-5), not this card's own question: we hold a link to this node.
    expect(container.querySelector('[data-peer-probe-evidence="linked"]')?.textContent)
      .toBe('LINKED');
    expect(text).toContain('LINKED · 1H 02M');
  });

  it('leaves the direction to the arrow and the fact row', () => {
    const { container } = renderCard({ peer: peer({ direction: 'inbound' }) });
    // Nowhere in the masthead: the chip says what evidence this card stands
    // on, and the direction is drawn by the compass and printed in full one
    // plate down.
    expect(container.querySelector('[data-peer-probe-direction]')).toBeNull();
    expect(container.querySelector('[data-peer-probe-compass-arrow]')
      ?.getAttribute('data-peer-probe-compass-arrow')).toBe('inbound');
    expect(container.querySelector('[data-peer-probe-fact-value="direction"]')?.textContent)
      .toBe('INBOUND');
  });

  it('advances the linked age on its own 1 Hz tick', () => {
    vi.useFakeTimers();
    const { container } = renderCard();
    expect(container.querySelector('[data-peer-probe-uptime]')?.textContent)
      .toContain('1H 02M');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(container.querySelector('[data-peer-probe-uptime]')?.textContent)
      .toContain('1H 03M');
  });
});

describe('PeerLinkCard signal compass', () => {
  it('plots a blip on the peer ring and names the cap rim', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-peer-probe-compass-state="measured"]'))
      .not.toBeNull();
    expect(container.querySelector('[data-peer-probe-blip]')).not.toBeNull();
    expect(container.textContent).toContain(`${PEER_LATENCY_CAP_MS}MS RIM`);
  });

  it('shows the dashed mid ring and UNMEASURED instead of a fabricated blip', () => {
    const { container } = renderCard({ peer: peer({ latency_ms: null }) });
    expect(container.querySelector('[data-peer-probe-compass-state="unmeasured"]'))
      .not.toBeNull();
    expect(container.querySelector('[data-peer-probe-unmeasured-ring]')).not.toBeNull();
    expect(container.querySelector('[data-peer-probe-blip]')).toBeNull();
    expect(container.textContent).toContain('UNMEASURED');
  });

  it('accumulates one ping sample per observed latency change', () => {
    const { container, rerender } = renderCard();
    const strip = () => container.querySelector('[data-peer-probe-ping]');
    expect(strip()?.textContent).toContain('1/24');

    rerender(
      <PeerLinkCard
        peer={peer({ latency_ms: 120 })}
        tip={TIP}
        localVersion={LOCAL_VERSION}
        layoutSide="left"
        onClose={() => {}}
      />,
    );
    expect(strip()?.textContent).toContain('2/24');
    expect(strip()?.textContent).toContain('84–120 MS');
  });

  it('draws the first sample as a tick, not as a strip-wide block', () => {
    // C7: a series of one has no shape and no scale — its value IS the peak,
    // so a bar drawn against it fills the strip in both directions. Every card
    // opened in the first four seconds of a link showed that block.
    const { container } = renderCard();
    const strip = container.querySelector('[data-peer-probe-ping]');
    expect(strip?.getAttribute('data-peer-probe-ping-state')).toBe('single');
    const tick = container.querySelector('[data-peer-probe-ping-tick]');
    expect(tick).not.toBeNull();
    expect(Number(tick?.getAttribute('width'))).toBeLessThan(4);
    expect(Number(tick?.getAttribute('height'))).toBeLessThan(12);
    expect(container.querySelectorAll('[data-peer-probe-ping] rect')).toHaveLength(1);
    // …and the header states the reading once, not as a range with no width.
    expect(strip?.textContent).toContain('84 MS · 1/24');
    expect(strip?.textContent).not.toContain('84–84');
  });

  it('becomes a series at the second sample', () => {
    const { container, rerender } = renderCard();
    rerender(
      <PeerLinkCard
        peer={peer({ latency_ms: 120 })}
        tip={TIP}
        localVersion={LOCAL_VERSION}
        layoutSide="left"
        onClose={() => {}}
      />,
    );
    expect(container.querySelector('[data-peer-probe-ping]')
      ?.getAttribute('data-peer-probe-ping-state')).toBe('live');
    expect(container.querySelector('[data-peer-probe-ping-tick]')).toBeNull();
    expect(container.querySelectorAll('[data-peer-probe-ping] rect')).toHaveLength(2);
  });

  it('starts an empty strip for an unmeasured link', () => {
    const { container } = renderCard({ peer: peer({ latency_ms: null }) });
    expect(container.querySelector('[data-peer-probe-ping-state="empty"]')).not.toBeNull();
    expect(container.textContent).toContain('AWAITING SAMPLES');
  });

  it('draws US in the anchor colour wherever this card draws us', () => {
    // E5: our own node appears twice on this card — the compass centre and the
    // LOCAL rung of the sync ladder — and it is the same entity the NODE card
    // is a whole dossier of. All three used to disagree. One entity, one
    // colour, and it survives whatever the cell/peer cyan question settles on.
    // SVG keeps the hex on an attribute; jsdom rewrites an inline background
    // to `rgb(…)`. Compare on the channels, not the spelling.
    //
    // Read from `stroke` before `fill`, because the compass mark is a HOLE:
    // the anchor colour is its rim and the knockout is its middle. The claim
    // is unchanged — whatever paints the mark is the anchor's own edge — and
    // the test below is what says the mark is a hole in the first place.
    const channels = (paint: string): number[] => {
      const rgb = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(paint);
      if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
      const hex = paint.replace('#', '');
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    };

    const { container } = renderCard();
    const marks = Array.from(container.querySelectorAll('[data-peer-probe-self]'));
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      // Both marks are HOLES now (C-8), so the anchor colour is on the rim of
      // each: an SVG `stroke` on the compass centre, a border on the ladder's
      // diamond. The ladder's used to be a filled bead, which said "us" in a
      // second form on the same card.
      expect(mark.getAttribute('data-peer-probe-self-form')).toBe('hole');
      const painted = mark.getAttribute('stroke')
        ?? ((mark as HTMLElement).style.borderColor || null)
        ?? (mark as HTMLElement).style.background;
      expect(channels(painted)).toEqual(channels(NODE_SELF_ACCENT));
      const body = mark.getAttribute('fill') ?? (mark as HTMLElement).style.background;
      expect(channels(body)).toEqual(channels(HUD_COLORS.ground));
    }
  });

  it('tells the two ends of a link apart while they share one hex', () => {
    // The compass is the one instrument on this card whose entire job is to
    // show two ends of a link, and on any OUTBOUND peer both ends resolve to
    // `#7DF9FF`: `NODE_SELF_ACCENT` is `CHAIN_ANCHOR_HEX.edge` and the blip is
    // `PEER_NETWORK_HEX.outbound`, byte for byte. The self dot was documented
    // as deliberately not a generic instrument cyan precisely so it would be
    // distinguishable, and against this peer it was not.
    //
    // Separating them in the palette is a ruling of its own and is deferred;
    // the cyan/teal corridor has no bright value left that does not read as
    // status green. So they are separated by FORM, the way `crit` escalates
    // when there is no louder red — and the form is the house's own: a hole
    // rather than a bead, which is what the status strip does to a marker that
    // has to be told apart from what it sits among.
    expect(NODE_SELF_ACCENT.toLowerCase())
      .toBe(PEER_NETWORK_HEX.outbound.toLowerCase());

    const { container } = renderCard();
    const self = container.querySelector('[data-peer-probe-self]')!;
    const blip = container.querySelector('[data-peer-probe-blip]')!;

    // A mark is a BEAD when its body is painted and a HOLE when its body is
    // the ground and only its rim is. Stated as the general question — do
    // these two differ in anything a reader can see — so the day the palette
    // ruling lands and the hexes separate, this keeps holding without being
    // rewritten, and the day somebody flattens the form back it goes red.
    const body = (mark: Element): string => mark.getAttribute('fill') ?? '';
    const rim = (mark: Element): string => mark.getAttribute('stroke') ?? '';
    const solid = (mark: Element): boolean => {
      const painted = body(mark);
      return painted !== '' && painted !== 'none'
        && painted.toLowerCase() !== HUD_COLORS.ground.toLowerCase();
    };

    expect(body(self).toLowerCase() === body(blip).toLowerCase()
      && solid(self) === solid(blip))
      .toBe(false);

    // …and what the difference IS today, so a reader of this file can picture
    // the instrument: we are a ring around the ground, they are a filled disc.
    expect(solid(self)).toBe(false);
    expect(solid(blip)).toBe(true);
    expect(body(self).toLowerCase()).toBe(HUD_COLORS.ground.toLowerCase());
    expect(rim(self)).toBe(NODE_SELF_ACCENT);
    expect(body(blip)).toBe(PEER_NETWORK_HEX.outbound);
  });
});

// N-6 (report C, 7): every bar was the strip's width over the COUNT, so each
// sample squeezed and slid every bar; the compass's marks were raw attributes
// that jumped to a new ring. Fixed paper now, and marks that move.
describe('PeerLinkCard ping strip on fixed paper', () => {
  const SEAT = `transform ${HUD_MOTION.seat}ms ${HUD_MOTION.enterEase}`;
  const FLIP = `transform ${HUD_MOTION.flip}ms ${HUD_MOTION.enterEase}`;
  const card = (latency: number) => (
    <PeerLinkCard peer={peer({ latency_ms: latency })} tip={TIP} localVersion={LOCAL_VERSION} layoutSide="left" onClose={() => {}} />
  );
  /** Each bar the strip draws, by its sample: where it stands, how wide, how tall. */
  const bars = (container: HTMLElement) => Object.fromEntries(
    Array.from(container.querySelectorAll<SVGGElement>('[data-peer-probe-ping-bar]')).map((bar) => {
      const rect = bar.querySelector('rect')!;
      return [bar.getAttribute('data-peer-probe-ping-bar'), { at: bar.style.transform, width: rect.getAttribute('width'), scale: rect.style.transform }];
    }),
  );

  it('keeps every bar already drawn where it is, at its width and height, as samples arrive', () => {
    const { container, rerender } = render(card(84));
    rerender(card(120));
    const two = bars(container);
    expect(Object.keys(two)).toEqual(['0', '1']);
    expect([two['0'].at, two['1'].at]).toEqual(['translateX(0px)', 'translateX(5px)']);
    for (const latency of [100, 90, 110]) {
      const before = bars(container);
      rerender(card(latency));
      const after = bars(container);
      // The paper is fixed: what was drawn stays, and one new bar is written
      // into the next slot. No new peak, so no height moved either.
      for (const [sample, bar] of Object.entries(before)) expect(after[sample]).toEqual(bar);
      expect(Object.keys(after)).toHaveLength(Object.keys(before).length + 1);
    }
    expect(bars(container)['4'].at).toBe('translateX(20px)');
  });

  it('rescales the heights on a new peak, on flip, and never a bar\'s place or width', () => {
    const { container, rerender } = render(card(84));
    rerender(card(120));
    const before = bars(container);
    rerender(card(240));
    const after = bars(container);
    for (const sample of ['0', '1']) {
      expect(after[sample].at).toBe(before[sample].at);
      expect(after[sample].width).toBe(before[sample].width);
      expect(after[sample].scale).not.toBe(before[sample].scale);
    }
    const rect = container.querySelector<SVGRectElement>('[data-peer-probe-ping-bar="0"] rect')!;
    expect(rect.style.transition).toBe(FLIP);
    expect(rect.style.transformOrigin).toBe('bottom');
  });

  it('scrolls the paper by one slot once it is full: the same marks move left, on seat', () => {
    const { container, rerender } = render(card(50));
    for (let latency = 51; latency < 50 + 24; latency += 1) rerender(card(latency));
    const full = bars(container);
    expect(Object.keys(full)).toHaveLength(24);
    expect(full['23'].at).toBe('translateX(115px)');
    rerender(card(80));
    const scrolled = bars(container);
    expect(Object.keys(scrolled)).toHaveLength(24);
    // The oldest left the paper; every other bar is the SAME mark, one slot on.
    expect(scrolled['0']).toBeUndefined();
    expect(scrolled['1'].at).toBe('translateX(0px)');
    expect(scrolled['23'].at).toBe('translateX(110px)');
    expect(scrolled['24'].at).toBe('translateX(115px)');
    expect(container.querySelector<SVGGElement>('[data-peer-probe-ping-bar="1"]')!.style.transition).toBe(SEAT);
  });

  it('moves the blip, the arrow and the chord to a new ring by transform, on seat', () => {
    const { container, rerender } = render(card(84));
    const marks = () => ['[data-peer-probe-blip]', '[data-peer-probe-compass-arrow]', '[data-peer-probe-compass-chord]']
      .map((selector) => container.querySelector<SVGElement>(selector)!);
    const before = marks().map((mark) => mark.style.transform);
    for (const mark of marks()) expect(mark.style.transition).toBe(SEAT);
    // The blip is placed by its transform alone, never by its centre.
    expect(marks()[0].getAttribute('cx')).toBe('0');
    rerender(card(260));
    const after = marks().map((mark) => mark.style.transform);
    after.forEach((transform, index) => expect(transform).not.toBe(before[index]));
    expect(marks()[0]).toBe(container.querySelector('[data-peer-probe-blip]'));
  });

  it('steps the paper and lands the marks when motion has been asked to stop', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const { container, rerender } = render(card(84));
      rerender(card(120));
      for (const selector of ['[data-peer-probe-ping-bar]', '[data-peer-probe-ping-bar] rect', '[data-peer-probe-blip]', '[data-peer-probe-compass-arrow]', '[data-peer-probe-compass-chord]']) {
        expect(container.querySelector<SVGElement>(selector)!.style.transition, selector).toBe('none');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('PeerLinkCard sync ladder', () => {
  it('prints both heights grouped and locks at tip', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-peer-probe-sync-local]')?.textContent)
      .toBe('#16,204,887');
    expect(container.querySelector('[data-peer-probe-sync-peer]')?.textContent)
      .toBe('#16,204,887');
    expect(container.querySelector('[data-peer-probe-sync-state="at-tip"]')?.textContent)
      .toBe('AT TIP');
  });

  it('reports a lagging peer as BEHIND', () => {
    const { container } = renderCard({ peer: peer({ best_known: TIP - 7 }) });
    expect(container.querySelector('[data-peer-probe-sync-state="behind"]')?.textContent)
      .toBe('7 BEHIND');
  });

  it('reports a leading peer as AHEAD rather than at tip', () => {
    const { container } = renderCard({ peer: peer({ best_known: TIP + 4 }) });
    expect(container.querySelector('[data-peer-probe-sync-state="ahead"]')?.textContent)
      .toBe('4 AHEAD');
    expect(container.querySelector('[data-peer-probe-sync-state="at-tip"]')).toBeNull();
  });

  it('reports an unknown height as UNCHARTED', () => {
    const { container } = renderCard({ peer: peer({ best_known: null }) });
    expect(container.querySelector('[data-peer-probe-sync-state="unknown"]')?.textContent)
      .toBe('UNCHARTED');
    expect(container.querySelector('[data-peer-probe-sync-peer]')?.textContent).toBe('—');
  });
});

describe('PeerLinkCard line facts', () => {
  it('renders the five facts, and PING is not one of them', () => {
    const { container } = renderCard();
    for (const facet of ['addr', 'direction', 'version', 'sync', 'uptime']) {
      expect(container.querySelector(`[data-peer-probe-fact="${facet}"]`)).not.toBeNull();
    }
    const text = container.textContent ?? '';
    for (const label of ['ADDR', 'DIRECTION', 'VERSION', 'SYNC', 'UPTIME']) {
      expect(text).toContain(label);
    }
    expect(text).toContain('10.0.0.1:8115');
    // The register does not print the latency (C-6): the compass draws it, the
    // strip's header brackets it, and the dossier compares it with the
    // crawler's. A fact row is for a reading with nowhere else to be said.
    expect(container.querySelector('[data-peer-probe-fact="ping"]')).toBeNull();
  });

  it('reports the selected facet and toggles it back off', () => {
    const onFacetChange = vi.fn();
    const { container } = renderCard({ onFacetChange });
    expect(onFacetChange).toHaveBeenLastCalledWith(null);

    fireEvent.click(container.querySelector('[data-peer-probe-fact="sync"]')!);
    expect(onFacetChange).toHaveBeenLastCalledWith('sync');
    expect(container.querySelector('[data-peer-probe-fact="sync"]')
      ?.getAttribute('data-peer-probe-fact-state')).toBe('focused');

    fireEvent.click(container.querySelector('[data-peer-probe-fact="uptime"]')!);
    expect(onFacetChange).toHaveBeenLastCalledWith('uptime');

    fireEvent.click(container.querySelector('[data-peer-probe-fact="uptime"]')!);
    expect(onFacetChange).toHaveBeenLastCalledWith(null);
  });

  it('resolves and arms every fact on the first frame, with no clock to wait on', () => {
    const onFacetChange = vi.fn();
    const { container } = renderCard({ onFacetChange });
    const facts = Array.from(container.querySelectorAll('[data-peer-probe-fact]'));
    expect(facts).toHaveLength(5);
    for (const fact of facts) {
      const facet = fact.getAttribute('data-peer-probe-fact') ?? '';
      expect(fact.getAttribute('data-peer-probe-fact-state'), facet).toBe('resolved');
      expect(fact.hasAttribute('disabled'), facet).toBe(false);
      // Still a control, and still one the house row grammar draws (C-7): a
      // button with a rail, a label left and its value pushed right.
      expect(fact.tagName, facet).toBe('BUTTON');
      // No title that repeats the value it stands on (U-38, D-9): a value
      // printed whole is named only when the measure clips it, on the
      // pointer's arrival — never by a walk, since there is none here.
      const value = fact.querySelector(`[data-peer-probe-fact-value="${facet}"]`) as HTMLElement;
      expect(value.getAttribute('title'), facet).toBeNull();
      expect(value.textContent, facet).not.toBe('');
    }
    // No timer advanced: the poll that opened the card already held these.
    fireEvent.click(container.querySelector('[data-peer-probe-fact="addr"]')!);
    expect(onFacetChange).toHaveBeenLastCalledWith('addr');
  });

  it('claims no scan state and counts no progress in the plate header', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-peer-probe-scan-state]')).toBeNull();
    expect(container.querySelector('[data-peer-probe-scan-progress]')).toBeNull();
    expect(container.querySelector('[data-peer-probe-fact-state="scanning"]')).toBeNull();
    const text = container.textContent ?? '';
    expect(text).not.toContain('SCANNING');
    expect(text).toContain('LINK·04');
  });
});

describe('PeerLinkCard link loss', () => {
  it('banners the loss, flatlines the strip and keeps the facts readable', () => {
    const { container } = renderCard({ linkLost: true, peer: peer({ best_known: TIP - 2 }) });
    expect(container.querySelector('[data-peer-probe-card]')
      ?.getAttribute('data-peer-probe-link')).toBe('lost');
    expect(container.querySelector('[data-peer-probe-banner="link-lost"]')?.textContent)
      .toBe('LINK LOST');
    expect(container.querySelector('[data-peer-probe-ping-state="flatlined"]')).not.toBeNull();
    expect(container.querySelector('[data-peer-probe-ping-flatline]')).not.toBeNull();
    // The retained snapshot stays legible — only the tint says it is history.
    expect(container.textContent).toContain('10.0.0.1:8115');
    expect(container.querySelector('[data-peer-probe-sync-state="behind"]')?.textContent)
      .toBe('2 BEHIND');
  });

  it('carries no banner while the link is live', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-peer-probe-banner="link-lost"]')).toBeNull();
    expect(container.querySelector('[data-peer-probe-card]')
      ?.getAttribute('data-peer-probe-link')).toBe('live');
  });
});

describe('PeerLinkCard identity', () => {
  it('speaks the peer dialect only — never a Cell data attribute', () => {
    const { container } = renderCard({ linkLost: true });
    expect(container.innerHTML).not.toContain('data-cell-');
    expect(container.querySelector('[data-peer-probe-card]')).not.toBeNull();
    for (const module of ['header', 'signal', 'sync', 'facts']) {
      expect(container.querySelector(`[data-peer-probe-module="${module}"]`)).not.toBeNull();
    }
  });

  it('exposes the card as a labelled region and closes on demand', () => {
    const onClose = vi.fn();
    const { container, getByRole } = renderCard({ onClose });
    // The plates are named regions too; the card is the one that names the peer.
    expect(getByRole('region', { name: 'Peer PeerAlph link probe' }))
      .toBe(container.querySelector('[data-peer-probe-card]'));
    getByRole('button', { name: 'close' }).click();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-peer-probe-layout="left"]')).not.toBeNull();
  });

  it('wears the scene violet when the peer disagrees on version', () => {
    const { container } = renderCard({ peer: peer({ version: '0.114.0' }) });
    const blip = container.querySelector('[data-peer-probe-blip]');
    expect(blip?.getAttribute('fill')).toBe(PEER_NETWORK_HEX.version);
  });
});

/** The crawler's account of the same node, as the App hands it down. */
function sighting(overrides: Partial<PeerSightingRecord> = {}): PeerSightingState {
  return {
    phase: 'ready',
    record: {
      source: 'ckbadger',
      as_of: { block: TIP, hash: '0xanchor' },
      updated_at_ms: Date.now(),
      node_id: 'QmPeerAlpha0123456789',
      country: 'DE',
      asn: 'AS24940 Hetzner Online GmbH',
      client_version: LOCAL_VERSION,
      protocols: ['/ckb/syn'],
      first_seen_ms: Date.now() - 400 * 86_400_000,
      last_seen_ms: Date.now() - 60_000,
      last_reachable_at_ms: Date.now() - 60_000,
      reachable: true,
      rtt_ms: 41,
      advertiser_peer_count: 45,
      advertised_address_count: 5_727,
      ...overrides,
    },
  };
}

// ——— The card says the round trip once ————————————————————————————————————
//
// C2's oracle, in the peer dialect and driven by the RECORD rather than by a
// regex over the rendering: the latency this fixture states is counted in the
// card's own text, and the count is the finding. It stood at four surfaces of
// one 340px column — the compass, the strip's header, the PING fact row and
// the dossier's cross-source caption — and two of those DRAW the reading as
// well as name it (report C, C-6).
describe('PeerLinkCard says the round trip once', () => {
  /** Every occurrence of a number as a whole figure, the way a reader would
   *  count it: `84` inside `1,084` is not this fact. */
  const times = (text: string, figure: number): number => (
    text.match(new RegExp(`(?<![\\d,.])${figure}(?![\\d,.])`, 'g')) ?? []
  ).length;

  it('prints our own round trip no more than the instruments that draw it', () => {
    const { container } = renderCard({ sighting: sighting() });
    const text = container.textContent ?? '';

    // Two: the strip's header brackets the samples it has, and the dossier
    // sets our reading against the crawler's — a comparison, not a repeat.
    // The compass draws the same figure as a radius and prints no number, and
    // the register does not print it at all.
    expect(times(text, 84)).toBeLessThanOrEqual(3);
    expect(container.querySelector('[data-peer-probe-fact="ping"]')).toBeNull();
    expect(text).toContain('OUR PING 84 MS');
  });

  it('counts a second sample without printing a third number', () => {
    // A moving reading is the case the strip exists for: floor and peak differ
    // and the header states the pair, which is one fact about a SERIES rather
    // than two readings of one link. The latest sample is also what the
    // dossier compares against the crawler's dial, so it is the one figure
    // that appears twice — the peak of our own history, and our side of a
    // cross-source line.
    const { container, rerender } = renderCard({ sighting: sighting() });
    rerender(
      <PeerLinkCard
        peer={peer({ latency_ms: 120 })}
        tip={TIP}
        localVersion={LOCAL_VERSION}
        layoutSide="left"
        sighting={sighting()}
        onClose={() => {}}
      />,
    );
    const text = container.textContent ?? '';
    expect(times(text, 120)).toBe(2);
    expect(times(text, 84)).toBe(1);
    expect(text).toContain('84–120 MS · 2/24');
    expect(text).toContain('OUR PING 120 MS');
  });
});

describe('PeerLinkCard dossier', () => {
  it('carries no dossier plate when the source cannot offer one', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-sighting-plate]')).toBeNull();
    expect(container.textContent).not.toContain('DOSSIER');
  });

  it('hangs the dossier below the line facts as the fifth module', () => {
    const { container } = renderCard({ sighting: sighting() });
    const modules = Array.from(container.querySelectorAll('[data-peer-probe-module],[data-sighting-plate]'))
      .map((node) => node.getAttribute('data-peer-probe-module') ?? 'dossier');
    expect(modules).toEqual(['header', 'signal', 'sync', 'facts', 'dossier']);
    expect(container.textContent).toContain('LINK·05');
    // The card's own live readings are the other half of the cross-check.
    expect(container.querySelector('[data-sighting-row="identify"]')?.textContent)
      .toContain('AGREES WITH THE LIVE RPC VERSION');
    expect(container.querySelector('[data-sighting-row="exposure"]')?.textContent)
      .toContain('OUR PING 84 MS');
  });

  it('ages the crawler stamp on the same 1 Hz tick as the link', () => {
    vi.useFakeTimers();
    const { container } = renderCard({ sighting: sighting() });
    const stamp = () => container.querySelector('[data-sighting-stamp]')?.textContent;
    expect(stamp()).toBe('SIGHTED 1M 00S AGO');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(stamp()).toBe('SIGHTED 2M 00S AGO');
  });

  it('keeps the dossier through the link\'s ending', () => {
    // The connection dropped; the node it reached did not stop existing, and
    // neither did the crawler's account of it.
    const { container } = renderCard({ linkLost: true, sighting: sighting() });
    expect(container.querySelector('[data-sighting-plate]')).not.toBeNull();
    expect(container.querySelector('[data-sighting-row="whereabouts"]')?.textContent)
      .toContain('DE');
  });

  it('prints the crawler\'s silence rather than dropping the plate', () => {
    const { container } = renderCard({
      sighting: { phase: 'unsighted', record: null, reason: 'no_crawler' },
    });
    expect(container.textContent).toContain('NO CRAWLER ON SOURCE');
  });
});

/** What a plate's LAYOUT is made of, read off its inline styles: every
 *  element, with each property that sizes or places it. Ink — opacity,
 *  colour, glow, words — is left out, because that is what may change. */
function layoutOf(root: Element): string[] {
  const props = ['display', 'position', 'padding', 'margin', 'marginTop', 'minHeight', 'height', 'lineHeight', 'fontSize', 'flex', 'gap', 'rowGap', 'top', 'right', 'bottom', 'left', 'borderWidth', 'letterSpacing', 'whiteSpace'] as const;
  return [root, ...Array.from(root.querySelectorAll('*'))].map((element) => {
    const style = (element as HTMLElement).style;
    return [element.tagName, ...props.map((prop) => style?.[prop] ?? '')].join('|');
  });
}

// N-5 (report C, 12): LINK LOST grew the masthead 13 px and cut its banner and
// its caution in while the compass faded over a reveal; the mining question's
// line came and went with the producer window. The room for both stands now,
// and a change of state is ink on the reveal the compass uses.
describe('PeerLinkCard masthead holds its place', () => {
  it('keeps LINK LOST\'s room on a live link, so a loss fades in without moving a plate', () => {
    const live = renderCard();
    const liveHeader = live.container.querySelector<HTMLElement>('[data-peer-probe-module="header"]')!;
    const liveLayout = layoutOf(liveHeader);
    const held = liveHeader.querySelector<HTMLElement>('[data-peer-probe-banner]')!;
    expect([held.dataset.peerProbeBanner, held.style.opacity, held.getAttribute('aria-hidden')]).toEqual(['held', '0', 'true']);
    expect(liveHeader.textContent).not.toContain('LINK LOST');
    cleanup();

    const lost = renderCard({ linkLost: true });
    const lostHeader = lost.container.querySelector<HTMLElement>('[data-peer-probe-module="header"]')!;
    expect(layoutOf(lostHeader)).toEqual(liveLayout);
    expect(lostHeader.style.padding).toBe('22px 20px 8px 14px');
    const banner = lostHeader.querySelector<HTMLElement>('[data-peer-probe-banner="link-lost"]')!;
    expect([banner.textContent, banner.style.opacity]).toEqual(['LINK LOST', '1']);
    // The banner and the masthead's caution arrive on the compass's reveal.
    expect(banner.style.transition).toBe('opacity 260ms ease');
    expect(lostHeader.style.transition).toContain('border-color 260ms ease');
    expect(lostHeader.querySelector<HTMLElement>('[title]')!.style.transition).toContain('color 260ms ease');
  });

  it('stands the mining question\'s line whether or not it is asked', () => {
    const none = renderCard();
    const held = none.container.querySelector<HTMLElement>('[data-peer-probe-module="header"] [data-mining-candidacy-room]')!;
    expect([held.dataset.miningCandidacyRoom, held.style.opacity, held.getAttribute('aria-hidden')]).toEqual(['held', '0.18', 'true']);
    expect(none.container.querySelector('[data-mining-candidacy]')).toBeNull();
    const heldRoom = [held.style.minHeight, held.style.lineHeight, held.style.fontSize, held.style.flex];
    cleanup();

    const asked = renderCard({ candidacy: { role: 'candidate', oneOf: 6, version: LOCAL_VERSION, producerKeys: [`0x${'ab'.repeat(32)}`] } });
    const room = asked.container.querySelector<HTMLElement>('[data-peer-probe-module="header"] [data-mining-candidacy-room]')!;
    expect([room.dataset.miningCandidacyRoom, room.style.opacity]).toEqual(['asked', '1']);
    expect([room.style.minHeight, room.style.lineHeight, room.style.fontSize, room.style.flex]).toEqual(heldRoom);
    expect(room.querySelector('[data-mining-candidacy]')?.textContent).toBe('IN A MINING COHORT? · 1 OF 6 ON THIS BUILD');
  });
});

describe('PeerLinkCard mining stamp', () => {
  function candidacy(oneOf: number): PeerMiningCandidacy {
    return {
      role: 'candidate',
      oneOf,
      version: LOCAL_VERSION,
      producerKeys: [`0x${'ab'.repeat(32)}`],
    };
  }

  it('asks whether this peer stands inside a mining cohort, and never answers', () => {
    const { container } = renderCard({ candidacy: candidacy(6) });
    const stamp = container.querySelector('[data-mining-candidacy]');
    // ⭐ §9.2. This card holds a live link to a real, named machine — which is
    // exactly why it is the most dangerous surface in the HUD to let state
    // anything about mining. The join behind the stamp is two self-declared
    // strings meeting; it narrows a set and never names a member.
    expect(stamp?.textContent).toBe('IN A MINING COHORT? · 1 OF 6 ON THIS BUILD');
    // ⭐⭐ `IN`, NEVER `IS`. A cohort is the set of machines one payout identity
    // stands for; this peer is one machine. Asking whether it IS the cohort is
    // a category error on top of a claim the fan could never support.
    expect(stamp?.textContent).not.toContain('MINER');
    expect(stamp?.getAttribute('data-mining-candidacy')).toBe('6');
  });

  it('says nothing at all about mining for a peer in no drawn fan', () => {
    const { container } = renderCard();
    expect(container.querySelector('[data-mining-candidacy]')).toBeNull();
    expect(container.textContent).not.toContain('COHORT');
    expect(container.textContent).not.toContain('MINER');
  });

  it('stands in the masthead rather than among the link readings', () => {
    // The same slot `NodeSelfCard` stamps the role it can actually MEASURE.
    // Not in LINE FACTS: those are readings off this connection, and nothing
    // about a connection says anything about mining — the join that produced
    // this sentence never touched the wire.
    const { container } = renderCard({ candidacy: candidacy(4) });
    expect(container.querySelector('[data-peer-probe-module="header"] [data-mining-candidacy]'))
      .not.toBeNull();
    expect(container.querySelector('[data-peer-probe-module="facts"] [data-mining-candidacy]'))
      .toBeNull();
  });

  it('survives the link\'s ending, because it was never about the link', () => {
    const { container } = renderCard({ linkLost: true, candidacy: candidacy(3) });
    expect(container.querySelector('[data-mining-candidacy]')?.textContent)
      .toBe('IN A MINING COHORT? · 1 OF 3 ON THIS BUILD');
  });
});

// C-4 (T26c): the card says which answer its dossier expects. A link we dialed
// is a node the crawler can dial too (12 of 12 measured, all sighted), so its
// rows stand in ghost ink while the lookup is out; an inbound link may be a
// node nobody can dial, and the plate holds nothing for it.
describe('PeerLinkCard — the dossier it expects', () => {
  it('stands an outbound link\'s sighting rows in ghost ink while the crawler is asked, and nothing for an inbound one', () => {
    const asking: PeerSightingState = { phase: 'loading', record: null };
    const outbound = renderCard({ sighting: asking });
    expect(outbound.container.querySelectorAll('[data-sighting-ghost]')).toHaveLength(6);
    expect(outbound.container.querySelector('[data-sighting-absence]')).toBeNull();
    cleanup();
    const inbound = renderCard({ peer: peer({ direction: 'inbound' }), sighting: asking });
    expect(inbound.container.querySelector('[data-sighting-ghost]')).toBeNull();
    expect(inbound.container.querySelector('[data-sighting-absence]')?.textContent).toContain('ASKING THE CRAWLER');
  });
});

// B-2 (T33): the peer's id is what a reader takes away from this card. The
// masthead prints its head (D-13); a press copies the whole of it.
describe('PeerLinkCard — the id a reader takes away', () => {
  it('copies the whole peer id from the masthead, which says COPIED where the head was', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { container } = renderCard();
    const header = container.querySelector('[data-peer-probe-module="header"]')!;
    const control = header.querySelector<HTMLElement>('[role="button"]')!;
    expect(control.getAttribute('aria-label')).toBe('Copy peer id: QmPeerAlpha0123456789');
    expect(control.tabIndex).toBe(0);
    expect(header.textContent).toContain('PEER // PeerAlph');
    await act(async () => { fireEvent.click(control); });
    expect(writeText).toHaveBeenCalledWith('QmPeerAlpha0123456789');
    expect(control.querySelector('[data-hud-copy-said]')?.textContent).toBe('COPIED');
  });
});
