import { memo, useRef, type CSSProperties } from 'react';
import type {
  ActivityFeedRecord,
  AssetEcosystemRecord,
  ChainEntry,
  EnrichmentSourceStatus,
  ProtocolEraRecord,
  ScriptFamilyCensusRecord,
  TransactionHorizonRecord,
} from '@cknerv/types';
import type { CellPopulationFieldModel } from '../../derives/cellPopulationField.derive';
import { HUD_COLORS, HUD_FONTS, HUD_MOTION, HUD_TYPE, rgba } from './hudTheme';
import { HudPanel, PanelHeader, StatRow } from './primitives';
import ActivityFeedReadout from './ActivityFeedReadout';
import ProtocolEraBadge from './ProtocolEraBadge';
import TransactionHorizonReadout from './TransactionHorizonReadout';
import CellCensusReadout from './CellCensusReadout';
import { formatEpochReadout } from './epochReadout';

const fmt = (n: number) => n.toLocaleString('en-US');

/** CKB·01's measure, and the one it takes once the rail has collapsed.
 *
 * `HudOverlay` sizes the panel's wrapper from these too — a panel and the
 * scroll pane around it disagreeing about how wide the panel is was how the
 * pane came to hide the panel's bottom bracket behind a 5 px bar — so they are
 * stated once, here, beside the sections that fold. A header and its count is
 * a shorter line than `LIVE CAPACITY 57.96 G·CKB`, which is what lets the
 * folded panel be narrower at all; and the rail's WIDTH is the whole point of
 * a collapse, because the stage the rail is stealing from is the product. */
export const CHAIN_PANEL_WIDTH_PX = 340;
export const CHAIN_PANEL_DENSE_WIDTH_PX = 268;

/**
 * THE WHOLE OF WHAT CKB·01 READS OFF THE CHAIN ENTITY — the tip, the epoch,
 * the mempool, the reorg tally, and the network's own name, which the era
 * badge reads to decide whether the record it was handed is about this chain.
 *
 * The entity itself is shallow-cloned by every batch that touches it — a
 * mempool tick, a peer refresh, a transaction, an enrichment status — so the
 * panel re-rendered, and its three sections re-derived their whole records,
 * for clones that moved nothing it prints (report L4-3). `HudOverlay` hands it
 * a projection memoized on these fields; `ChainEntry` is structurally one, so
 * every other consumer still passes the entity.
 */
export type ChainReadout =
  Pick<ChainEntry, 'tip' | 'epoch' | 'mempool' | 'reorgs' | 'chain_name'>;

/**
 * Does this tip acknowledge a block? (report A, 4; the user's D-1.)
 *
 * A block is the product's one recurring event, and the number that IS the
 * block was the one thing on screen that did not mark it: the tip, the epoch,
 * three census numbers and four CELL·03 readings changed in one silent frame
 * while the stage played a delivery and SND·06's meter kicked. So the numeral
 * kicks — ONCE, on `enter`, the rung SND·06's meter kicks on, at the event's own
 * rate.
 *
 * ⚠️ NOT A BLINK. `WarningBar` rules that nothing in the HUD blinks to say "read
 * me", and that is about a LOOP asking for attention. This is one event at the
 * rate the chain makes them, and it is withheld from everything that is not one
 * block arriving: the first tip a panel sees (nothing arrived, a panel opened),
 * a tip that jumps by more than one or goes back (a catch-up, a reorg), a
 * replay, and a visitor who asked for stillness.
 */
export function tipAcknowledges(previous: number | null, tip: number, still: boolean): boolean {
  return !still && previous !== null && tip === previous + 1;
}

/** The kick: the hop lock's one-shot pulse, glowing in the numeral's own ink. */
const TIP_KICK = {
  '--route-hop-pulse-color': rgba(HUD_COLORS.heroInk, 0.62),
  animation: `cknerv-route-hop-lock-pulse ${HUD_MOTION.enter}ms ${HUD_MOTION.enterEase} 1`,
} as CSSProperties;

