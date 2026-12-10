// COHORT — the chain's own dialect of the floating inspection constellation,
// and the shortest of the four.
//
// The link probe reads a connection, the self probe reads our own vitals, the
// sighted probe reads somebody else's crawl. This card's subject is a node
// NOBODY has ever addressed: the chain says an entity made these blocks, and
// that is the entire evidence. So there is no compass (the bearing is a hash),
// no ping strip (we never dialled it), no sync ladder (it never told us a
// height), no uptime (nothing is up), no country, no ASN and no version — not
// as "Unknown", which is a word for a lookup that came back empty, but
// structurally, because `ProducerStanding` has nowhere to put them.
//
// ⭐ AN ADDRESS IS THE ONE THAT CAME BACK, and it came back from somewhere
// else. This card still computes nothing from the key it prints — that would
// be inventing the one thing it exists to refuse to invent — but an INDEXER
// resolved one, counted a week of blocks against it and read what it holds,
// and saying so is a different sentence from minting it. It gets a plate of
// its own for that reason, the only one on the card whose source is not this
// machine.
//
// What is left is the chain's RECORD of the window, what the cohort wrote into
// its own blocks, who else says they run that, the week an indexer counted
// with the harvest at the end of it, and one line saying what the scene is not
// claiming. Nothing here is a reading off a machine, which is the honest
// amount for a subject nobody has ever addressed.
//
// ⭐⭐ AND EVERY SENTENCE IS A GLOSS RATHER THAN A LINE. Every one of those
// rows used to print a sentence under its value saying what the value meant —
// ten sentences under nine rows, which is a paragraph a reader has to walk past
// to reach the next number, and it made the card read as prose with figures in
// it rather than as an instrument. The sentences are all still here and not
// one of them was softened: each is its row's GLOSS (`minerRowGlosses`), so the
// column is facts and the sentence arrives when somebody asks for it. A row
// that carries one wears the `◇`; under a pointer, a keyboard's focus or a tap
// its sentence stands in a plate of the footer's own laid OVER the footer
// (`GlossPlate`) — out of flow, so the card is no taller at rest for the
// sentences it can be asked for, and no browser tooltip speaks for it. What is
// still printed UNDER a value is the harvest's second reading, which is data
// and not a gloss on data.
//
// ⚠️ AND A ROW THAT ALREADY SAID IT SAYS IT ONCE. Three glosses — WEEK,
// HASHRATE, LAST PAID — were already carrying in prose what their caption said
// in caps, so nothing was appended to those. The rule is that the sentence is
// REACHABLE, never that it is written twice.
//
// ⭐ THE MASTHEAD IS THE ONE CLAIM A CARD CANNOT MAKE QUIETLY. Per the P2-b
// ruling a wrong masthead is itself a shipped lie, and this subject can wear
// neither of the words already on stage: PEER means we hold a link and we do
// not, SIGHTED means a crawler answered for it and none ever has.
//
// ⭐⭐ AND IT CANNOT SAY MINER EITHER, WHICH IS A CORRECTION AND NOT A RENAME.
// The subject of this card is a PAYOUT LOCK HASH — a destination, not a
// machine. One address pays every rig a pool runs, so `MINER // fc20a8c8` was
// asserting a machine off evidence that names a place the reward goes. The word
// is COHORT: the set of machines one payout identity stands for, which may be
// one rig and may be a fleet, and the card says which of those we can tell
// (neither) rather than picking.
//
// ⚠️ `POW COHORT //` IS THE FULL PRODUCT NAME AND IT FITS THE MEASURE. This
// card is 340px and its header plate leaves a 306px measure. The compact POW
// token keeps the payout-key head and `CHAIN ATTESTED` chip on the same line,
// while matching PEER·02's `POW COHORTS` vocabulary exactly.
//
// ⭐ THE CHIP CARRIES THE EVIDENCE CLASS, WHICH IS THE MASTHEAD'S OTHER HALF.
// `COHORT` says what the node does; `CHAIN ATTESTED` says how we know it is
// there at all, and it is the strongest sentence on the card — stronger than
// anything the crawler can say about anybody, because a crawl is hearsay and a
// block is proof. The graph's own name for the rung stays in the graph
// (`attested:<key>`); this is the one place the word surfaces, and it surfaces
// as evidence rather than as a tier.
//
// ⚠️ ENGLISH ONLY. A new CJK glyph costs a `pyftsubset` re-subset of the
// hand-cut woff2 (~21 glyphs today), and this dialect asks the face for none —
// see the comment on the header plate for why it wears no CJK companion.
//
// ⚠️ EVERY LIVE NUMBER COMES FROM THE PRODUCER VIEW, NEVER FROM THE STAGED
// NODE. The App's topology memo is keyed on the producer KEY SET alone and has
// to be, so the standing hanging off a staged node is whatever it was at the
// last key-set change — right for identity, stale for a tally. The host
// resolves this card's subject out of the live view, exactly as `selectedSighted`
// asks the live roster rather than the row on the node.
//
// Everything on it is known the moment it opens, so nothing reveals, nothing
// animates in and nothing is selectable. DOM only: nothing here may touch
// three.js.
import { type CSSProperties, type ReactNode, useMemo } from 'react';
import type {
  PeerMiningCandidacy,
  ProducerLedgerWindow,
  ProducerStanding,
} from '../../derives/blockProducers.derive';
import { midTruncate } from './cellFormat';
import { idHead } from '../../derives/idHead.derive';
import { GlossMark, GlossPlate, useGlossRows, type RowAnswer } from './glossLine';
import { HudAge } from './hudClock';
import PhoneEntityCard from './PhoneEntityCard';
import { cohortCardPages } from '../../derives/entityCardPages.derive';
import {
  HUD_COLORS,
  HUD_FONTS,
  HUD_TYPE,
  rgba,
  viewportMinusSafeArea,
} from './hudTheme';
import {
  CloseButton,
  moduleTag,
  PlateReadoutCaption,
  PlateReadoutRow,
  phoneStateChip,
  plateStateChip,
  SpatialPlateHeader,
  spatialPlate,
  stackedSatelliteBase,
} from './primitives';
import {
  COHORT_PAYOUT_CAPTION,
  PRODUCER_BUILD_DENOMINATOR_CAPTION,
  PRODUCER_FAN_DRAWN_CAPTION,
  PRODUCER_FAN_WITHHELD_TEXT,
  PRODUCER_NO_VALUE,
  peerCandidacyText,
  producerBuildShareText,
  producerHarvestCaption,
  producerHarvestText,
  producerHashRateText,
  producerLastPaidText,
  producerShareText,
  producerWeekText,
} from './producerReadout';
import { PEER_NETWORK_HEX } from '../../visualPalette';
import type { PhoneCardMeasure, SceneInspectorPlacementSide } from '../sceneInspection';

