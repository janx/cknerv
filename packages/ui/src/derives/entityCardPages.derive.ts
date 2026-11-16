// A PHONE'S ENTITY CARDS, AS PAGES (the plan's T15, R5, D-10).
//
// On a desktop the four network dialects — the link probe, the self probe,
// the cohort and the sighted node — are stacks of plates, each with its own
// header, and the same fact is often printed on three of them (uptime in the
// masthead, in LINE FACTS and in the dossier's caption; the ping on the
// compass, the strip and the register). A phone stands the card beside its
// entity at the height the room leaves it, so the card is re-edited, not
// re-seated: a 44 px head (the identity, its evidence chip and the close),
// a row of 44 px tags, and one page at a time under them, every fact printed
// once on the card. The desktop cards are not edited (D-10).
//
// This is the split, as a pure function per card: inputs → pages → facts,
// testable without R3F, in the manner of `cellReadingPages`. A fact that ages
// carries a CLOCK rather than a string, so the derive stays pure and the card
// renders the seconds in a leaf on the shared HUD clock.
//
// Every page is a column of 44 px rows (`ENTITY_CARD_ROW_PX`: a pressable
// fact is a hand's reach tall), two facts to a row or one across it, so a
// page's height is arithmetic, and so is the answer to "does it scroll".

import type {
  ChainEntry,
  ChainNode,
  Peer,
  PeerSightingRecord,
  RosterNode,
} from '@cknerv/types';
import { HUD_COLORS } from '../components/hud/hudTheme';
import { midTruncate } from '../components/hud/cellFormat';
import {
  absenceLine,
  dialedAtCaption,
  probeSentence,
  unresolved,
  type PeerSightingState,
} from '../components/hud/PeerSightingPlate';
import {
  PRODUCER_BUILD_DENOMINATOR_CAPTION,
  PRODUCER_FAN_DRAWN_CAPTION,
  PRODUCER_FAN_WITHHELD_TEXT,
  PRODUCER_NO_VALUE,
  producerBuildShareText,
  producerHarvestCaption,
  producerHarvestText,
  producerHashRateText,
  producerLastPaidText,
  producerShareText,
  producerWeekText,
} from '../components/hud/producerReadout';
import type { MinerNodeSubject } from '../components/hud/MinerNodeCard';
import { fleetConsensus } from './fleetTelemetry';
import { localRoundTrip, PEER_LATENCY_CAP_MS } from './peers.derive';
import type { PeerLinkFacet, PeerLinkInstrument } from './peerLinkInstrument.derive';

/** One row of a page whose facts are pressed (the link probe's LINE FACTS
 *  tint the tether): a hand's reach, the tag row's own height. */
export const ENTITY_CARD_ROW_PX = 44;
/** One row of a page that is only read: the label line, the value line and
 *  5 px of air over and under them (the reading plate's rows are 38–48). */
export const ENTITY_CARD_READING_ROW_PX = 40;
/** The head's first line — the identity, its evidence chip, the close — and
 *  the second line some cards carry under it (a cohort's chip and clock, a
 *  peer's mining question). */
export const ENTITY_CARD_HEAD_PX = 44;
export const ENTITY_CARD_HEAD_LINE_PX = 20;
/** The tag row and the rule under it (`PlatePageTags`). */
export const ENTITY_CARD_TAGS_PX = 45;
/** The card's own top and bottom edges (`spatialPlate`). */
export const ENTITY_CARD_EDGE_PX = 2;
/** The link probe's SIGNAL page, laid out to the pixel: the 128 px compass
 *  with 6 px of air over and under it, its legend and the ping strip in the
 *  column beside it. */
export const ENTITY_CARD_SIGNAL_PX = 6 + 128 + 6;
/** SIGNAL's air over and under what it stands, and its compass's full size. */
export const ENTITY_CARD_SIGNAL_PAD_PX = 6;
export const ENTITY_CARD_SIGNAL_COMPASS_PX = 128;
/** The column beside the compass — its legend, PING STRIP, the strip's head
 *  and the strip — restated from its styles: five `section` lines at line
 *  height 1 (10.5 each), the 26 px strip, five 6 px gaps and the 6 px lift
 *  over PING STRIP: 114.5, as measured live (headless Chromium, 393×659). */
