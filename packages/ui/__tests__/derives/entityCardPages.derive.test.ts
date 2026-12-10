import { describe, expect, it } from 'vitest';
import { derivePeerLinkInstrument } from '../../src/derives/peerLinkInstrument.derive';
import {
  cohortCardPages,
  ENTITY_CARD_READING_ROW_PX,
  ENTITY_CARD_ROW_PX,
  ENTITY_CARD_SIGNAL_PX,
  entityCardChromePx,
  entityCardHeightPx,
  entityCardNaturalHeightPx,
  entityCardPageOverflowPx,
  entityCardRows,
  entityDossierFacts,
  nodeCardPages,
  pairFacts,
  peerCardPages,
  sightedCardPages,
  type EntityCardFact,
  type EntityCardPage,
} from '../../src/derives/entityCardPages.derive';
import { entityCardTextAt } from '../../src/components/hud/PhoneEntityCard';
import { HUD_COLORS } from '../../src/components/hud/hudTheme';
import { phoneCardSeat, type InspectionStageBox } from '../../src/components/sceneInspection';
import * as F from './entityCardFixtures';

function peerPages(overrides: Parameters<typeof F.peer>[0] = {}, extra: Partial<Parameters<typeof peerCardPages>[0]> = {}) {
  const p = F.peer(overrides);
  return peerCardPages({
    instrument: derivePeerLinkInstrument(p, F.TIP, F.LOCAL_VERSION),
    version: p.version,
    linkLost: false,
    uptimeSinceMs: F.NOW_MS,
    sighting: F.sighting(),
    ...extra,
  });
}

const ids = (pages: readonly EntityCardPage[]) => pages.map((page) => page.id);
const keys = (page: EntityCardPage) => page.facts.map((fact) => fact.key);
const page = (pages: readonly EntityCardPage[], id: string) => pages.find((candidate) => candidate.id === id)!;

/** Everything a card's pages print, at one instant: every label, value and
 *  note, as the card's leaves would render them. */
function printed(pages: readonly EntityCardPage[]) {
  const labels: string[] = [];
  const texts: string[] = [];
  for (const candidate of pages) {
    for (const fact of candidate.facts) {
      labels.push(fact.label);
      texts.push(entityCardTextAt(fact.value, F.NOW_MS));
      if (fact.note !== undefined) texts.push(entityCardTextAt(fact.note, F.NOW_MS));
    }
  }
  return { labels, texts };
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const value of values) {
    if (value === '—') continue;
    if (seen.has(value)) twice.add(value);
    seen.add(value);
  }
  return [...twice];
}

const CARDS: Array<{ name: string; pages: () => EntityCardPage[] }> = [
  { name: 'peer', pages: () => peerPages() },
  { name: 'peer, lost, on an unverified dossier', pages: () => peerPages({}, { linkLost: true, sighting: F.unverified() }) },
  { name: 'local node', pages: () => nodeCardPages({ node: F.node, chain: F.chain, peers: F.PEERS, sighting: F.sighting({ reachable: false, last_reachable_at_ms: F.NOW_MS - 7_200_000 }) }) },
  { name: 'cohort', pages: () => cohortCardPages(F.cohort()) },
  { name: 'sighted', pages: () => sightedCardPages({ node: F.rosterNode(), sighting: F.sighting() }) },
  { name: 'advertised', pages: () => sightedCardPages({ node: F.hearsayNode(), sighting: F.unverified() }) },
];