/** Card width — the one narrow readout column all four floating dialects
 *  share, so a card swap never resizes the constellation. */
const CARD_WIDTH_PX = 340;

/** The tint the cohort's own mark is drawn in, in hex.
 *
 *  `makeCohortLensMaterial`'s glow — the halo that IS the mark when it is one
 *  mark among hundreds — is `PEER_NETWORK_PALETTE.scaffold`, and its disc runs
 *  from that same cyan family to white as the substance gathers. One colour
 *  family for the whole mark, with no hue of its own anywhere in it.
 *
 *  It is the SIGHTED card's accent too, and deliberately: a cohort is a member
 *  of the peer mesh rather than a species beside it, so the whole colony is one
 *  cyan and this card is the readout for the thing the chain proves. What tells
 *  them apart on stage is the SHAPE — a shadow with a ring of light bent around
 *  it, against a point of light — which is the same argument §3.1 makes about
 *  brightness, one channel over. */
export const MINER_NODE_ACCENT = PEER_NETWORK_HEX.scaffold;

/** The word this dialect wears, in the register a screen reader speaks. One
 *  export because the scene half names the same subject.
 *
 *  The spoken form matches the visible `POW COHORT` masthead. */
export const MINER_NODE_SPOKEN_WORD = 'POW cohort';

/** One line of the chain's record. It presses nothing in the scene: nothing
 *  here re-tints it, because the scene has nothing to re-tint — the node
 *  carries no identity for a facet to select. (A row with a gloss answers a
 *  pointer and a keyboard with its sentence, in the footer; KEY and PAYOUT
 *  copy what they print.) */
export type MinerNodeRow =
  | 'blocks' | 'key' | 'message' | 'build'
  | 'week' | 'hashrate' | 'payout' | 'harvest' | 'paid';

/** The producer, the population its build share is measured against, and the
 *  two figures that belong to the whole view rather than to this standing.
 *
 *  ⚠️ EVERY FIELD COMES OFF ONE READ OF ONE `BlockProducerView`, and the host
 *  resolves them together for that reason. `versionedRosterSize` is the
 *  denominator the fan's own gates divided by; `ledgerWindow` is the
 *  denominator every week share was divided by; pairing a standing from one
 *  round's view with either of them from another would print a fraction whose
 *  halves were counted at different moments.
 *
 *  ⭐ NONE OF THE THREE IS OPTIONAL, which is the shape doing the work. An
 *  absent week is `ledgerWindow: null` — a thing the host had to write down —
 *  and not a field somebody forgot to wire, which would look identical on
 *  screen and be a bug that never raised its hand. */