export const ENTITY_CARD_SIGNAL_LEGEND_PX = Math.ceil(5 * 10.5 + 26 + 5 * 6 + 6);
/** The least SIGNAL stands in: the column beside the compass, with its air. */
export const ENTITY_CARD_SIGNAL_MIN_PX = ENTITY_CARD_SIGNAL_LEGEND_PX + 2 * ENTITY_CARD_SIGNAL_PAD_PX;

/**
 * ⭐ A GRAPHIC FITS ITS PAGE (O-28). SIGNAL asks for 140 px — the 128 px
 * compass and its air — but a page that misses its room by less than a row
 * because of a picture does not scroll: the compass takes the page's height,
 * down to the column beside it (it never stands shorter than its own
 * legend). Above 140 it keeps its 128 and the page its 140.
 */
export function entityCardSignalLayout(roomPx: number): { heightPx: number; compassPx: number } {
  const heightPx = Math.max(ENTITY_CARD_SIGNAL_MIN_PX, Math.min(ENTITY_CARD_SIGNAL_PX, Math.floor(roomPx)));
  return { heightPx, compassPx: heightPx - 2 * ENTITY_CARD_SIGNAL_PAD_PX };
}

/** A reading that ages, said by the card's clock leaf. */
export type EntityCardClock =
  /** `3H 12M` since an instant (`formatAge`). */
  | { kind: 'age'; atMs: number }
  /** `20 D` / `1 YR 2 MO` since an instant (`formatNetworkSpan`). */
  | { kind: 'network-span'; sinceMs: number }
  /** A link's age: the last poll's snapshot plus the seconds since it was
   *  taken (`formatLinkUptime`); a lost link (`sinceMs` null) is frozen. */
  | { kind: 'uptime'; baseMs: number; sinceMs: number | null };

export type EntityCardText =
  | string
  | { prefix: string; clock: EntityCardClock; suffix: string };

export interface EntityCardFact {
  /** Stable id within the card. */
  key: string;
  label: string;
  value: EntityCardText;
  valueColor?: string;
  /** The label line's right end, in label type. */
  note?: EntityCardText;
  noteColor?: string;
  /** The rail's colour; the card's accent when absent. */
  accent?: string;
  /** One column, or the whole row. */
  span: 1 | 2;
  /** A LINE FACTS facet: pressing the fact tints the tether, as on desktop. */
  facet?: PeerLinkFacet;
  title?: string;
}

export type EntityCardPageKind = 'facts' | 'signal';

export interface EntityCardPage {
  id: string;
  tag: string;
  /** The page's module code — the desktop plate's own — on the tag row. */
  code: string;
  kind: EntityCardPageKind;
  facts: EntityCardFact[];
  /** What the page asks for, before it is given a room. */
  heightPx: number;
  /** Its rows' height: a hand's reach where a fact is pressed. */
  rowPx: number;
}

/** The most characters a value prints in half a row: a 340 px card's column
 *  holds 21 of 13 px Share Tech Mono (148 px), and a reading is never cut by
 *  an ellipsis to share a row — longer, it takes the whole row (the reading
 *  plate's rule, `CELL_READING_HALF_CHARS`). */
export const ENTITY_CARD_HALF_CHARS = 20;

function printsInHalf(value: EntityCardText): boolean {
  // A clock is an age or a span: `46H 57M`, `1 YR 2 MO AGO` — always short.
  return typeof value !== 'string' || value.length <= ENTITY_CARD_HALF_CHARS;
}

/** Facts into rows. A half-row fact whose value would be cut takes the row;
 *  a half-row fact pairs with the next half-row fact after it (pulled up past
 *  any whole-row fact between, so a long value never costs a row); and one
 *  left without a partner takes the row, so no row is left half empty. */
export function pairFacts(facts: readonly EntityCardFact[]): EntityCardFact[] {
  const queue = facts.map((fact) => (
    fact.span === 1 && !printsInHalf(fact.value) ? { ...fact, span: 2 as const } : fact
  ));
  const out: EntityCardFact[] = [];
  while (queue.length > 0) {
    const fact = queue.shift()!;
    if (fact.span === 2) { out.push(fact); continue; }
    const partner = queue.findIndex((candidate) => candidate.span === 1);
    if (partner >= 0) {
      out.push(fact, queue.splice(partner, 1)[0]);
    } else {
      out.push({ ...fact, span: 2 });
    }
  }
  return out;
}

/** The rows a paired list of facts stands in. */
export function entityCardRows(facts: readonly EntityCardFact[]): number {
  let halves = 0;
  for (const fact of facts) halves += fact.span === 2 ? 2 : 1;
  return Math.ceil(halves / 2);
}

