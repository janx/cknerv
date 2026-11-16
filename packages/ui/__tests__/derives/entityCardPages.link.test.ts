// T15b (O-27, O-28): a peer's LINK page is six facts in three rows of two and
// does not scroll; only an address too long for half a row — a true IPv6 —
// takes a row of its own, and only such a peer's LINK scrolls. A picture that
// misses its page by less than a row fits the page instead (SIGNAL).
import { describe, expect, it } from 'vitest';
import { derivePeerLinkInstrument } from '../../src/derives/peerLinkInstrument.derive';
import {
  ENTITY_CARD_HALF_CHARS,
  ENTITY_CARD_ROW_PX,
  ENTITY_CARD_SIGNAL_LEGEND_PX,
  ENTITY_CARD_SIGNAL_MIN_PX,
  ENTITY_CARD_SIGNAL_PX,
  entityCardChromePx,
  entityCardPageOverflowPx,
  entityCardRows,
  entityCardSignalLayout,
  linkAddrParts,
  linkAddrReading,
  linkVersionReading,
  peerCardPages,
  type EntityCardPage,
} from '../../src/derives/entityCardPages.derive';
import { entityCardTextAt } from '../../src/components/hud/PhoneEntityCard';
import { HUD_COLORS } from '../../src/components/hud/hudTheme';
import * as F from './entityCardFixtures';

const MAINNET_VERSION = '0.210.0 (2592ddf 2026-09-17)';

function link(overrides: Parameters<typeof F.peer>[0] = {}): EntityCardPage {
  const p = F.peer(overrides);
  return peerCardPages({
    instrument: derivePeerLinkInstrument(p, F.TIP, F.LOCAL_VERSION),
    version: p.version,
    linkLost: false,
    uptimeSinceMs: F.NOW_MS,
    sighting: F.sighting(),
  }).find((page) => page.id === 'link')!;
}
const at = (page: EntityCardPage, key: string) => page.facts.find((fact) => fact.key === key)!;

/** The page rooms F measured live for a stacked or beside card (the card's
 *  height less its one-line chrome), one per review geometry. */
const ROOMS: ReadonlyArray<[string, number]> = [
  ['393×659', 133],
  ['360×668', 143],
  ['852×393', 177],
  ['393×852', 195],
];
/** A card whose page room is `room`, with a one-line head. */
const cardFor = (room: number) => room + entityCardChromePx(1);

describe('SYNC: the state is the value, the peer\'s tip the note (O-27)', () => {
  it.each<[string, number, string, string]>([
    ['at our tip', F.TIP, 'AT TIP', HUD_COLORS.nominal],
    ['behind us', F.TIP - 3, '3 BEHIND', HUD_COLORS.caution],
    ['ahead of us', F.TIP + 2, '2 AHEAD', HUD_COLORS.danger],
  ])('a peer %s', (_where, best, value, color) => {
    const sync = at(link({ best_known: best }), 'sync');
    expect(sync).toMatchObject({ value, valueColor: color, note: `#${best.toLocaleString('en-US')}`, span: 1, facet: 'sync' });
    // Our own tip is the delta's other end: on the fact's title, never printed.
    expect(sync.title).toBe(`PEER #${best.toLocaleString('en-US')} · LOCAL #${F.TIP.toLocaleString('en-US')}`);
    const printed = link({ best_known: best }).facts.flatMap((fact) => [
      entityCardTextAt(fact.value, F.NOW_MS),
      fact.note === undefined ? '' : entityCardTextAt(fact.note, F.NOW_MS),
    ]).join(' ');
    // (At our tip the peer's tip IS ours, printed once, as the note.)
    if (best !== F.TIP) expect(printed).not.toContain(F.TIP.toLocaleString('en-US'));
  });

  it('prints no tip where the peer has not said one', () => {
    const sync = at(link({ best_known: null as unknown as number }), 'sync');
    expect(sync.value).toBe('UNCHARTED');
    expect(sync.note).toBeUndefined();
  });
});