export interface MinerNodeSubject {
  readonly producer: ProducerStanding;
  /** Roster rows carrying a usable build string — see
   *  `producerBuildShareText` for why this and not the crawler's wider set. */
  readonly versionedRosterSize: number;
  /** The week the standing's `ledger` figures were counted over, or null when
   *  no week reached this view at all. */
  readonly ledgerWindow: ProducerLedgerWindow | null;
  /** The whole network's search rate in hashes per second, derived from the
   *  chain's own difficulty and cadence (`networkHashRateHs`), or null before
   *  this node has seen enough blocks to have a cadence. It is a fact about
   *  the NETWORK; what makes it belong on a cohort's card is this cohort's
   *  share of it. */
  readonly networkHashRateHs: number | null;
}

export type MinerNodeLayoutSide = SceneInspectorPlacementSide;

export interface MinerNodeCardProps {
  /** The chain's standing for this producer, live off the producer view. */
  subject: MinerNodeSubject;
  /** Spatial fan direction chosen by the scene-anchor placement solver. */
  layoutSide?: MinerNodeLayoutSide;
  /** Wall clock the header's block age is measured from. Supplied by a host
   *  that already runs one (labs, deterministic tests); otherwise the age is a
   *  leaf on the shared HUD clock, and nothing else on the card renders for a
   *  tick. The card starts no timer of its own. */
  nowMs?: number;
  onClose: () => void;
  style?: CSSProperties;
  /** A phone: the card is paged and laid out by its seat's measure
   *  (`phoneMeasure`, null until seated). */
  phone?: boolean;
  phoneMeasure?: PhoneCardMeasure | null;
}

/** The footer plate's whole look — ground, edge, cut, padding, type — worn by
 *  its own sentence and by a lit row's gloss over it alike (`GlossPlate`), so
 *  the gloss reads as the footer speaking. A gloss reads one ink up, so a
 *  sentence a reader asked for is not set as quietly as a footnote. */
const FOOTER_PLATE: CSSProperties = {
  padding: '5px 12px 6px 14px',
  fontFamily: HUD_FONTS.tech,
  fontSize: HUD_TYPE.micro,
  letterSpacing: 1.2,
  lineHeight: 1.4,
  color: HUD_COLORS.dim,
  ...spatialPlate(HUD_COLORS.dim),
};

/**
 * Each row's sentence (T34c): what the row's `title` used to say, word for
 * word, in the HUD's one case — or nothing for a row the card does not draw.
 * Pure, so the card's wording is tested where it is decided.
 */
export function minerRowGlosses(
  producer: ProducerStanding,
  {
    declared,
    buildShare,
    narrowingText,
    ledgerWindow,
    lastPaid,
  }: {
    declared: boolean;
    buildShare: string | null;
    narrowingText: string;
    ledgerWindow: ProducerLedgerWindow | null;
    lastPaid: boolean;
  },
): Partial<Record<MinerNodeRow, string>> {
  const week = producer.ledger;
  return {
    blocks: 'OF THE RECENT BLOCKS THAT NAMED WHO THEY PAID',
    key: `PAYOUT LOCK HASH · THE ONLY IDENTITY THE CHAIN ATTESTS · ${COHORT_PAYOUT_CAPTION}`,
    ...(declared ? { message: 'WRITTEN BY THE COHORT INTO ITS OWN BLOCKS · NOT MEASURED, AND TRIVIALLY SPOOFED' } : null),
    build: buildShare === null ? narrowingText : `${PRODUCER_BUILD_DENOMINATOR_CAPTION} · ${narrowingText}`,
    ...(ledgerWindow === null ? null : {
      week: week === null
        ? `THE INDEXER COUNTED ${ledgerWindow.days} COMPLETE DAYS, ${ledgerWindow.fromDate} TO ${ledgerWindow.toDate}, AND THIS COHORT IS IN NONE OF ITS ROWS — IT IS NEWER THAN THAT WEEK, OR SMALLER THAN THE SMALLEST ROW THE RECORD CARRIES.`
        : `BLOCKS THE INDEXER ATTRIBUTED TO THIS COHORT OVER THE ${ledgerWindow.days} COMPLETE DAYS FROM ${ledgerWindow.fromDate} TO ${ledgerWindow.toDate}, OUT OF ${ledgerWindow.totalBlocks.toLocaleString('en-US')} IT ATTRIBUTED IN ALL.`,
      hashrate: 'THIS COHORT\'S SHARE OF THE BLOCKS MULTIPLIED BY THE NETWORK\'S OWN RATE — THE CHAIN\'S DIFFICULTY OVER THE MEAN INTERVAL BETWEEN THE BLOCKS THIS NODE HAS SEEN. NOTHING HERE MEASURED A MACHINE: A COHORT THAT RAN TWICE AS HARD FOR HALF THE WEEK LANDS IN THE SAME PLACE.',
      payout: 'WHAT THE INDEXER RESOLVED THE KEY ABOVE TO',
      harvest: 'WHAT THAT ONE ADDRESS HELD WHEN THE INDEXER LAST READ IT. A FACT ABOUT THE ADDRESS AND NOT ABOUT THE COHORT: IT MAY BE SWEPT, SPLIT ACROSS OTHERS, OR SHARED WITH WHATEVER ELSE THAT LOCK PAYS FOR.',
      ...(lastPaid ? { paid: 'ONE CELLBASE PAYOUT, SAMPLED AT A SINGLE HEIGHT A FEW BLOCKS BEHIND THE TIP AND MATCHED TO THIS COHORT\'S PAYOUT ADDRESS. IT SAYS THIS COHORT WAS PAID THERE; IT IS NOT A TOTAL AND NOT A RATE.' } : null),
    }),
  };
}