function factsPage(id: string, tag: string, code: string, facts: readonly EntityCardFact[]): EntityCardPage {
  const paired = pairFacts(facts);
  const rowPx = paired.some((fact) => fact.facet !== undefined)
    ? ENTITY_CARD_ROW_PX
    : ENTITY_CARD_READING_ROW_PX;
  return { id, tag, code, kind: 'facts', facts: paired, heightPx: entityCardRows(paired) * rowPx, rowPx };
}

/** The card's chrome: its edges, its head (one line or two) and the tags. */
export function entityCardChromePx(headLines: 1 | 2): number {
  return ENTITY_CARD_EDGE_PX + ENTITY_CARD_HEAD_PX
    + (headLines === 2 ? ENTITY_CARD_HEAD_LINE_PX : 0) + ENTITY_CARD_TAGS_PX;
}

/** The height the card asks for: its chrome and its tallest page, so a page
 *  turn never moves the tags (a card standing over its entity grows UP). */
export function entityCardNaturalHeightPx(pages: readonly EntityCardPage[], headLines: 1 | 2): number {
  let tallest = 0;
  for (const page of pages) tallest = Math.max(tallest, page.heightPx);
  return entityCardChromePx(headLines) + tallest;
}

/** The card's height in its seat: what it asks for, or the room. */
export function entityCardHeightPx(
  pages: readonly EntityCardPage[],
  headLines: 1 | 2,
  maxHeight: number,
): number {
  return Math.min(maxHeight, entityCardNaturalHeightPx(pages, headLines));
}

/** How far a page runs past the room it is given in a card of this height —
 *  zero for a page that fits, which then promises so (`scroll: 'none'`). */
export function entityCardPageOverflowPx(
  page: EntityCardPage,
  cardHeightPx: number,
  headLines: 1 | 2,
): number {
  const room = cardHeightPx - entityCardChromePx(headLines);
  // A picture yields to its page down to the column beside it (O-28).
  if (page.kind === 'signal') return Math.max(0, ENTITY_CARD_SIGNAL_MIN_PX - room);
  return Math.max(0, page.heightPx - room);
}

function count(n: number): string {
  return n.toLocaleString('en-US');
}

// ——— The crawler's dossier, on any of the three cards that hold one ————————

export type EntityDossierVariant = 'peer' | 'self' | 'sighted';

/**
 * The DOSSIER page's facts: how the network last saw the node.
 *
 * The desktop plate's rows, re-edited so nothing on the card is said twice:
 * the plate's own stamp (SIGHTED n AGO) rides WHEREABOUTS; EXPOSURE carries
 * the crawler's dial (not on the sighted card, whose RECORD prints it) and no
 * OUR PING (the LINK page has it); NETWORK AGE drops the link-held caption
 * (the LINK page's UPTIME is that figure) and carries the identify cross-check
 * as a verdict (`IDENTIFY AGREES`), never the version a second time; the two
 * crowd rows keep their warnings as notes. Empty for a source that offers no
 * dossier at all — the page is then not on the card.
 */