function BlockchainReadout({ chain, cellPopulation, enrichmentSource, assetEcosystem, scriptFamilyCensus, protocolEra, activityFeed, transactionHorizon, compactActivity = false, folded = false, reorgLive = false, reducedMotion = false, replaying = false, style }: {
  chain: ChainReadout;
  /** Population model, or null for a consumer that derives none. Absent means
   *  the panel is absent — it never guesses a scope. */
  cellPopulation?: CellPopulationFieldModel | null;
  enrichmentSource?: EnrichmentSourceStatus;
  assetEcosystem?: AssetEcosystemRecord | null;
  scriptFamilyCensus?: ScriptFamilyCensusRecord | null;
  protocolEra?: ProtocolEraRecord | null;
  activityFeed?: ActivityFeedRecord | null;
  transactionHorizon?: TransactionHorizonRecord | null;
  compactActivity?: boolean;
  /** The rail has collapsed (`RAILS_COLLAPSE_MAX_WIDTH_PX`): the three
   *  sections under the chain rows
   *  fold to their headers and their counts, so the panel stops scrolling
   *  behind a 5 px bar and its bottom bracket stays on screen. The five chain
   *  rows above them do not fold — tip, epoch, mempool and reorgs are what
   *  CKB·01 IS. */
  folded?: boolean;
  /** A reorg is happening NOW — the same delta the alarm band is raised from
   *  (`HudOverlay`'s `reorgDepth`). The count below is a lifetime tally and
   *  wears the severity only while this is true. */
  reorgLive?: boolean;
  /** Motion asked to stop: the tip changes without its kick. */
  reducedMotion?: boolean;
  /** A replay is advancing the chain: its tips are history, not arrivals. */
  replaying?: boolean;
  style?: CSSProperties;
}) {
  const epoch = formatEpochReadout(chain.epoch);
  // Decided ONCE per tip and remembered, so a render for anything else while
  // the kick is playing (a mempool tick) neither restarts nor cuts it. A ref,
  // not state: the kick costs no render beyond the one the tip already causes.
  const tipAck = useRef<{ tip: number; kick: boolean } | null>(null);
  if (tipAck.current === null || tipAck.current.tip !== chain.tip) {
    tipAck.current = {
      tip: chain.tip,
      kick: tipAcknowledges(tipAck.current?.tip ?? null, chain.tip, reducedMotion || replaying),
    };
  }
  const kick = tipAck.current.kick;
  return (
    <HudPanel style={{ width: folded ? CHAIN_PANEL_DENSE_WIDTH_PX : CHAIN_PANEL_WIDTH_PX, ...style }}>
      <PanelHeader en="COMMON KNOWLEDGE BASE" cjk="共识基" idx="CKB·01" />
      {/* ⭐ THE TIP IS THIS PANEL'S HERO, and it is the only one of the five
          modules whose hero had to be argued for. CELL·03, PULSE and DAO·05
          all spend `HUD_TYPE.hero` on the number they exist to show; CKB·01
          spent `heroInk` — the ink that says hero — on a stat-row value at
          `emphasis`, so the ink claimed the rank and the size withheld it, and
          by size × brightness the chain's own head landed FOURTH on an idle
          screen, under the DAO's total and the per-block net (report A, A-3).
          A common knowledge base's one number is the height everybody agrees
          on. It is at the hero rung now, and the ink it already wore means
          what it says.

          The row is `lifted` for it: a 22 px numeral on a 17 px row would sit
          its baseline 1 px off the row's floor and the epoch under it would
          read as a collision rather than the next line (A-4).

          `lineHeight: 1` and tabular figures for the same two reasons the
          other heroes have them — a hero's own box is its size, and a display
          face's proportional digits would shunt the whole line sideways every
          time a `1` replaced a `0`, once a block. */}
      {/* Keyed by the tip, so each block's numeral is a new span and its kick
          plays once from the start; a tip that does not acknowledge simply
          mounts still. */}
      <StatRow label="Tip" lifted="hero"><span key={chain.tip} data-chain-tip={kick ? 'kick' : 'still'} style={{ fontFamily: HUD_FONTS.display, fontWeight: 600, fontSize: HUD_TYPE.hero, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: HUD_COLORS.heroInk, ...(kick ? TIP_KICK : null) }}>#{fmt(chain.tip)}</span></StatRow>
      <StatRow label="Epoch">
        <span data-epoch-number>{epoch.number}</span>
        <ProtocolEraBadge chain={chain} source={enrichmentSource} record={protocolEra} />
      </StatRow>
      <StatRow label="Epoch progress">
        <span data-epoch-progress title="current block index / epoch length">
          {epoch.progress}
        </span>
      </StatRow>
      <StatRow label="Mempool">{chain.mempool.pending} · {chain.mempool.proposed}</StatRow>
      {/* ⚠️ A LIFETIME TALLY IS NOT AN ALARM. This count was painted `danger`
          whenever it was above zero — and it is cumulative, so on a chain with
          an ordinary uncle rate it is above zero within minutes and stays red
          for the life of the session, beside `● NOMINAL` in the strip and
          `● FINE` on PULSE. 109 of them in one session's history, every one a
          sub-second amber blink somewhere else, all of them still red here
          (report A, A-5). Red that never leaves teaches a reader that red on
          this panel is furniture — the exact failure the palette spends four
          paragraphs avoiding for DIED, which was moved off red on the same
          argument.

          So the ink is the count's, and the severity is the EVENT's: `danger`
          only while a reorg is actually happening, which is the same delta the
          alarm band is raised from and not a threshold on the tally. E5 gives
          that event a dwell so the colour lasts as long as a reader needs to
          catch it; until then it is exactly as long as the band. */}
      <StatRow label="Reorgs" valueColor={reorgLive ? HUD_COLORS.danger : undefined}>{chain.reorgs}</StatRow>
      {/* Chain truth only. The dashboard's local slice is a different scope
          and lives on the mesh rail as the STAGE CAPACITY panel. */}
      <CellCensusReadout
        source={enrichmentSource}
        record={assetEcosystem}
        scriptFamilyCensus={scriptFamilyCensus}
        census={cellPopulation?.chainCensus ?? null}
        censusStale={cellPopulation?.censusStale ?? false}
        folded={folded}
      />
      <TransactionHorizonReadout
        source={enrichmentSource}
        record={transactionHorizon}
        compact={compactActivity}
        folded={folded}
      />
      <ActivityFeedReadout
        source={enrichmentSource}
        record={activityFeed}
        compact={compactActivity}
        folded={folded}
      />
    </HudPanel>
  );
}

// Memoized with the other rail panels: the overlay re-renders for its own
// state (a panel toggle, the boot count-off, a rail overflow flip) and used to
// tick a clock at its root, and every one of those carried this panel with it.
// With its style hoisted to a constant, the shallow compare lets it render
// exactly when the chain or a record it prints changed.
export default memo(BlockchainReadout);