function MinerReadout({
  row,
  label,
  value,
  title,
  badge,
  rowAttributes,
  copy,
  answer,
  children,
}: {
  row: MinerNodeRow;
  label: string;
  value: ReactNode;
  title?: string;
  badge?: ReactNode;
  /** A row that carries a gloss (T34c): it wears the `◇` and lights the
   *  footer's line with its sentence. */
  answer?: RowAnswer;
  /** The whole of a value printed shortened, which a press copies (B-2). */
  copy?: string;
  /** What this row hangs off its own box rather than off its value: the two
   *  probe hooks that used to live on a caption. (MESSAGE's sentence used to
   *  ride here as the row's `title`; it is a gloss now, like every other.) */
  rowAttributes?: Record<string, string>;
  children?: ReactNode;
}) {
  return (
    <PlateReadoutRow
      accent={MINER_NODE_ACCENT}
      label={label}
      value={value}
      title={title}
      badge={badge}
      copy={copy}
      mark={answer ? <GlossMark /> : undefined}
      answer={answer}
      rowAttributes={{ 'data-miner-probe-fact': row, ...rowAttributes }}
      valueAttributes={{ 'data-miner-probe-value': row }}
    >
      {children}
    </PlateReadoutRow>
  );
}

/** A line under a value, in the micro tier — the caption grammar the other
 *  three dialects already use.
 *
 *  ⭐ ON THIS CARD IT CARRIES DATA AND NEVER AN EXPLANATION ANY MORE. The
 *  sentences that used to sit under nine values are the rows' GLOSSES now (a
 *  lit one stands in a plate laid over the footer — they were `title`s before
 *  T34c); the one thing left under a value is the harvest's live cells and
 *  transactions, which is a second READING of the address rather than a gloss
 *  on the first. */
function ReadoutCaption({ children }: { children: ReactNode }) {
  return <PlateReadoutCaption>{children}</PlateReadoutCaption>;
}

/**
 * The ONE mining sentence a card about a NAMED node is allowed to carry:
 * `IN A MINING COHORT? · 1 OF 6 ON THIS BUILD`.
 *
 * ⭐⭐ IT LIVES IN THE MINER CARD'S FILE ON PURPOSE, and it is the whole reason
 * this component exists rather than two lines of JSX in two cards. There are
 * exactly two surfaces in the HUD that may say anything about mining — the card
 * for a subject the chain proves mined, and this stamp for a subject that
 * merely runs a build somebody's blocks mention — and the distance between
 * those two claims is the entire feature. Written out twice they would drift;
 * written once, beside the card that IS allowed to state it, the difference is
 * legible to whoever edits either.
 *
 * ⚠️ IT MAY NEVER LOSE THE `?` OR THE DENOMINATOR. The join behind it is two
 * self-declared strings meeting: a set is narrowed, a member is never named. A
 * set of one is refused outright rather than printed — `peerCandidacyText`
 * returns nothing for it, so there is no rendering of this stamp that reads as
 * an identification.
 *
 * ⭐ AND IT ASKS `IN A`, NOT `IS A`. The peer would be a MEMBER of the cohort,
 * never the cohort itself — a cohort is a set of machines behind one payout
 * identity, and a peer is one machine. The old stamp asked whether this peer
 * WAS the miner, which is the one relation the fan can never establish.
 *
 * No plate, no chip, no accent. It is set in the instrument's quietest ink
 * because it is the least certain thing on either card, and a claim we are not
 * making must not be the brightest line in the masthead.
 */