export function entityDossierFacts(
  state: PeerSightingState | undefined,
  variant: EntityDossierVariant,
  liveVersion?: string,
): EntityCardFact[] {
  if (!state || state.phase === 'disabled') return [];
  const accent = HUD_COLORS.peerWire;
  const ours = variant === 'self';
  const sighting: PeerSightingRecord | null = state.phase === 'ready' ? state.record ?? null : null;
  const evidence = !sighting && state.reason === 'advertised_unverified' ? state.advertised ?? null : null;
  const facts: EntityCardFact[] = [];

  const advertisers = sighting?.advertiser_peer_count ?? evidence?.advertiser_peer_count;
  const advertisedBy: EntityCardFact | null = advertisers != null ? {
    key: 'advertised-by',
    label: 'ADVERTISED BY',
    value: `${count(advertisers)} ${advertisers === 1 ? 'PEER' : 'PEERS'}`,
    note: 'GOSSIP, NOT LINKS',
    title: 'PEERS THAT NAMED IT TO THE CRAWLER · GOSSIP, NOT LINKS',
    accent,
    span: 2,
  } : null;

  if (!sighting) {
    const absence = absenceLine(state.phase, state.reason, state.message) ?? {
      text: 'CRAWLER SIGHTING UNAVAILABLE', captions: [], tone: HUD_COLORS.dim,
    };
    // The caption under an absence says WHICH absence it is, except where it
    // only restates the headline (a source with no crawler at all).
    const caption = state.reason === 'no_crawler' ? undefined : absence.captions[0];
    facts.push({
      key: 'crawler',
      label: 'CRAWLER',
      value: absence.text,
      valueColor: absence.tone,
      ...(caption ? { note: caption } : {}),
      title: [absence.text, ...absence.captions].join(' · '),
      accent,
      span: 2,
    });
    if (evidence) {
      facts.push({
        key: 'exposure',
        label: 'EXPOSURE',
        value: probeSentence(evidence.furthest_result),
        valueColor: ours ? HUD_COLORS.caution : HUD_COLORS.dim,
        accent,
        span: 2,
      });
      const dialed = dialedAtCaption(evidence);
      if (dialed) {
        const address = evidence.furthest_address;
        facts.push({
          key: 'dialed',
          label: address ? 'DIALED AT' : 'DIALED',
          value: address ? midTruncate(address, 30, 6) : dialed,
          valueColor: ours ? HUD_COLORS.caution : undefined,
          ...(address && evidence.dialed_address_count > 1
            ? { note: `FURTHEST OF ${count(evidence.dialed_address_count)}` }
            : {}),
          title: dialed,
          accent,
          span: 2,
        });
      }
      const named = evidence.last_advertised_at_ms;
      const rounds = evidence.consecutive_exhausted_rounds;
      facts.push({
        key: 'last-named',
        label: named != null ? 'LAST NAMED' : 'LAST OBSERVED',
        value: {
          prefix: '',
          clock: { kind: 'age', atMs: named ?? evidence.latest_positive_observed_ms },
          suffix: ' AGO',
        },
        ...(rounds > 0 ? { note: `${rounds === 1 ? '1 ROUND' : `${count(rounds)} ROUNDS`} EXHAUSTED` } : {}),
        accent,
        span: 2,
      });
      if (advertisedBy) facts.push(advertisedBy);
    }
    return facts;
  }

  const whereabouts: EntityCardFact = {
    key: 'whereabouts',
    label: 'WHEREABOUTS',
    value: `${sighting.country || 'Unknown'} · ${sighting.asn || 'Unknown'}`,
    ...(unresolved(sighting.country) && unresolved(sighting.asn) ? { valueColor: HUD_COLORS.dim } : {}),
    note: { prefix: 'SIGHTED ', clock: { kind: 'age', atMs: sighting.last_seen_ms }, suffix: ' AGO' },
    accent,
    span: 2,
  };

  // The dial the crawler made, and when its last good one was: one note.
  const theirDial = sighting.rtt_ms != null && variant !== 'sighted'
    ? `THEIR DIAL ${count(sighting.rtt_ms)} MS`
    : null;
  let exposureNote: EntityCardText | undefined;
  if (!sighting.reachable) {
    exposureNote = sighting.last_reachable_at_ms != null
      ? {
        prefix: 'LAST DIAL ',
        clock: { kind: 'age', atMs: sighting.last_reachable_at_ms },
        suffix: theirDial ? ` AGO · ${theirDial}` : ' AGO',
      }
      : theirDial ? `NO DIAL ON RECORD · ${theirDial}` : 'NO DIAL ON RECORD';
  } else if (theirDial) {
    exposureNote = theirDial;
  }
  const exposure: EntityCardFact = {
    key: 'exposure',
    label: 'EXPOSURE',
    value: sighting.reachable ? 'PUBLIC · DIALED FROM OUTSIDE' : 'UNREACHABLE FROM OUTSIDE',
    valueColor: ours
      ? (sighting.reachable ? HUD_COLORS.nominal : HUD_COLORS.caution)
      : HUD_COLORS.dim,
    ...(exposureNote !== undefined ? { note: exposureNote } : {}),
    accent,
    span: 2,
  };

  // The identify cross-check, as a verdict: the version itself is printed
  // once, where the card's own RPC reading stands (LINK, SELF, RECORD).
  const crawlerVersion = sighting.client_version.trim();
  const rpcVersion = liveVersion?.trim() ?? '';
  let identify: string | undefined;
  let identifyColor: string | undefined;
  if (variant !== 'sighted' && crawlerVersion) {
    if (!rpcVersion) identify = `IDENTIFY ${crawlerVersion}`;
    else if (rpcVersion === crawlerVersion) identify = 'IDENTIFY AGREES';
    else { identify = `IDENTIFY ${crawlerVersion}`; identifyColor = HUD_COLORS.caution; }
  }
  const networkAge: EntityCardFact = {
    key: 'network-age',
    label: 'NETWORK AGE',
    value: { prefix: 'ON NET ', clock: { kind: 'network-span', sinceMs: sighting.first_seen_ms }, suffix: '' },
    ...(identify ? { note: identify } : {}),
    ...(identifyColor ? { noteColor: identifyColor } : {}),
    ...(identify && identifyColor ? { title: `THE CRAWLER'S IDENTIFY SAYS ${crawlerVersion} · LIVE RPC SAYS ${rpcVersion}` } : {}),
    accent,
    span: 2,
  };

  const addresses = sighting.advertised_address_count;
  const advertises: EntityCardFact | null = addresses != null ? {
    key: 'advertises',
    label: 'ADVERTISES',
    value: `${count(addresses)} ${addresses === 1 ? 'ADDRESS' : 'ADDRESSES'}`,
    note: 'NOT PEERS',
    title: 'ADDRESSES IT NAMED TO THE CRAWLER, NOT PEERS',
    accent,
    span: 2,
  } : null;

  const ordered = ours
    ? [exposure, whereabouts, networkAge, advertisedBy, advertises]
    : [whereabouts, exposure, networkAge, advertisedBy, advertises];
  for (const fact of ordered) if (fact) facts.push(fact);
  return facts;
}