describe('a phone\'s entity cards are pages (T15)', () => {
  it('pages the link probe LINK · SIGNAL · DOSSIER, each under its desktop plate\'s code', () => {
    const pages = peerPages();
    expect(ids(pages)).toEqual(['link', 'signal', 'dossier']);
    expect(pages.map((candidate) => candidate.tag)).toEqual(['LINK', 'SIGNAL', 'DOSSIER']);
    expect(pages.map((candidate) => candidate.code)).toEqual(['LINK·01', 'LINK·02', 'LINK·05']);
    expect(page(pages, 'signal')).toMatchObject({ kind: 'signal', facts: [], heightPx: ENTITY_CARD_SIGNAL_PX });
  });

  it('prints the link once on LINK: sync with the peer\'s tip, ping, uptime, direction, version, address', () => {
    const link = page(peerPages(), 'link');
    expect(keys(link)).toEqual(['sync', 'ping', 'uptime', 'direction', 'version', 'addr']);
    const text = (key: string) => link.facts.find((fact) => fact.key === key)!;
    // O-27 (T15b): the state is the value, the peer's tip the note; the local
    // tip is not printed again (it is the delta's other end).
    expect(text('sync')).toMatchObject({ value: '1 BEHIND', note: `#${(F.TIP - 1).toLocaleString('en-US')}`, span: 1 });
    expect(text('ping')).toMatchObject({ value: '397 MS', span: 1 });
    expect(entityCardTextAt(text('uptime').value, F.NOW_MS)).toBe('46H 57M');
    expect(text('direction')).toMatchObject({ value: 'OUTBOUND', span: 1 });
    expect(text('version')).toMatchObject({ value: F.LOCAL_VERSION, span: 1 });
    expect(text('addr')).toMatchObject({ value: '20.52.236.172', note: ':54308', span: 1 });
    // The five LINE FACTS stay pressable (they tint the tether); the ping was
    // never a facet and is not one here.
    expect(link.facts.filter((fact) => fact.facet).map((fact) => fact.facet))
      .toEqual(['sync', 'uptime', 'direction', 'version', 'addr']);
    expect(link.rowPx).toBe(ENTITY_CARD_ROW_PX);
    expect(link.heightPx).toBe(3 * ENTITY_CARD_ROW_PX);
  });

  it('names the local tip NODE under a hosted node, and holds the uptime still on a lost link', () => {
    const hosted = page(peerPages({}, { hostedNodeLabel: 'web5' }), 'link');
    expect(hosted.facts[0].title).toContain(' · NODE #');
    const lost = page(peerPages({}, { linkLost: true }), 'link');
    const uptime = lost.facts.find((fact) => fact.key === 'uptime')!;
    expect(entityCardTextAt(uptime.value, F.NOW_MS)).toBe(entityCardTextAt(uptime.value, F.NOW_MS + 600_000));
    expect(uptime.valueColor).toBe(HUD_COLORS.caution);
  });

  it('leaves DOSSIER off a card whose source offers none', () => {
    expect(ids(peerPages({}, { sighting: undefined }))).toEqual(['link', 'signal']);
    expect(ids(peerPages({}, { sighting: { phase: 'disabled' } }))).toEqual(['link', 'signal']);
    expect(ids(nodeCardPages({ node: F.node, chain: F.chain, peers: F.PEERS }))).toEqual(['self']);
    expect(ids(sightedCardPages({ node: F.rosterNode() }))).toEqual(['record']);
  });

  it('pages the self probe SELF · DOSSIER, the lag loud when anybody is past our head', () => {
    const pages = nodeCardPages({ node: F.node, chain: F.chain, peers: F.PEERS, sighting: F.sighting() });
    expect(ids(pages)).toEqual(['self', 'dossier']);
    expect(pages.map((candidate) => candidate.code)).toEqual(['SELF·01', 'SELF·04']);
    const self = page(pages, 'self');
    expect(keys(self)).toEqual(['version', 'roundtrip', 'head', 'lag']);
    // One block behind is at the head (the census's own tolerance).
    expect(self.facts.find((fact) => fact.key === 'head')).toMatchObject({ value: '2 OF 5 PEERS', note: 'BEHIND US 1 · 1 UNSAID' });
    expect(self.facts.find((fact) => fact.key === 'lag')).toMatchObject({ value: '1 AHEAD · WE LAG 6 BLOCKS', valueColor: HUD_COLORS.danger });
    expect(self.facts.find((fact) => fact.key === 'roundtrip')).toMatchObject({ value: '51–397 MS', note: '4 TIMED · 5 LINKED' });
    const calm = nodeCardPages({ node: F.node, chain: F.chain, peers: F.PEERS.slice(0, 3) });
    expect(keys(page(calm, 'self'))).toEqual(['version', 'roundtrip', 'head']);
    expect(self.rowPx).toBe(ENTITY_CARD_READING_ROW_PX);
  });

  it('pages the cohort RECORD · BUILD · WEEK, and WEEK only where a week reached the view', () => {
    const pages = cohortCardPages(F.cohort());
    expect(ids(pages)).toEqual(['record', 'build', 'week']);
    expect(pages.map((candidate) => candidate.code)).toEqual(['MINE·02', 'MINE·03', 'MINE·04']);
    expect(keys(page(pages, 'record'))).toEqual(['blocks', 'key', 'position']);
    expect(keys(page(pages, 'build'))).toEqual(['message', 'build']);
    expect(page(pages, 'build').facts[0]).toMatchObject({ note: 'SELF-DECLARED', value: '0.209.0 (d166e28 2026-07-29)  bpool' });
    expect(page(pages, 'build').facts[1]).toMatchObject({ note: 'NOT NARROWED' });
    expect(keys(page(pages, 'week'))).toEqual(['week', 'hashrate', 'payout', 'harvest']);
    expect(ids(cohortCardPages(F.cohort({ ledgerWindow: null })))).toEqual(['record', 'build']);
    const silent = cohortCardPages(F.cohort({ producer: F.standing({ message: '   ' }) }));
    expect(keys(page(silent, 'build'))).toEqual(['build']);
  });

  it('pages the sighted node RECORD · DOSSIER in the dialect its evidence earns', () => {
    const verified = sightedCardPages({ node: F.rosterNode(), sighting: F.sighting() });
    expect(ids(verified)).toEqual(['record', 'dossier']);
    expect(verified.map((candidate) => candidate.code)).toEqual(['SGHT·02', 'SGHT·03']);
    expect(keys(page(verified, 'record'))).toEqual(['addr', 'version', 'dial', 'last-seen', 'position']);
    expect(page(verified, 'record').heightPx).toBe(4 * ENTITY_CARD_READING_ROW_PX);
    const hearsay = sightedCardPages({ node: F.hearsayNode(), sighting: F.unverified() });
    expect(keys(page(hearsay, 'record'))).toEqual(['addr', 'tried', 'position']);
  });
});