describe('VERSION: the release is the value, the build\'s commit the note (O-27)', () => {
  it('reads a node\'s version string as release and build, and drops the date', () => {
    expect(linkVersionReading(MAINNET_VERSION)).toEqual({ release: '0.210.0', build: '2592ddf' });
    expect(linkVersionReading('0.202.0-rc1 (0123abcd)')).toEqual({ release: '0.202.0-rc1', build: '0123abcd' });
    expect(linkVersionReading('0.210.0')).toEqual({ release: '0.210.0', build: null });
    expect(linkVersionReading('—')).toEqual({ release: '—', build: null });
  });

  it('prints the release and the commit once, and the date nowhere on LINK', () => {
    const page = link({ version: MAINNET_VERSION });
    expect(at(page, 'version')).toMatchObject({ value: '0.210.0', note: '2592ddf', span: 1, title: MAINNET_VERSION });
    const printed = page.facts.flatMap((fact) => [
      entityCardTextAt(fact.value, F.NOW_MS),
      fact.note === undefined ? '' : entityCardTextAt(fact.note, F.NOW_MS),
    ]).join(' ');
    expect(printed).not.toContain('2026-09-17');
  });
});

describe('ADDR: an IPv4-mapped address prints as the IPv4 it is (O-27); the host is the value, the port the note (O-35)', () => {
  // [what, the address as the node gave it, the IPv4 reading, ADDR's value, ADDR's note]
  it.each<[string, string, string, string, string | undefined]>([
    ['an IPv4 address', '20.52.236.172:54308', '20.52.236.172:54308', '20.52.236.172', ':54308'],
    ['an IPv4-mapped address', '::ffff:52.29.8.248:8114', '52.29.8.248:8114', '52.29.8.248', ':8114'],
    ['an IPv4-mapped address with no port', '::FFFF:52.29.8.248', '52.29.8.248', '52.29.8.248', undefined],
    ['a true IPv6 address', '2a01:4f8:c17:2b4d::1:8115', '2a01:4f8:c17:2b4d::1:8115', '2a01:4f8:c17:2b4d::1:8115', undefined],
  ])('%s', (_what, addr, printed, value, note) => {
    expect(linkAddrReading(addr)).toBe(printed);
    expect(at(link({ addr }), 'addr').value).toBe(value);
    expect(at(link({ addr }), 'addr').note).toBe(note);
  });

  it('keeps the address as the node gave it on the fact\'s title when it re-reads it', () => {
    expect(at(link({ addr: '::ffff:52.29.8.248:8114' }), 'addr').title).toBe('::ffff:52.29.8.248:8114');
    expect(at(link(), 'addr').title).toBeUndefined();
  });
});

describe('ADDR: the host is the value and its port the note, so every IPv4 peer shares a row (O-35)', () => {
  it.each<[string, string, string, string | null]>([
    ['the longest IPv4 on a five-digit port (21 characters)', '120.152.236.172:54308', '120.152.236.172', ':54308'],
    ['the same, IPv4-mapped', '::ffff:120.152.236.172:54308', '120.152.236.172', ':54308'],
    ['an IPv4 with no port', '120.152.236.172', '120.152.236.172', null],
    ['a short IPv4', '1.2.3.4:8115', '1.2.3.4', ':8115'],
    ['a true IPv6 host, whole', '2a01:4f8:c17:2b4d::1:8115', '2a01:4f8:c17:2b4d::1:8115', null],
    ['a bracketed IPv6 with a port, whole', '[2a01:4f8::1]:8115', '[2a01:4f8::1]:8115', null],
    ['no address', '—', '—', null],
  ])('%s', (_what, addr, host, port) => {
    expect(linkAddrParts(addr)).toEqual({ host, port });
  });

  it('prints a 21-character IPv4 address as a host of 15 and a note of 6, beside its partner', () => {
    expect('120.152.236.172:54308'.length).toBeGreaterThan(ENTITY_CARD_HALF_CHARS);
    const page = link({ addr: '120.152.236.172:54308', version: MAINNET_VERSION });
    expect(at(page, 'addr')).toMatchObject({ value: '120.152.236.172', note: ':54308', span: 1 });
    expect(at(page, 'addr').title).toBeUndefined();
    expect(page.facts.map((fact) => `${fact.key}:${fact.span}`))
      .toEqual(['sync:1', 'ping:1', 'uptime:1', 'direction:1', 'version:1', 'addr:1']);
    expect(entityCardRows(page.facts)).toBe(3);
  });

  it('gives a true IPv6 host the whole row, its note empty', () => {
    const page = link({ addr: '2a01:4f8:c17:2b4d::1:8115', version: MAINNET_VERSION });
    expect(at(page, 'addr')).toMatchObject({ value: '2a01:4f8:c17:2b4d::1:8115', span: 2 });
    expect(at(page, 'addr').note).toBeUndefined();
  });
});