function dossierPage(code: string, facts: EntityCardFact[]): EntityCardPage[] {
  return facts.length > 0 ? [factsPage('dossier', 'DOSSIER', code, facts)] : [];
}

// ——— The link probe ————————————————————————————————————————————————————

/**
 * A peer's version as LINK prints it (O-27): the release number is the value,
 * the build's commit the note. The date the node also reports is not printed
 * on LINK (the whole string stays the fact's title). A version that names no
 * build is all value.
 */
export function linkVersionReading(version: string): { release: string; build: string | null } {
  const named = /^\s*(\S+)\s*\(\s*([0-9a-f]{7,40})(?:\s[^)]*)?\)\s*$/i.exec(version);
  return named ? { release: named[1], build: named[2] } : { release: version.trim(), build: null };
}

/**
 * A peer's address as LINK prints it (O-27): an IPv4-mapped IPv6 address
 * (`::ffff:a.b.c.d`) is the IPv4 address it is, port and all. Any other
 * address prints as the node gave it — a true IPv6 address is then usually
 * too long for half a row and takes the whole one (`pairFacts`).
 */
export function linkAddrReading(addr: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})(:\d+)?$/i.exec(addr.trim());
  return mapped ? `${mapped[1]}${mapped[2] ?? ''}` : addr;
}

/**
 * ADDR's two readings on LINK (O-35): an IPv4 address (an IPv4-mapped one read
 * as its IPv4 first, `linkAddrReading`) prints its host as the value and
 * `:port` as the note, so a host of four three-digit octets on a five-digit
 * port — 21 characters, past `ENTITY_CARD_HALF_CHARS` — still shares its row
 * and every IPv4 peer's LINK is three rows. Any other address is all value, as
 * the node gave it: a true IPv6 host then takes the whole row (`pairFacts`).
 */
export function linkAddrParts(addr: string): { host: string; port: string | null } {
  const reading = linkAddrReading(addr);
  const ipv4 = /^(\d{1,3}(?:\.\d{1,3}){3})(:\d+)?$/.exec(reading.trim());
  return ipv4 ? { host: ipv4[1], port: ipv4[2] ?? null } : { host: reading, port: null };
}

export interface PeerCardPagesInput {
  instrument: PeerLinkInstrument;
  /** The RPC's version string for this peer (the identify cross-check). */
  version: string;
  hostedNodeLabel?: string;
  linkLost: boolean;
  /** The instant the uptime's snapshot was taken, while the link stands. */
  uptimeSinceMs: number | null;
  sighting?: PeerSightingState;
}

/**
 * LINK · SIGNAL · DOSSIER. LINK is the link's register, each reading once, and
 * six facts in three rows of two that do not scroll (O-27): SYNC (the state,
 * the peer's tip its note — our tip is the delta's other end and stands in
 * CKB·01's tab), PING, UPTIME, DIRECTION, VERSION (the release, the build's
 * commit its note), ADDR (the host, `:port` its note; an IPv4-mapped address
 * as its IPv4 — O-35). Only a host too long for half a row — a true IPv6 —
 * takes a row of its own, and
 * only such a peer's LINK scrolls. The five LINE FACTS stay pressable and tint
 * the tether. SIGNAL is the compass and the strip. DOSSIER is the crawler's
 * account. The masthead's uptime and the compass's ping are not printed a
 * second time.
 */