export function MiningCandidacyStamp({ candidacy }: { candidacy: PeerMiningCandidacy }) {
  const text = peerCandidacyText(candidacy);
  if (text === null) return null;
  return (
    <span
      data-mining-candidacy={String(candidacy.oneOf)}
      title={`One of ${candidacy.oneOf} crawled peers reporting the build a recent block producer declared. Both sides of that are self-declared, so it narrows a set and never names a machine — and the cohort may contain several of them, or none.`}
      style={{
        flex: '0 0 100%',
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontFamily: HUD_FONTS.tech,
        fontSize: HUD_TYPE.micro,
        letterSpacing: 0.9,
        color: HUD_COLORS.dim,
      }}
    >
      {text}
    </span>
  );
}

export default function MinerNodeCard({
  subject,
  layoutSide = 'left',
  nowMs,
  onClose,
  style,
  phone = false,
  phoneMeasure = null,
}: MinerNodeCardProps) {
  const accent = MINER_NODE_ACCENT;
  const {
    producer, versionedRosterSize, ledgerWindow, networkHashRateHs,
  } = subject;
  const keyHead = idHead(producer.key);
  // Trimmed only to ASK the question. What gets RENDERED is the string the
  // cohort wrote, byte for byte — the adapter already stripped the control
  // padding mainnet miners wrap their messages in, and anything left inside is
  // theirs and not this card's to tidy.
  const declared = producer.message.trim().length > 0;
  const buildShare = producerBuildShareText(producer.fan, versionedRosterSize);
  // ⭐⭐ THE PLATE FOLLOWS THE WEEK, THE ROWS FOLLOW THE COHORT, and those are
  // two different absences — which is this card's oldest idiom, applied to a
  // new fact. No week at ALL (no source declares the capability, its route
  // answered 404, or what it sent contradicted itself) is a lookup that was
  // never made, and the plate is not there, exactly as the MESSAGE row is not
  // there when the cohort declared nothing. A week that WAS counted and does
  // not name this cohort is a lookup that came back empty, and that prints the
  // house dash — the same distinction `SightedNodeCard` keeps when it refuses
  // to write `Unknown` over a field nobody ever asked for.
  const week = producer.ledger;
  const lastPaid = producerLastPaidText(producer);
  const harvestCaption = producerHarvestCaption(producer);
  // Seven reasons, seven sentences. Which one is true is the most informative
  // thing about the join whenever the fan is withheld, and blurring them into
  // "no candidates" would throw away six different facts about the world — so
  // the verdict follows the fraction into the row's hover rather than being
  // dropped with the caption that used to print it.
  const narrowing = producer.fan.drawn ? 'drawn' : producer.fan.reason;
  const narrowingText = producer.fan.drawn
    ? PRODUCER_FAN_DRAWN_CAPTION
    : PRODUCER_FAN_WITHHELD_TEXT[producer.fan.reason];
  // ⭐ THE CARD'S SENTENCES ARE GLOSSES (T34c, B-1). They stay off the card's
  // face, as the card argues they must — and off the browser's tooltip, which
  // was the one text in the instrument not set by the instrument: each row
  // that carries one wears the `◇`, and under a pointer, a keyboard's focus
  // or a tap its sentence stands in the plate laid over the footer (the
  // `GlossPlate` below). Word for word what the rows' titles said, in the
  // HUD's one case.
  const glosses = minerRowGlosses(producer, {
    declared,
    buildShare,
    narrowingText,
    ledgerWindow,
    lastPaid: lastPaid !== null,
  });
  const rows = useGlossRows<MinerNodeRow>();
  const answer = (row: MinerNodeRow) => (glosses[row] ? rows.rowAnswer(row) : undefined);

  const verticalLayout = layoutSide === 'above' || layoutSide === 'below';

  if (phone) {
    return (
      <MinerNodePhone
        subject={subject}
        nowMs={nowMs}
        layout={verticalLayout ? 'vertical' : layoutSide}
        measure={phoneMeasure}
        onClose={onClose}
      />
    );
  }

  return (
    <div
      data-miner-probe-card
      data-miner-probe-layout={verticalLayout ? 'vertical' : layoutSide}
      role="region"
      aria-label={`${MINER_NODE_SPOKEN_WORD} ${keyHead} probe`}
      style={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        rowGap: 8,
        alignItems: 'start',
        width: CARD_WIDTH_PX,
        maxWidth: viewportMinusSafeArea('width', 28),
        boxSizing: 'border-box',
        pointerEvents: 'none',
        color: HUD_COLORS.ink,
        fontFamily: HUD_FONTS.mono,
        // One composited shadow for the whole constellation, as on every other
        // dialect — never a filter surface per plate.
        filter: `drop-shadow(0 8px 16px ${rgba(HUD_COLORS.ground, 0.56)})`,
        ...style,
      }}
    >
      {/* No CJK companion. 对端 is the link probe's word for the far end of a
          connection and 节点 names a node somebody has met; this subject is
          neither, and borrowing either would be the one lie on the card. The
          hand-cut face is asked for no new glyph. */}
      <section
        data-miner-probe-module="header"
        style={{
          ...stackedSatelliteBase,
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          gap: '3px 8px',
          padding: '9px 20px 8px 14px',
          ...spatialPlate(accent),
        }}
      >
        <span
          title={producer.key}
          style={{
            color: accent,
            fontFamily: HUD_FONTS.display,
            fontSize: HUD_TYPE.title,
            fontWeight: 600,
            letterSpacing: 1.6,
            textShadow: `0 0 9px ${rgba(accent, 0.45)}`,
          }}
        >
          POW COHORT // {keyHead}
        </span>
        {/* The one thing this card can say that no other card can. It is not a
            caution: a node the chain proves and nobody has met is this
            dialect's normal condition, and the alarm colours belong to links
            that broke. */}
        <span
          data-miner-probe-evidence="chain"
          style={plateStateChip(accent)}
        >
          CHAIN ATTESTED
        </span>
        {/* One right-hand group in flow, as every other masthead carries
          * theirs. The clock is the producer's last block IN THE WINDOW, which
          * is the only clock this subject has — there is no sighting to date
          * and no link to age. */}
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap' }}>
          <span
            data-miner-probe-last-block
            style={{
              color: HUD_COLORS.dim,
              fontSize: HUD_TYPE.label,
              letterSpacing: 0.9,
            }}
          >
            LAST BLOCK <HudAge atMs={producer.lastSeenMs} nowMs={nowMs} />
          </span>
          {moduleTag('MINE·01')}
        </span>
        <CloseButton onClose={onClose} title="Close · ESC or click outside" />
      </section>

      {/* What the chain reported, and nothing derived from anywhere else. The
          window is the chain's own; the key is the chain's own. */}
      <section
        aria-label="Chain record"
        data-miner-probe-module="record"
        style={{
          ...stackedSatelliteBase,
          padding: '9px 12px 10px 14px',
          ...spatialPlate(accent),
        }}
      >
        <SpatialPlateHeader
          en="RECORD"
          accent={accent}
          status={moduleTag('MINE·02')}
        />
        <div style={{ display: 'grid', rowGap: 3 }}>
          {/* The share and the window it was measured over, in one value,
              because there is no reading of either without the other — see
              `producerShareText`, where that is a property of the formatter
              rather than a habit of this line. */}
          <MinerReadout
            row="blocks"
            label="BLOCKS"
            value={producerShareText(producer)}
            answer={answer('blocks')}
          />
          {/* The whole of the identity. No encoded address and no operator
              name: both are crawler enrichment, neither is wired, and an
              address computed here would be this card inventing the one thing
              it is for refusing to invent.

              ⭐⭐ AND THE LAST SENTENCE OF ITS HOVER IS WHY THIS DIALECT IS
              CALLED A COHORT AT ALL. The value prints the only identity the
              chain attests, and the title says what that identity is worth: a
              destination, which may pay any number of machines. It hangs off
              the KEY rather than off the footer because it is a fact about the
              KEY — the footer's business is what the SCENE is not claiming,
              and this is a limit on the evidence itself.

              ⚠️ AND THE PROBE HOOK RIDES THE ROW, CARRYING THE SENTENCE IN ITS
              VALUE. It used to be an empty attribute on the caption's span,
              read by its text; the caption is gone and the row's own text is
              the whole row, so the sentence moved into the attribute where a
              live probe can still read exactly it. */}
          <MinerReadout
            row="key"
            label="KEY"
            value={midTruncate(producer.key, 14, 13)}
            title={producer.key}
            copy={producer.key}
            answer={answer('key')}
            rowAttributes={{ 'data-miner-probe-cohort-reason': COHORT_PAYOUT_CAPTION }}
          />
        </div>
      </section>

      {/* The cohort talking about itself, and everyone who says the same thing.
          Both halves of this plate are SELF-DECLARED — that is the whole reason
          the join below can narrow a set and never name a member. */}
      <section
        aria-label="Declared build"
        data-miner-probe-module="build"
        style={{
          ...stackedSatelliteBase,
          padding: '9px 12px 10px 14px',
          ...spatialPlate(accent),
        }}
      >
        <SpatialPlateHeader
          en="BUILD"
          accent={accent}
          status={moduleTag('MINE·03')}
        />
        <div style={{ display: 'grid', rowGap: 3 }}>
          {/* Absent rather than dashed when the cohort said nothing: there was
              no declaration to print, which the withheld reason on the row
              below carries in words. A row that is not there is the honest
              form of a fact that is not there.

              ⚠️ ITS GLOSS IS THE ONE THAT SITS ON THE ROW. Every other row on
              the card hangs its hover off the value, which is what a reader
              aims at; this row's value is null — the string the cohort wrote is
              a block of its own underneath — so the title goes on the whole
              row and the label, the chip and the message all answer to it. */}
          {declared ? (
            <MinerReadout
              row="message"
              label="MESSAGE"
              value={null}
              answer={answer('message')}
              badge={
                <span
                  data-miner-probe-declared
                  style={plateStateChip(HUD_COLORS.dim)}
                >
                  SELF-DECLARED
                </span>
              }
            >
              {/* Verbatim, on its own line and wrapping. The measure line
                  clips a long value to one row with an ellipsis, which is
                  right for an address and wrong for the one string on this
                  card whose exact bytes are the point. `pre-wrap` keeps the
                  interior spacing the miner typed. */}
              <div
                data-miner-probe-message
                style={{
                  marginTop: 2,
                  fontFamily: HUD_FONTS.mono,
                  fontSize: HUD_TYPE.value,
                  letterSpacing: 0.35,
                  lineHeight: 1.35,
                  color: HUD_COLORS.ink,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {producer.message}
              </div>
            </MinerReadout>
          ) : null}
          {/* The join, and its verdict. The fraction is `matched` over the
              peers we hold a build for — the same denominator the gates
              divided by — and its title names that population, because a
              fraction whose bottom half is unnamed is a fraction a reader will
              supply the wrong bottom half for. The verdict is the second line
              of the same hover; the badge beside the value is what says, on the
              face of the card, that there is a verdict to read. */}
          <MinerReadout
            row="build"
            label="ON THIS BUILD"
            value={buildShare ?? PRODUCER_NO_VALUE}
            answer={answer('build')}
            rowAttributes={{ 'data-miner-probe-narrowing': narrowing }}
            badge={producer.fan.drawn ? undefined : (
              <span
                data-miner-probe-narrowed="none"
                style={plateStateChip(HUD_COLORS.dim)}
              >
                NOT NARROWED
              </span>
            )}
          />
        </div>
      </section>

      {/* The week, and where the reward for it lands. Everything on this plate
          comes from an INDEXER rather than from this node: it is the only
          third-party measurement on the card, and the only plate whose window
          is a stretch of calendar rather than a count of blocks.

          ⭐ IT IS LAST, AND IT IS LAST FOR THE TAGS. Evidence order would put
          a third party's count above what a cohort says about itself — but a
          plate that can be absent has to sit at the END of a module count-off,
          or a card without a week reads MINE·01, ·02, ·04 and the registry has
          a hole in it that means nothing. The two chain plates lead, the claim
          follows them, and the outside reading closes.

          ⚠️ AND IT IS WHY THE MASTHEAD ABOVE NO LONGER SAYS "NO ADDRESS". A
          `ProducerStanding` still has nowhere to put a country or an ASN, and
          this card still computes no address from the key it prints. What
          changed is that somebody else looked one up and said so, which is a
          different sentence and gets its own plate to be said on. */}
      {ledgerWindow !== null ? (
        <section
          aria-label="Indexed week"
          data-miner-probe-module="week"
          style={{
            ...stackedSatelliteBase,
            padding: '9px 12px 10px 14px',
            ...spatialPlate(accent),
          }}
        >
          <SpatialPlateHeader
            en="WEEK"
            accent={accent}
            status={moduleTag('MINE·04')}
          />
          <div style={{ display: 'grid', rowGap: 3 }}>
            {/* The other window, and the whole reason it exists: this one is
                warm on the first frame and survives a reorg that closed after
                the days it counts did. The unit is still BLK because what was
                counted is blocks; the days are the shape of the window and
                they are in the title with the dates. */}
            <MinerReadout
              row="week"
              label="WEEK"
              value={producerWeekText(producer, ledgerWindow)}
              answer={answer('week')}
            />
            {/* A scale rather than a reading, and the `≈` is the first
                character of it for that reason — see `producerHashRateText`,
                where refusing to print a zero is part of the same argument. */}
            <MinerReadout
              row="hashrate"
              label="HASHRATE"
              value={producerHashRateText(producer, networkHashRateHs)}
              answer={answer('hashrate')}
            />
            {/* The address, and it is the KEY in another notation rather than
                a second identity — which is why the hover names who did the
                rendering before it hands over the whole string. This card still
                computes nothing from the hash it prints. */}
            <MinerReadout
              row="payout"
              label="PAYOUT"
              value={week?.address == null
                ? PRODUCER_NO_VALUE
                : midTruncate(week.address, 14, 13)}
              title={week?.address ?? undefined}
              copy={week?.address ?? undefined}
              answer={answer('payout')}
            />
            {/* What is sitting at that address — through `BigInt` the whole
                way, because the live figure is eight places past what a double
                can hold exactly.

                ⭐ AND ITS CAPTION IS THE ONE THAT STAYS ON THE CARD, because
                it is not an explanation of the value above it: live cells and
                transactions are a second READING of the same address, and
                moving data into a tooltip would be hiding a fact rather than
                putting away a gloss. */}
            <MinerReadout
              row="harvest"
              label="HARVEST"
              value={producerHarvestText(producer)}
              answer={answer('harvest')}
            >
              {harvestCaption !== null ? (
                <ReadoutCaption>
                  <span data-miner-probe-harvest-caption>{harvestCaption}</span>
                </ReadoutCaption>
              ) : null}
            </MinerReadout>
            {/* One sampled payout, and absent rather than dashed on every card
                that was not the one sampled — a refresh reads a single height,
                so a dash here would be fifteen cohorts reporting an empty
                lookup that was never made about them. */}
            {lastPaid !== null ? (
              <MinerReadout
                row="paid"
                label="LAST PAID"
                value={lastPaid}
                answer={answer('paid')}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {/* The three things the scene cannot say for itself. The entity is really
          out there and really made these blocks; where it stands is the
          renderer's arrangement; and if any machine of this cohort is one of
          the peers already on stage, the colony is drawing it twice — which is
          inherent to giving every payout identity one anonymous node, and is
          disclosed here rather than hidden.

          ⭐ BOTH OF THE LAST TWO CLAUSES ARE PLURAL NOW, AND THEY HAVE TO BE.
          `NODE NOT OBSERVED` said "node", singular, about a subject that may
          stand for a whole fleet — and `MAY ALSO STAND AS A PEER ABOVE` said
          the cohort itself might be a peer, which is a category error: a peer
          is a machine and a cohort is a set of them. What may stand above is
          one of its MACHINES, and the honest count of the ones we have seen is
          none of them. */}
      {/* The footer's own sentence at rest; a row's gloss, when one is lit,
          in a plate of the footer's own laid OVER it (U-40) — so the footer
          costs no room for the sentences it can be asked for, and a gloss is
          ink, never layout. It hangs below the card, or rises over the plates
          above where the card stands in the bottom band. */}
      <GlossPlate
        id={rows.glossId}
        gloss={(rows.hot && glosses[rows.hot]) || null}
        plateStyle={FOOTER_PLATE}
        attributes={{ 'data-miner-probe-footer': true }}
      >
        POSITION IS SCENE PLACEMENT · NONE OF ITS NODES OBSERVED · ITS MACHINES
        MAY ALSO STAND AS PEERS ABOVE
      </GlossPlate>
    </div>
  );
}

/** The cohort on a phone: RECORD · BUILD · WEEK, one fact once
 *  (`cohortCardPages`). The masthead's chip and the last block's clock stand
 *  on the head's second line: `POW COHORT // 1a2b3c4d` and `CHAIN ATTESTED`
 *  do not share 284 px. */
function MinerNodePhone({
  subject,
  nowMs,
  layout,
  measure,
  onClose,
}: {
  subject: MinerNodeSubject;
  nowMs?: number;
  layout: string;
  measure: PhoneCardMeasure | null;
  onClose: () => void;
}) {
  const pages = useMemo(() => cohortCardPages(subject), [subject]);
  const { producer } = subject;
  const keyHead = idHead(producer.key);
  return (
    <PhoneEntityCard
      measure={measure}
      accent={MINER_NODE_ACCENT}
      title={`POW COHORT // ${keyHead}`}
      titleHint={producer.key}
      headLine={(
        <>
          <span data-miner-probe-evidence="chain" style={phoneStateChip(MINER_NODE_ACCENT)}>
            CHAIN ATTESTED
          </span>
          <span data-miner-probe-last-block style={{ marginLeft: 'auto' }}>
            LAST BLOCK <HudAge atMs={producer.lastSeenMs} nowMs={nowMs} />
          </span>
        </>
      )}
      pages={pages}
      subjectKey={producer.key}
      tagsLabel={`${MINER_NODE_SPOKEN_WORD} ${keyHead} probe pages`}
      onClose={onClose}
      attributes={{ 'data-miner-probe-card': true, 'data-miner-probe-layout': layout }}
      ariaLabel={`${MINER_NODE_SPOKEN_WORD} ${keyHead} probe`}
    />
  );
}