describe('every fact on a phone\'s card is printed once (T15)', () => {
  it.each(CARDS)('no label and no reading twice — $name', ({ pages }) => {
    const { labels, texts } = printed(pages());
    expect(duplicates(labels)).toEqual([]);
    expect(duplicates(texts)).toEqual([]);
  });

  it('prints the link\'s uptime, ping, sync, version and LINKED once each, where the desktop printed them up to three times', () => {
    const { texts } = printed(peerPages());
    const all = texts.join('\n');
    const count = (needle: string) => all.split(needle).length - 1;
    expect(count('46H 57M')).toBe(1);
    expect(count('397 MS')).toBe(1);
    expect(count('1 BEHIND')).toBe(1);
    expect(count(F.LOCAL_VERSION)).toBe(1);
    // The evidence word is the head's chip and nothing on a page.
    expect(count('LINKED')).toBe(0);
    // The dossier's link-held caption and OUR PING were the link's own
    // figures a second time.
    expect(all).not.toContain('HELD THIS LINK');
    expect(all).not.toContain('OUR PING');
  });
});

describe('the dossier, re-edited for a phone (T15)', () => {
  const at = (facts: EntityCardFact[], key: string) => facts.find((fact) => fact.key === key)!;

  it('dates the sighting on WHEREABOUTS and sets the crawler\'s dial on EXPOSURE', () => {
    const facts = entityDossierFacts(F.sighting(), 'peer', F.LOCAL_VERSION);
    expect(facts.map((fact) => fact.key)).toEqual(['whereabouts', 'exposure', 'network-age', 'advertised-by', 'advertises']);
    expect(at(facts, 'whereabouts').value).toBe('DE · AS8075 MICROSOFT CORPORATION');
    expect(entityCardTextAt(at(facts, 'whereabouts').note!, F.NOW_MS)).toBe('SIGHTED 1H 09M AGO');
    expect(at(facts, 'exposure')).toMatchObject({ value: 'PUBLIC · DIALED FROM OUTSIDE', note: 'THEIR DIAL 961 MS', valueColor: HUD_COLORS.dim });
    expect(entityCardTextAt(at(facts, 'network-age').value, F.NOW_MS)).toBe('ON NET 20 D');
    expect(at(facts, 'network-age').note).toBe('IDENTIFY AGREES');
    expect(at(facts, 'advertised-by')).toMatchObject({ value: '78 PEERS', note: 'GOSSIP, NOT LINKS' });
    expect(at(facts, 'advertises')).toMatchObject({ value: '121 ADDRESSES', note: 'NOT PEERS' });
  });

  it('says where the crawler\'s identify disagrees with the live RPC, in caution', () => {
    const facts = entityDossierFacts(F.sighting({ client_version: '0.200.0' }), 'peer', F.LOCAL_VERSION);
    expect(at(facts, 'network-age')).toMatchObject({ note: 'IDENTIFY 0.200.0', noteColor: HUD_COLORS.caution });
  });

  it('leads the mirror with EXPOSURE and gives it the severity only the mirror owns', () => {
    const facts = entityDossierFacts(
      F.sighting({ reachable: false, last_reachable_at_ms: F.NOW_MS - 7_200_000 }),
      'self',
      F.LOCAL_VERSION,
    );
    expect(facts[0].key).toBe('exposure');
    expect(facts[0]).toMatchObject({ value: 'UNREACHABLE FROM OUTSIDE', valueColor: HUD_COLORS.caution });
    expect(entityCardTextAt(facts[0].note!, F.NOW_MS)).toBe('LAST DIAL 2H 00M AGO · THEIR DIAL 961 MS');
  });

  it('leaves the crawler-only dialect without the dial its RECORD prints, and without a one-party identify', () => {
    const facts = entityDossierFacts(F.sighting(), 'sighted');
    expect(at(facts, 'exposure').note).toBeUndefined();
    expect(at(facts, 'network-age').note).toBeUndefined();
  });

  it('gives a peer nobody verified the rows its evidence fills', () => {
    const facts = entityDossierFacts(F.unverified(), 'peer');
    expect(facts.map((fact) => fact.key)).toEqual(['crawler', 'exposure', 'dialed', 'last-named', 'advertised-by']);
    expect(at(facts, 'crawler').value).toBe('NAMED BY THE NETWORK, NEVER VERIFIED');
    expect(at(facts, 'exposure').value).toBe('NO HANDSHAKE BEFORE THE DEADLINE');
    expect(at(facts, 'dialed')).toMatchObject({ label: 'DIALED AT', note: 'FURTHEST OF 3' });
    expect(entityCardTextAt(at(facts, 'last-named').value, F.NOW_MS)).toBe('3H 00M AGO');
    expect(at(facts, 'last-named').note).toBe('2 ROUNDS EXHAUSTED');
  });

  it('states every other absence in one line, with the word that says which', () => {
    expect(entityDossierFacts({ phase: 'loading' }, 'peer')).toEqual([
      expect.objectContaining({ key: 'crawler', value: 'ASKING THE CRAWLER…' }),
    ]);
    expect(entityDossierFacts({ phase: 'unsighted', reason: 'never_sighted' }, 'peer')[0])
      .toMatchObject({ value: 'NO CRAWLER SIGHTING', note: 'NEVER SEEN FROM OUTSIDE' });
    expect(entityDossierFacts({ phase: 'unsighted', reason: 'no_crawler' }, 'peer')[0].note).toBeUndefined();
  });
});