export function peerCardPages(input: PeerCardPagesInput): EntityCardPage[] {
  const { instrument, hostedNodeLabel, linkLost, uptimeSinceMs, sighting } = input;
  const fact = (facet: PeerLinkFacet) => instrument.facts.find((row) => row.facet === facet);
  const wire = HUD_COLORS.peerWire;
  const local = hostedNodeLabel === undefined ? 'LOCAL' : 'NODE';
  const sync = instrument.sync;
  const direction = fact('direction');
  const version = fact('version');
  const addr = fact('addr');
  const versionReading = linkVersionReading(version?.value ?? '—');
  const addrReading = linkAddrReading(addr?.value ?? '—');
  const addrParts = linkAddrParts(addrReading);
  const link: EntityCardFact[] = [
    {
      key: 'sync',
      label: 'SYNC',
      value: sync.label,
      valueColor: sync.color,
      ...(instrument.peerBest == null ? {} : { note: `#${count(instrument.peerBest)}` }),
      title: `PEER ${instrument.peerBest == null ? '—' : `#${count(instrument.peerBest)}`} · ${local} #${count(instrument.localTip)}`,
      accent: sync.color,
      span: 1,
      facet: 'sync',
    },
    {
      key: 'ping',
      label: 'PING',
      value: instrument.latencyMs == null ? 'UNMEASURED' : `${count(instrument.latencyMs)} MS`,
      ...(instrument.latencyMs == null ? { valueColor: HUD_COLORS.dim } : {}),
      title: `RING = PING · ${PEER_LATENCY_CAP_MS} MS RIM`,
      accent: wire,
      span: 1,
    },
    {
      key: 'uptime',
      label: 'UPTIME',
      value: {
        prefix: '',
        clock: { kind: 'uptime', baseMs: instrument.uptimeMs, sinceMs: linkLost ? null : uptimeSinceMs },
        suffix: '',
      },
      ...(linkLost ? { valueColor: HUD_COLORS.caution } : {}),
      accent: wire,
      span: 1,
      facet: 'uptime',
    },
    {
      key: 'direction',
      label: direction?.label ?? 'DIRECTION',
      value: direction?.value ?? instrument.direction.toUpperCase(),
      ...(direction?.color ? { valueColor: direction.color, accent: direction.color } : { accent: wire }),
      span: 1,
      facet: 'direction',
    },
    {
      key: 'version',
      label: version?.label ?? 'VERSION',
      value: versionReading.release,
      ...(versionReading.build === null ? {} : { note: versionReading.build }),
      ...(version?.value ? { title: version.value } : {}),
      ...(version?.color ? { valueColor: version.color, accent: version.color } : { accent: wire }),
      span: 1,
      facet: 'version',
    },
    {
      key: 'addr',
      label: addr?.label ?? 'ADDR',
      value: addrParts.host,
      ...(addrParts.port === null ? {} : { note: addrParts.port }),
      ...(addr?.value && addr.value !== addrReading ? { title: addr.value } : {}),
      accent: wire,
      span: 1,
      facet: 'addr',
    },
  ];
  return [
    factsPage('link', 'LINK', 'LINK·01', link),
    {
      id: 'signal', tag: 'SIGNAL', code: 'LINK·02', kind: 'signal', facts: [],
      heightPx: ENTITY_CARD_SIGNAL_PX, rowPx: ENTITY_CARD_SIGNAL_PX,
    },
    ...dossierPage('LINK·05', entityDossierFacts(sighting, 'peer', input.version)),
  ];
}

// ——— The self probe ————————————————————————————————————————————————————

export interface NodeCardPagesInput {
  node: ChainNode;
  chain: ChainEntry;
  peers: Peer[];
  hostedNodeLabel?: string;
  sighting?: PeerSightingState;
}

/**
 * SELF · DOSSIER. SELF is what only the node can say about itself — the
 * version every peer mismatch is judged against, its round trips, and how
 * much of the colony stands at its head (the lag, loud, when anybody is past
 * it); the chain it stands on and its role stay in the masthead, as on the
 * desktop. DOSSIER is how the network sees it, EXPOSURE first.
 */