describe('LINK is three rows of two, and only a true IPv6 peer scrolls (O-27)', () => {
  const PEERS: ReadonlyArray<[string, string, number]> = [
    ['IPv4', '20.52.236.172:54308', 3],
    ['IPv4-mapped', '::ffff:52.29.8.248:8114', 3],
    ['21-character IPv4', '120.152.236.172:54308', 3],
    ['21-character IPv4-mapped', '::ffff:120.152.236.172:54308', 3],
    ['true IPv6', '2a01:4f8:c17:2b4d::1:8115', 4],
  ];

  it.each(PEERS)('stands a %s peer\'s six facts in %i rows of a hand\'s reach', (_what, addr, rows) => {
    const page = link({ addr, version: MAINNET_VERSION, best_known: F.TIP - 1 });
    expect(page.facts.map((fact) => fact.key)).toEqual(['sync', 'ping', 'uptime', 'direction', 'version', 'addr']);
    expect(entityCardRows(page.facts)).toBe(rows);
    expect(page.rowPx).toBe(ENTITY_CARD_ROW_PX);
    expect(page.heightPx).toBe(rows * ENTITY_CARD_ROW_PX);
    // Every half-row reading is printed whole: no ellipsis through a reading.
    for (const fact of page.facts) {
      if (fact.span === 1 && typeof fact.value === 'string') expect(fact.value.length).toBeLessThanOrEqual(20);
    }
  });

  const rows = ROOMS.flatMap(([geometry, room]) => PEERS.map(([what, addr]) => [geometry, room, what, addr] as const));
  it.each(rows)('at %s (a %i px page) a %s peer\'s LINK…', (_geometry, room, what, addr) => {
    const page = link({ addr, version: MAINNET_VERSION, best_known: F.TIP - 1 });
    const overflow = entityCardPageOverflowPx(page, cardFor(room), 1);
    if (what === 'true IPv6') {
      // …scrolls only where its fourth row does not fit: 176 px in 133 or 143.
      expect(overflow).toBe(Math.max(0, 4 * ENTITY_CARD_ROW_PX - room));
    } else {
      expect(overflow).toBe(0);
    }
  });

  it('fits three rows in the smallest room measured live, with a pixel to spare', () => {
    expect(3 * ENTITY_CARD_ROW_PX).toBe(132);
    expect(Math.min(...ROOMS.map(([, room]) => room)) - 3 * ENTITY_CARD_ROW_PX).toBe(1);
  });
});

describe('SIGNAL fits its page instead of scrolling (O-28)', () => {
  it('draws the compass the page\'s height less its air, down to the column beside it', () => {
    expect(ENTITY_CARD_SIGNAL_MIN_PX).toBe(ENTITY_CARD_SIGNAL_LEGEND_PX + 12);
    expect(entityCardSignalLayout(133)).toEqual({ heightPx: 133, compassPx: 121 });
    expect(entityCardSignalLayout(143)).toEqual({ heightPx: ENTITY_CARD_SIGNAL_PX, compassPx: 128 });
    expect(entityCardSignalLayout(400)).toEqual({ heightPx: ENTITY_CARD_SIGNAL_PX, compassPx: 128 });
    expect(entityCardSignalLayout(60)).toEqual({ heightPx: ENTITY_CARD_SIGNAL_MIN_PX, compassPx: ENTITY_CARD_SIGNAL_LEGEND_PX });
    expect(entityCardSignalLayout(133.9).heightPx).toBe(133);
  });

  it.each(ROOMS)('does not scroll at %s (a %i px page)', (_geometry, room) => {
    const signal: EntityCardPage = {
      id: 'signal', tag: 'SIGNAL', code: 'LINK·02', kind: 'signal', facts: [],
      heightPx: ENTITY_CARD_SIGNAL_PX, rowPx: ENTITY_CARD_SIGNAL_PX,
    };
    expect(entityCardPageOverflowPx(signal, cardFor(room), 1)).toBe(0);
  });

  it('scrolls only a room shorter than the column beside the compass, by what it lacks', () => {
    const signal: EntityCardPage = {
      id: 'signal', tag: 'SIGNAL', code: 'LINK·02', kind: 'signal', facts: [],
      heightPx: ENTITY_CARD_SIGNAL_PX, rowPx: ENTITY_CARD_SIGNAL_PX,
    };
    expect(entityCardPageOverflowPx(signal, cardFor(ENTITY_CARD_SIGNAL_MIN_PX - 7), 1)).toBe(7);
  });
});
