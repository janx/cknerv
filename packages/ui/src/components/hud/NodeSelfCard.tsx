// SELF PROBE — the local node's dialect of the floating inspection
// constellation.
//
// The peer card reads a link: two ends, a bearing, a round trip. This one has
// no counterpart to measure, so there is no direction, no ping, no churn. Its
// subject is the organism's own vitals — the version every peer mismatch is
// judged against, the round trips it has measured — and then how much of the
// colony around it stands at the head it stands on. The head and the epoch
// themselves are CKB·01's to print, not this card's (report C, C-6).
//
// DOM/SVG only, rendered as a Canvas sibling: nothing here may touch three.js.
// The accent is the chain anchor's own cyan and never moves, and every vital
// is already known when the card opens, so there is nothing to select and
// nothing to wait for: the plates print at once.
import {
  type CSSProperties,
  type ReactNode,
  useMemo,
  useRef,
} from 'react';
import type { ChainEntry, ChainNode, Peer } from '@cknerv/types';
import {
  CJK_BASELINE_LIFT,
  COMPANION_OPACITY,
  HUD_COLORS,
  HUD_FONTS,
  HUD_MOTION,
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
  revealStageAttributes,
  revealStageStyle,
  SpatialPlateHeader,
  spatialPlate,
  stackedSatelliteBase,
} from './primitives';
import PeerSightingPlate, { type PeerSightingState } from './PeerSightingPlate';
import PhoneEntityCard from './PhoneEntityCard';
import { nodeCardPages } from '../../derives/entityCardPages.derive';
import { fleetConsensus } from '../../derives/fleetTelemetry';
import { localRoundTrip } from '../../derives/peers.derive';
import { CHAIN_ANCHOR_HEX } from '../../visualPalette';
import type { PhoneCardMeasure, SceneInspectorPlacementSide } from '../sceneInspection';

/** Card width — the same narrow readout column the link probe uses, so the
 *  two dialects sit at one width beside their nodes. */
const CARD_WIDTH_PX = 340;

/** The structural chain anchor's own wireframe cyan, read from the constant
 *  `CkbNodeAnchor` is drawn with. Card and icosahedron cannot drift. */
export const NODE_SELF_ACCENT = CHAIN_ANCHOR_HEX.edge;

/** The vitals this card prints — the node's own body first, then where it
 *  stands in the colony around it.
 *
 *  TIP and EPOCH are not here any more (report C, C-6). Both were `chain.tip`
 *  and `chain.epoch` printed a second time, off the same entry CKB·01 draws
 *  them from four hundred pixels to the left, with the epoch's progress bar
 *  duplicated under them — and neither is a fact about this NODE that the
 *  chain panel is not already making about the chain. What is left is what
 *  only the self can answer: the version every peer mismatch is judged
 *  against, our own round trips, and how much of the colony stands with us.
 *
 *  `head` is the row that says the last of those. It was `lead` while it
 *  counted the peers we had outrun; the count inverted (ruling 11) and the
 *  name follows it, because the fact the row carries is where our head stands
 *  among theirs and not which way the difference happens to fall. */
export type NodeSelfRow = 'version' | 'roundtrip' | 'head';

export type NodeSelfLayoutSide = SceneInspectorPlacementSide;

export interface NodeSelfCardProps {
  node: ChainNode;
  /** Present when the observer is a public service's node. */
  hostedNodeLabel?: string;
  chain: ChainEntry;
  /** The live peer list the STANCE plate measures the colony from. */
  peers: Peer[];
  /** Spatial fan direction chosen by the scene-anchor placement solver. */
  layoutSide?: NodeSelfLayoutSide;
  /** How the source's crawler last saw this node — the one account of it that
   *  comes from outside. Omitted whenever the source advertises no
   *  `peer_sighting` capability; the self probe is complete without it. */
  sighting?: PeerSightingState;
  onClose: () => void;
  style?: CSSProperties;
  /** A phone: the card is paged and laid out by its seat's measure
   *  (`phoneMeasure`, null until seated). */
  phone?: boolean;
  phoneMeasure?: PhoneCardMeasure | null;
}