export function nodeCardPages(input: NodeCardPagesInput): EntityCardPage[] {
  const { node, chain, peers, hostedNodeLabel, sighting } = input;
  const consensus = fleetConsensus(peers, chain.tip);
  const roundTrip = localRoundTrip(peers);
  const delta: string[] = [];
  if (consensus.behind > 0) {
    delta.push(`${hostedNodeLabel === undefined ? 'BEHIND US' : 'BEHIND NODE'} ${count(consensus.behind)}`);
  }
  if (consensus.unknown > 0) delta.push(`${count(consensus.unknown)} UNSAID`);
  const self: EntityCardFact[] = [
    {
      key: 'version',
      label: 'VERSION',
      value: node.version || '—',
      note: 'THE REFERENCE',
      title: 'THE REFERENCE — PEER MISMATCHES ARE JUDGED AGAINST IT',
      span: 2,
    },
    {
      key: 'roundtrip',
      label: 'ROUND TRIP',
      value: roundTrip.bestMs === null || roundTrip.worstMs === null
        ? '—'
        : `${count(roundTrip.bestMs)}–${count(roundTrip.worstMs)} MS`,
      valueColor: HUD_COLORS.peerWire,
      note: roundTrip.measured === 0
        ? `NONE TIMED · ${count(roundTrip.total)} LINKED`
        : `${count(roundTrip.measured)} TIMED · ${count(roundTrip.total)} LINKED`,
      title: roundTrip.measured === 0
        ? `NO PEER TIMED YET · ${count(roundTrip.total)} CONNECTED`
        : `BEST AND WORST OF ${count(roundTrip.measured)} TIMED · ${count(roundTrip.total)} CONNECTED`,
      span: 2,
    },
    {
      key: 'head',
      label: hostedNodeLabel === undefined ? 'AT OUR HEAD' : 'AT NODE HEAD',
      value: `${count(consensus.atTip)} OF ${count(consensus.total)} PEERS`,
      valueColor: HUD_COLORS.peerWire,
      ...(delta.length > 0 ? { note: delta.join(' · ') } : {}),
      accent: HUD_COLORS.peerWire,
      span: 2,
    },
  ];
  if (consensus.ahead > 0) {
    self.push({
      key: 'lag',
      label: 'LAG',
      value: `${count(consensus.ahead)} AHEAD · WE LAG ${count(consensus.maxAhead)} BLOCKS`,
      valueColor: HUD_COLORS.danger,
      accent: HUD_COLORS.danger,
      span: 2,
    });
  }
  return [
    factsPage('self', 'SELF', 'SELF·01', self),
    ...dossierPage('SELF·04', entityDossierFacts(sighting, 'self', node.version)),
  ];
}

// ——— The cohort ————————————————————————————————————————————————————————

/**
 * RECORD · BUILD · WEEK. RECORD is what the chain reports (the share of the
 * window, the payout key) and the one thing the scene cannot say for itself;
 * BUILD is what the cohort says about itself and the join it narrows; WEEK is
 * the indexer's, and stands only where a week reached this view. The last
 * block's clock is the masthead's.
 */