describe('a phone\'s card is as tall as its tallest page, or its seat (T15)', () => {
  it('stands a lone half-row fact across the row, so no row is left half empty', () => {
    const a = { key: 'a', label: 'A', value: 'a', span: 1 as const };
    const b = { key: 'b', label: 'B', value: 'b', span: 2 as const };
    expect(pairFacts([a, b]).map((fact) => fact.span)).toEqual([2, 2]);
    expect(pairFacts([a, { ...a, key: 'c' }, b]).map((fact) => fact.span)).toEqual([1, 1, 2]);
    expect(entityCardRows(pairFacts([a, { ...a, key: 'c' }, b]))).toBe(2);
  });

  it('gives a value too long for half a row the whole row, and pulls the next half up beside its partner', () => {
    const long = '0.210.0 (860c9bb 2026-09-17)';
    // On LINK the long reading is a true IPv6 address now (O-27 prints the
    // version as its release, the build as its note).
    const link = page(peerPages({ addr: '2a01:4f8:c17:2b4d::1:8115' }), 'link');
    expect(link.facts.map((fact) => `${fact.key}:${fact.span}`))
      .toEqual(['sync:1', 'ping:1', 'uptime:1', 'direction:1', 'version:2', 'addr:2']);
    expect(link.heightPx).toBe(4 * ENTITY_CARD_ROW_PX);
    const record = page(sightedCardPages({ node: F.rosterNode({ version: long }) }), 'record');
    expect(record.facts.map((fact) => `${fact.key}:${fact.span}`))
      .toEqual(['addr:2', 'version:2', 'dial:1', 'last-seen:1', 'position:2']);
    for (const fact of [...link.facts, ...record.facts]) {
      if (fact.span === 1 && typeof fact.value === 'string') expect(fact.value.length).toBeLessThanOrEqual(20);
    }
  });

  it('keeps its height across page turns: chrome and the tallest page, capped by the seat', () => {
    const pages = peerPages();
    expect(entityCardChromePx(1)).toBe(2 + 44 + 45);
    expect(entityCardChromePx(2)).toBe(2 + 44 + 20 + 45);
    expect(entityCardNaturalHeightPx(pages, 1)).toBe(91 + 5 * ENTITY_CARD_READING_ROW_PX);
    expect(entityCardHeightPx(pages, 1, 250)).toBe(250);
    expect(entityCardPageOverflowPx(page(pages, 'dossier'), 250, 1)).toBe(200 - (250 - 91));
    expect(entityCardPageOverflowPx(page(pages, 'link'), 250, 1)).toBe(0);
  });

  /** The four phones' stages (T11), and the seats a card meets there: a peer
   *  low on the stage where the colony stands in portrait, and the mock's
   *  peer on its side; the local node on the orbit target, the screen's
   *  centre. */
  const PHONES: Array<{ name: string; box: InspectionStageBox; centre: { x: number; y: number }; peer: { x: number; y: number } }> = [
    { name: '393×852', box: { left: 8, top: 111, right: 385, bottom: 750 }, centre: { x: 196.5, y: 426 }, peer: { x: 196, y: 560 } },
    { name: '393×659', box: { left: 8, top: 52, right: 385, bottom: 591 }, centre: { x: 196.5, y: 329.5 }, peer: { x: 161, y: 400 } },
    { name: '360×668', box: { left: 8, top: 52, right: 352, bottom: 600 }, centre: { x: 180, y: 334 }, peer: { x: 180, y: 410 } },
    { name: '852×393', box: { left: 67, top: 52, right: 785, bottom: 320 }, centre: { x: 426, y: 196.5 }, peer: { x: 238, y: 219 } },
  ];

  it.each(PHONES)('lets every card\'s first page fit its seat without scrolling — $name', ({ box, centre, peer }) => {
    const seatAt = (anchor: { x: number; y: number }) => phoneCardSeat({
      anchorX: anchor.x, anchorY: anchor.y, naturalWidth: 340, box,
    });
    const fits = (pages: EntityCardPage[], anchor: { x: number; y: number }, headLines: 1 | 2 = 1) => {
      const height = entityCardHeightPx(pages, headLines, seatAt(anchor).maxHeight);
      return entityCardPageOverflowPx(pages[0], height, headLines);
    };
    expect(fits(peerPages(), peer)).toBe(0);
    expect(fits(sightedCardPages({ node: F.rosterNode(), sighting: F.sighting() }), peer)).toBe(0);
    expect(fits(cohortCardPages(F.cohort()), peer, 2)).toBe(0);
    // The local node with a colony that agrees with it: three rows of SELF.
    expect(fits(nodeCardPages({ node: F.node, chain: F.chain, peers: F.PEERS.slice(0, 3), sighting: F.sighting() }), centre)).toBe(0);
  });
});