function blocks(n: number): string {
  return n.toLocaleString('en-US');
}

/** One vital, printed the moment the card opens — the node card has nothing
 *  to select, so a row is a readout and never a button. */
function SelfReadout({
  row,
  label,
  value,
  valueColor,
  children,
}: {
  row: NodeSelfRow;
  label: string;
  value: string;
  valueColor?: string;
  children?: ReactNode;
}) {
  return (
    <PlateReadoutRow
      accent={NODE_SELF_ACCENT}
      label={label}
      value={value}
      valueColor={valueColor}
      rowAttributes={{ 'data-node-probe-fact': row }}
      valueAttributes={{ 'data-node-probe-value': row }}
    >
      {children}
    </PlateReadoutRow>
  );
}

/** A caption in the micro tier — used where a value needs a sentence, not a
 *  second number. */
function ReadoutCaption({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  return <PlateReadoutCaption style={style}>{children}</PlateReadoutCaption>;
}

/** One line of a micro caption, and of the lag box's one line: the room each
 *  holds whether or not it has anything to say (`PlateReadoutCaption`'s own
 *  line height, in its own em). */
const STANCE_LINE_EM = 1.35;

export default function NodeSelfCard({
  node,
  hostedNodeLabel,
  chain,
  peers,
  layoutSide = 'left',
  sighting,
  onClose,
  style,
  phone = false,
  phoneMeasure = null,
}: NodeSelfCardProps) {
  const accent = NODE_SELF_ACCENT;
  // The colony's heads, read through the same derive PEER·02 reads, so the
  // card and the rail can never disagree about the numbers. What differs is
  // the SUBJECT: the panel takes a census of the colony (n at tip, n behind,
  // n ahead); this card says where WE stand in it, which is the only reading a
  // dossier of the local node owes anybody.
  const consensus = useMemo(
    () => fleetConsensus(peers, chain.tip),
    [peers, chain.tip],
  );
  const roundTrip = useMemo(() => localRoundTrip(peers), [peers]);

  // The self probe counts no duration of its own — a node holds no link to
  // itself — so nothing here runs a clock. The dossier's ages are leaves on
  // the shared HUD clock and tick only while one is on screen.

  // Peers past our head are the one reading on this card that indicts us: it
  // is the local node that lags. The link probe gives AHEAD the same danger
  // tint on its sync ladder and PEER·02 gives it the same one on the rail;
  // all three surfaces agree on which rung is loud (the user's D-18 ruling).
  const lagging = consensus.ahead > 0;

  // The delta the head count leaves: peers we have outrun, and peers that have
  // never said where their head is. Printed only when there is one — a caption
  // that is always there is furniture, and the count already carries the whole
  // reading when nothing is missing from it. Peers PAST our head are the third
  // part of the delta and they get the box below instead of a line here: an
  // indictment of the local node is not a footnote to a peer count.
  //
  // ⭐ PRINTED only when there is one, and its ROOM always stands, as the box's
  // does (report C, 12). A peer crossing two blocks behind, or past our head,
  // used to add or take away a line and every plate under STANCE stepped with
  // it — a card that is never quite still while it is being read. Now the
  // crossing changes ink and never the card's height: the caption lights from
  // the ghost, the box fades in on the reveal the compass uses.
  const stanceDelta: string[] = [];
  if (consensus.behind > 0) {
    stanceDelta.push(`${hostedNodeLabel === undefined ? 'BEHIND US' : 'BEHIND NODE'} ${blocks(consensus.behind)}`);
  }
  if (consensus.unknown > 0) {
    stanceDelta.push(`${blocks(consensus.unknown)} HAVE NOT SAID WHERE THEIR HEAD IS`);
  }

  // The box's words are held while it fades out, so the alarm leaves as one
  // object instead of an empty red frame fading after its sentence was cut.
  const lagText = lagging
    ? `${blocks(consensus.ahead)} AHEAD · WE LAG ${blocks(consensus.maxAhead)} BLOCKS`
    : null;
  const heldLagText = useRef<string | null>(null);
  if (lagText !== null) heldLagText.current = lagText;

  const verticalLayout = layoutSide === 'above' || layoutSide === 'below';

  if (phone) {
    return (
      <NodeSelfPhone
        node={node}
        hostedNodeLabel={hostedNodeLabel}
        chain={chain}
        peers={peers}
        sighting={sighting}
        layout={verticalLayout ? 'vertical' : layoutSide}
        measure={phoneMeasure}
        onClose={onClose}
      />
    );
  }

  return (
    <div
      data-node-probe-card
      data-node-probe-layout={verticalLayout ? 'vertical' : layoutSide}
      role="region"
      aria-label={`Node ${node.label} self probe`}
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
        // One composited shadow for the whole constellation, as on the Cell
        // and link cards — never a filter surface per plate.
        filter: `drop-shadow(0 8px 16px ${rgba(HUD_COLORS.ground, 0.56)})`,
        ...style,
      }}
    >
      <section
        data-node-probe-module="header"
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
          title={hostedNodeLabel === undefined ? node.id : `${node.label} · Service observation node · ${node.id}`}
          style={{
            minWidth: 0,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
            color: accent,
            fontFamily: HUD_FONTS.display,
            fontSize: HUD_TYPE.title,
            fontWeight: 600,
            letterSpacing: 1.6,
            textShadow: `0 0 9px ${rgba(accent, 0.45)}`,
          }}
        >
          NODE // {node.label}
        </span>
        <span style={{ ...CJK_BASELINE_LIFT, color: accent, fontFamily: HUD_FONTS.cjk, fontWeight: 400, fontSize: HUD_TYPE.label, opacity: COMPANION_OPACITY }}>
          节点
        </span>
        {/* THE EVIDENCE CLASS, the one question this slot answers on all four
          * network dialects (report C, C-5): LINKED · SELF · NAMED · CHAIN
          * ATTESTED. SELF is the whole reason this card is a different dialect
          * at all — it is the only node in the app we hold no link to and know
          * everything about, because it is the instrument.
          *
          * The ROLE moved one group right, beside the chain it mines or
          * watches. It is a fact about this node and it is still printed; it
          * simply is not the evidence this card stands on, and a chip that
          * said MINER here while the sighted card's said NOT LINKED taught a
          * reader nothing about either. One ink for both roles stays the
          * ruling it was: `lockedGold` is value held under lock and never a
          * role, and a chip that sounds the ordinary case makes the ordinary
          * case look like a verdict. */}
        <span
          data-node-probe-evidence="self"
          title={hostedNodeLabel === undefined ? undefined : `Observed by ${hostedNodeLabel} · peer telemetry is measured by this service's node`}
          style={plateStateChip(accent)}
        >
          SELF
        </span>
        {/* One right-hand group in flow, as the CELL and PEER mastheads carry
          * theirs: an absolutely-placed stamp beside a `marginLeft: auto` span
          * is two layout mechanisms competing for the same corner, and a chain
          * named at any length slid straight under it. */}
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap' }}>
          <span
            data-node-probe-chain
            style={{
              color: HUD_COLORS.dim,
              fontSize: HUD_TYPE.label,
              letterSpacing: 0.9,
            }}
          >
            {chain.chain_name.toUpperCase()}
          </span>
          <span
            data-node-probe-role={node.is_miner ? 'miner' : 'observer'}
            style={{
              color: HUD_COLORS.dim,
              fontSize: HUD_TYPE.label,
              letterSpacing: 0.9,
            }}
          >
            · {node.is_miner ? 'MINER' : 'OBSERVER'}
          </span>
          {moduleTag('SELF·01')}
        </span>
        <CloseButton onClose={onClose} title="Close · ESC or click outside" />
      </section>

      {/* Local RPC already answered every one of these before the card
          mounted, so the vitals print at once — a progress meter over data
          we are holding would be theatre. */}
      <section
        aria-label="Node vitals"
        data-node-probe-module="vitals"
        style={{
          ...stackedSatelliteBase,
          padding: '9px 12px 10px 14px',
          ...spatialPlate(accent),
        }}
      >
        <SpatialPlateHeader
          en="VITALS"
          accent={accent}
          status={moduleTag('SELF·02')}
        />
        <div style={{ display: 'grid', rowGap: 3 }}>
          <SelfReadout
            row="version"
            label="VERSION"
            value={node.version || '—'}
          >
            <ReadoutCaption>
              THE REFERENCE — PEER MISMATCHES ARE JUDGED AGAINST IT
            </ReadoutCaption>
          </SelfReadout>
          {/* Our own reflex time, and the vital TIP and EPOCH were standing
              in the way of. A peer card knows one link; this is the spread
              over every peer we have timed, which nothing else in the app can
              say — and it is a reading of THIS node's connectivity rather than
              a description of the colony. */}
          <SelfReadout
            row="roundtrip"
            label="ROUND TRIP"
            value={roundTrip.bestMs === null || roundTrip.worstMs === null
              ? '—'
              : `${blocks(roundTrip.bestMs)}–${blocks(roundTrip.worstMs)} MS`}
            valueColor={HUD_COLORS.peerWire}
          >
            <ReadoutCaption>
              {roundTrip.measured === 0
                ? `NO PEER TIMED YET · ${blocks(roundTrip.total)} CONNECTED`
                : `BEST AND WORST OF ${blocks(roundTrip.measured)} TIMED · ${blocks(roundTrip.total)} CONNECTED`}
            </ReadoutCaption>
          </SelfReadout>
        </div>
      </section>

      <section
        aria-label="Colony stance"
        data-node-probe-module="stance"
        style={{
          ...stackedSatelliteBase,
          padding: '9px 12px 10px 14px',
          ...spatialPlate(HUD_COLORS.peerWire),
        }}
      >
        <SpatialPlateHeader
          en="STANCE"
          accent={HUD_COLORS.peerWire}
          status={moduleTag('SELF·03')}
        />
        {/* This plate used to be PEER·02 with a card's border around it: the
            peer count with its OUT/IN split, the head-consensus bar, and the
            three tallies under it, all reading off the same two derives the
            rail reads — the card's own comment defended the reuse as "so the
            two can never disagree", which is an argument about VALUES and not
            about printing them twice (report C, C-6).

            What is left is the same data with the local node as its subject.
            The panel takes a census of the colony; this says how much of that
            colony stands WITH us, and, when anybody is ahead of US, how far
            behind we are. That last line is the one thing here no rail can
            say, and it is why the plate exists. */}
        <div style={{ display: 'grid', rowGap: 3 }}>
          <SelfReadout
            row="head"
            label={hostedNodeLabel === undefined ? 'AT OUR HEAD' : 'AT NODE HEAD'}
            value={`${blocks(consensus.atTip)} OF ${blocks(consensus.total)} PEERS`}
            valueColor={HUD_COLORS.peerWire}
          >
            {/* The count is the colony standing WITH us, not the part of it we
                have outrun (ruling 11). Both readings come out of one census;
                only one of them reads right at its best value. `WE LEAD 0 OF
                12` was what a node in perfect agreement with every peer it has
                printed, and it needed a sentence under it — `NOBODY IS PAST
                OUR HEAD` — to explain that the zero was the good number. A
                reading that has to be talked out of its own alarm is the wrong
                way round. Counted this way the healthy colony says `12 OF 12`
                and the caption is free for what the count does NOT cover. */}
            <ReadoutCaption
              style={{ minHeight: `${STANCE_LINE_EM}em`, ...revealStageStyle(stanceDelta.length > 0) }}
            >
              {stanceDelta.length > 0 ? stanceDelta.join(' · ') : null}
            </ReadoutCaption>
            {/* Not a ghost: a ghost of an alarm is an alarm. The box's room
                stands at nothing while nobody is past our head, and the box
                fades up into it — ink, never layout. */}
            <div
              data-node-probe-lag-room={lagging ? 'standing' : 'clear'}
              {...revealStageAttributes(lagging)}
              style={{
                marginTop: 5,
                padding: '2px 7px',
                minHeight: `${STANCE_LINE_EM}em`,
                lineHeight: STANCE_LINE_EM,
                border: `1px solid ${rgba(HUD_COLORS.danger, 0.6)}`,
                background: rgba(HUD_COLORS.danger, 0.16),
                boxShadow: `0 0 12px ${rgba(HUD_COLORS.danger, 0.32)}`,
                color: HUD_COLORS.danger,
                fontFamily: HUD_FONTS.tech,
                fontSize: HUD_TYPE.label,
                fontWeight: 700,
                letterSpacing: 2,
                textAlign: 'center',
                opacity: lagging ? 1 : 0,
                transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`,
              }}
            >
              <span data-node-probe-lag={lagging ? '' : undefined}>
                {lagText ?? heldLagText.current}
              </span>
            </div>
          </SelfReadout>
        </div>
      </section>

      {/* The vitals above are what this node knows about itself. This plate is
          the only thing on the card it cannot know: whether anyone outside can
          reach it, and how long the network has carried it. */}
      {sighting ? (
        <PeerSightingPlate
          {...sighting}
          hostedNodeLabel={hostedNodeLabel}
          module="SELF·04"
          variant="self"
          liveVersion={node.version}
        />
      ) : null}
    </div>
  );
}

/** The self probe on a phone: SELF · DOSSIER, one fact once
 *  (`nodeCardPages`). */
function NodeSelfPhone({
  node,
  hostedNodeLabel,
  chain,
  peers,
  sighting,
  layout,
  measure,
  onClose,
}: {
  node: ChainNode;
  hostedNodeLabel?: string;
  chain: ChainEntry;
  peers: Peer[];
  sighting?: PeerSightingState;
  layout: string;
  measure: PhoneCardMeasure | null;
  onClose: () => void;
}) {
  const pages = useMemo(
    () => nodeCardPages({ node, chain, peers, hostedNodeLabel, sighting }),
    [node, chain, peers, hostedNodeLabel, sighting],
  );
  return (
    <PhoneEntityCard
      measure={measure}
      accent={NODE_SELF_ACCENT}
      title={`NODE // ${node.label}`}
      titleHint={hostedNodeLabel === undefined ? node.id : `${node.label} · Service observation node · ${node.id}`}
      chip={(
        <>
          <span data-node-probe-evidence="self" style={phoneStateChip(NODE_SELF_ACCENT)}>
            SELF
          </span>
          {/* The chain it stands on and its role, beside the evidence, as
              the desktop masthead carries them. */}
          {/* They take only the room the identity and its chip leave (a zero
              basis: they never ask the title to shrink, and a title shrunk by
              a fraction of a pixel draws its ellipsis): on a card beside the
              centre line (311 px on a phone on its side) the identity keeps
              its whole name and these words take the ellipsis. */}
          <span
            data-node-probe-role={node.is_miner ? 'miner' : 'observer'}
            title={`${chain.chain_name.toUpperCase()} · ${node.is_miner ? 'MINER' : 'OBSERVER'}`}
            style={{
              flex: '1 1 0',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontFamily: HUD_FONTS.mono,
              fontSize: HUD_TYPE.section,
              letterSpacing: 0.6,
              color: HUD_COLORS.dim,
            }}
          >
            {chain.chain_name.toUpperCase()} · {node.is_miner ? 'MINER' : 'OBSERVER'}
          </span>
        </>
      )}
      pages={pages}
      subjectKey={node.id}
      tagsLabel={`Node ${node.label} self probe pages`}
      onClose={onClose}
      attributes={{ 'data-node-probe-card': true, 'data-node-probe-layout': layout }}
      ariaLabel={`Node ${node.label} self probe`}
    />
  );
}