export function cohortCardPages(subject: MinerNodeSubject): EntityCardPage[] {
  const { producer, versionedRosterSize, ledgerWindow, networkHashRateHs } = subject;
  const record: EntityCardFact[] = [
    {
      key: 'blocks',
      label: 'BLOCKS',
      value: producerShareText(producer),
      title: 'OF THE RECENT BLOCKS THAT NAMED WHO THEY PAID',
      span: 2,
    },
    {
      key: 'key',
      label: 'KEY',
      value: midTruncate(producer.key, 22, 18),
      note: 'PAYOUT LOCK',
      title: `${producer.key}\nPAYOUT LOCK HASH · THE ONLY IDENTITY THE CHAIN ATTESTS`,
      span: 2,
    },
    // The desktop's footer, all three clauses of it: where it stands is the
    // renderer's, none of its nodes was observed, and its machines may
    // stand in the colony as peers too.
    {
      key: 'position',
      label: 'POSITION',
      value: 'SCENE PLACEMENT · NONE OBSERVED',
      valueColor: HUD_COLORS.dim,
      note: 'ITS MACHINES MAY BE PEERS',
      title: 'POSITION IS SCENE PLACEMENT · NONE OF ITS NODES OBSERVED · ITS MACHINES MAY ALSO STAND AS PEERS ABOVE',
      span: 2,
    },
  ];
  const declared = producer.message.trim().length > 0;
  const buildShare = producerBuildShareText(producer.fan, versionedRosterSize);
  const narrowingText = producer.fan.drawn
    ? PRODUCER_FAN_DRAWN_CAPTION
    : PRODUCER_FAN_WITHHELD_TEXT[producer.fan.reason];
  const build: EntityCardFact[] = [];
  if (declared) {
    build.push({
      key: 'message',
      label: 'MESSAGE',
      value: producer.message,
      note: 'SELF-DECLARED',
      title: producer.message,
      span: 2,
    });
  }
  build.push({
    key: 'build',
    label: 'ON THIS BUILD',
    value: buildShare ?? PRODUCER_NO_VALUE,
    ...(producer.fan.drawn ? {} : { note: 'NOT NARROWED' }),
    title: buildShare === null ? narrowingText : `${PRODUCER_BUILD_DENOMINATOR_CAPTION}\n${narrowingText}`,
    span: 2,
  });
  const pages = [
    factsPage('record', 'RECORD', 'MINE·02', record),
    factsPage('build', 'BUILD', 'MINE·03', build),
  ];
  if (ledgerWindow !== null) {
    const week = producer.ledger;
    const harvestCaption = producerHarvestCaption(producer);
    const lastPaid = producerLastPaidText(producer);
    const weekFacts: EntityCardFact[] = [
      { key: 'week', label: 'WEEK', value: producerWeekText(producer, ledgerWindow), span: 2 },
      { key: 'hashrate', label: 'HASHRATE', value: producerHashRateText(producer, networkHashRateHs), span: 2 },
      {
        key: 'payout',
        label: 'PAYOUT',
        value: week?.address == null ? PRODUCER_NO_VALUE : midTruncate(week.address, 22, 18),
        ...(week?.address == null ? {} : { title: week.address }),
        span: 2,
      },
      {
        key: 'harvest',
        label: 'HARVEST',
        value: producerHarvestText(producer),
        ...(harvestCaption !== null ? { note: harvestCaption } : {}),
        span: 2,
      },
    ];
    if (lastPaid !== null) weekFacts.push({ key: 'paid', label: 'LAST PAID', value: lastPaid, span: 2 });
    pages.push(factsPage('week', 'WEEK', 'MINE·04', weekFacts));
  }
  return pages;
}

// ——— The sighted node ——————————————————————————————————————————————————

export interface SightedCardPagesInput {
  node: RosterNode;
  sighting?: PeerSightingState;
}

/**
 * RECORD · DOSSIER. RECORD is the crawler's roster row as it came: the
 * address, the version and their dial where it verified the node, when it
 * last tried where it did not, when it was last seen, and that its place in
 * the scene is the renderer's. DOSSIER is the crawler's fuller account.
 */
export function sightedCardPages(input: SightedCardPagesInput): EntityCardPage[] {
  const { node, sighting } = input;
  const verified = node.state !== 'advertised_unverified';
  const record: EntityCardFact[] = [
    { key: 'addr', label: 'ADDR', value: midTruncate(node.addr, 24, 18), title: node.addr, span: 2 },
  ];
  if (verified) {
    record.push({ key: 'version', label: 'VERSION', value: node.version || '—', span: 1 });
    if (node.rtt_ms != null) {
      record.push({
        key: 'dial',
        label: 'THEIR DIAL',
        value: `${count(node.rtt_ms)} MS`,
        title: "THE CRAWLER'S ROUND TRIP FROM ITS OWN VANTAGE",
        span: 1,
      });
    }
  } else if (node.last_observed_ms != null) {
    record.push({
      key: 'tried',
      label: 'LAST TRIED',
      value: { prefix: '', clock: { kind: 'age', atMs: node.last_observed_ms }, suffix: ' AGO' },
      title: 'THE LAST COMPLETED ROUND THAT DIALED IT',
      span: 2,
    });
  }
  if (node.last_reachable_ms != null) {
    record.push({
      key: 'last-seen',
      label: 'LAST SEEN',
      value: { prefix: '', clock: { kind: 'age', atMs: node.last_reachable_ms }, suffix: ' AGO' },
      span: 1,
    });
  }
  record.push({
    key: 'position',
    label: 'POSITION',
    value: 'SCENE PLACEMENT',
    valueColor: HUD_COLORS.dim,
    note: 'NO LIVE LINK',
    span: 2,
  });
  return [
    factsPage('record', 'RECORD', 'SGHT·02', record),
    ...dossierPage('SGHT·03', entityDossierFacts(sighting, 'sighted')),
  ];
}
