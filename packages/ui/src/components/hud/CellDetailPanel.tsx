import {
  type CSSProperties,
  type ReactNode,
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DATA_HEX_TRUNCATION_MARKER,
} from '@cknerv/types';
import type {
  Cell,
  CellLink,
  CellSemanticRecord,
  EnrichmentSourceStatus,
  ScriptId,
  SemanticContentSegment,
  SemanticFacet,
  SemanticScript,
  TransactionSemanticRecord,
} from '@cknerv/types';
import {
  formatCkb,
  formatBlockRef,
  formatDataSize,
  formatExactCkb,
  formatFeeShannons,
  formatLockKind,
  formatAssetKind,
  formatScriptIdentity,
  formatWallClock,
  midTruncate,
  scriptIdentityColor,
  CONTENT_BANDS,
  LOCK_COLORS,
  ASSET_COLORS,
} from './cellFormat';
import type { CellById } from '../../types';
import {
  CELL_CARD_ACCENT,
  CJK_BASELINE_LIFT,
  COMPANION_OPACITY,
  HUD_COLORS,
  HUD_FONTS,
  HUD_LIGHT_KEYFRAME,
  HUD_MOTION,
  HUD_TYPE,
  rgba,
  STALE_OPACITY,
} from './hudTheme';
import {
  DragAxisMark,
  FADING_WASH_HOST,
  FadingWash,
  PlateReadoutCaption,
  PlateReadoutRow,
  plateStateChip,
  PLATE_ROW_HOT_WASH_ALPHA,
  PLATE_ROW_RAIL_ALPHA,
  PLATE_ROW_RAIL_HOT_ALPHA,
  PLATE_ROW_RAIL_LIT_ALPHA,
  PLATE_ROW_SELECTED_WASH_ALPHA,
  plateRowWashOpacity,
  plateRowWashPaint,
  REVEAL_GHOST_OPACITY,
  revealStageAttributes,
  revealStageStyle,
  useRowHot,
  titleWhenClipped,
} from './primitives';
import {
  useReducedMotion,
} from './useReducedMotion';
import CellNucleusPortrait from './CellNucleusPortrait';
import ConstellationPanel from './ConstellationPanel';
import {
  createCellConstellationHandles,
  type CellConstellationHandles,
} from './cellConstellationFrame';
import type { PhoneConstellationMeasures } from './phoneConstellation';
import type { ConstellationSlot } from '../../derives/cellConstellation.derive';
import {
  ConsensusMemoryTracePlate,
} from './ConsensusIdentityPlate';
import CellContentMemory, { cellContentReadingLayout } from './CellContentMemory';
import CellDataReader, {
  READER_CHROME_PX,
  READER_ROW_HEIGHT_PX,
  READER_WIDTH_PX,
  readerPhoneRoomRows,
} from './CellDataReader';
import { CellReadingInstrument, type CellReadingHandlers } from './CellReadingPlate';
import {
  cellReadingPages,
  type CellReadingModel,
  type CellReadingTrace,
  type CellReadingTypeRow,
} from '../../derives/cellReadingPages.derive';
import {
  deriveCellByteBudget,
  formatUtilizationPercent,
} from '../../derives/cellByteBudget.derive';
import {
  consensusMemoryEvidenceBindings,
  consensusMemoryEvidenceColor,
  consensusMemoryEvidenceFingerprint,
} from '../../derives/consensusMemoryEvidence.derive';
import CellCausalLensReadout, {
  type CellCausalNavigationReadout,
} from './CellCausalLensReadout';
import CellByteBudget from './CellByteBudget';
import {
  CellScanClockContext,
  createCellScanClock,
  useCellScanClassified,
  useCellScanClock,
  useCellScanFrame,
  useCellScanMemoryProgress,
  useCellScanSelector,
  useCellScanStepLit,
  SCAN_TICK_MS,
} from './cellScanClock';

import {
  deriveCellConsensusIdentity,
  type CellWriteEvidence,
} from '../../derives/cellConsensusIdentity.derive';
import {
  deriveCellContentMemory,
} from '../../derives/cellContentMemory.derive';
import {
  validateCellSemanticRecordForMorphology,
} from '../../derives/cellSemanticMorphology.derive';
import {
  useCellOutputData,
} from '../../hooks/useCellOutputData';
import {
  READER_PHONE_BYTES_PER_ROW,
  READER_VISIBLE_ROWS,
} from '../../derives/cellDataReader.derive';
import {
  deriveCellCausalLens,
  type CellCausalLens,
} from '../../derives/cellCausalLens.derive';
import type {
  ConsensusMemoryCellResponseRef,
  ConsensusMemoryRouteHopFocus,
  ConsensusMemoryTraceReadout,
  ConsensusMemoryTraceSource,
} from '../../nerve/consensusMemoryTrace';
import {
  CONSENSUS_BRAID_FIELDS,
  consensusBraidAgreementTarget,
  type ConsensusBraidField,
} from '../../derives/consensusBraid.derive';
import {
  cellIdentityProofBindingComplete,
  type CellIdentityProofBinding,
  type CellIdentityProofKind,
} from '../../derives/cellIdentityProof.derive';
import {
  compositionTierColor,
  compositionTierDescription,
  compositionTierLabel,
  enrichmentSourceColor,
  enrichmentStatusMessage,
  EvidenceFact,
  FacetEvidenceRow,
  primarySemanticFacet,
  semanticAssetAmountReadout,
  semanticAssetIdentityReadout,
  semanticFacetAttribute,
  semanticFacetNumber,
  semanticFacetValue,
  semanticObjectReadout,
  type CellSemanticsPhase,
} from './CellSemanticsReadout';

const EMPTY_CLOSED_SLOTS: ReadonlySet<ConstellationSlot> = new Set();

const EMPTY_RECENT_LINKS: readonly CellLink[] = [];
/** One empty list, for a record that decoded nothing. A fresh `[]` on every
 *  render would hand CKBYTES a new identity twelve times a second and re-run
 *  every memo it colours its bytes with. */
const EMPTY_CONTENT_SEGMENTS: readonly SemanticContentSegment[] = [];
const PORTRAIT_BRACKET_PX = 12;
/** The specimen's own measure, and the whole of what is left of the card's
 *  geometry in this file.
 *
 * ⭐ EVERYTHING ELSE WENT WITH THE GRID (2026-09-10). The three-rung width
 * ladder, the 120 px notch column, the 640 px compact floor, the docked height
 * reserve, the two mirrored `gridTemplateAreas` and the `cellCardWidth` /
 * `cellCardStandsOnHud` pair existed for one purpose — fitting three panels
 * into one box — and there is no box. The instruments stand apart, each at its
 * own measure, and those measures live where the placement can read them
 * (`CONSTELLATION_WIDTH`).
 *
 * This one stays because it is not a layout number: 280 px of width is what
 * sets the specimen's px-per-world-unit, and the portrait's own square is
 * derived from it.
 */
const PORTRAIT_COLUMN_PX = 280;

/** Panel-local display order — the vertical order the six facts occupy in the
 * merged CKBYTES ANALYSIS layout, used ONLY for probe-reveal indexing so the
 * lattice lights top→down through the register into the bytes zone. Braid
 * semantics and the agreement math stay on CONSENSUS_BRAID_FIELDS. */
const CKBYTES_REVEAL_ORDER: readonly ConsensusBraidField[] = [
  'lock',
  'asset',
  'state',
  'born',
  'capacity',
  'data',
];

/** Evidence hangs under the fact it explains, in every cluster. */
const CLUSTER_EVIDENCE_INDENT = '3px 0 0 11px';

// ——— Where the memory pieces join the walk —————————————————————————————
// Fractions of the SCAN, not seconds: the probe's step length is the single
// speed dial (`PROBE_STEP_S`), and every gate below rides on its percentage
// so changing the pace moves all of them together.
/** Content memory finishes decoding a little before the lattice locks. */
const CONTENT_DECODED_AT = 0.72;
/** ORIGIN resolves once the register is essentially read. */
const CAUSAL_REVEALED_AT = 0.76;
/** The MEMORY TRACE affordance arms last, just under the lock. */
const TRACE_REVEALED_AT = 0.9;

/** One rail-hung evidence row: a 3px lead, a 9px value line, a 4px tail.
 *  Reservation math only — the browser lays the real rows out. */
const EVIDENCE_ROW_PX = 20;
const EVIDENCE_ROW_GAP_PX = 3;
/** A micro caption under a value is a SECOND line in its row. OWNER carries
 *  one, so its reservation has to carry one too — otherwise the slot grows a
 *  caption's worth of height the moment the record lands in it. */
const EVIDENCE_CAPTION_PX = 12;
/** OWNER · SCRIPT · ARGS — what the index adds to a lock, every time. No
 *  captions among them any more: OWNER's provenance sentence moved to the
 *  row's `title` (the user's D-19 ruling), so the slot reserves rows only. */
const LOCK_ENRICHMENT_ROWS = 3;
const LOCK_ENRICHMENT_CAPTIONS = 0;
/** The typical asset block: two of amount/identity/object plus script hash. */
const ASSET_ENRICHMENT_ROWS = 3;
/** The CKBYTE budget is one instrument (header, bar, legend, ratio strip), not
 *  a row stack — but three ghost rows is what stands in for it, and a slot
 *  must reserve EXACTLY the ghost that fills it or it settles by the
 *  difference the moment the record arrives. One number, one function. */
const BYTE_BUDGET_GHOST_ROWS = 3;

function reservedEvidenceHeight(rows: number, captions = 0): number {
  return rows * EVIDENCE_ROW_PX
    + Math.max(0, rows - 1) * EVIDENCE_ROW_GAP_PX
    + captions * EVIDENCE_CAPTION_PX;
}

// The card INTERIOR's vocabulary, and deliberately not the card's identity:
// cyan is what plain consensus content looks like everywhere in this HUD (the
// DATA fact, the DATA byte segment, the default lock), violet is the
// consensus-memory family. The frame around all of it is `CELL_CARD_ACCENT` —
// see the identity note in `hudTheme.ts`. Do not collapse the two: the border
// says which organism this window is about, the body says what it holds.
const CYAN = HUD_COLORS.cyanWire;
const VIOLET = HUD_COLORS.memory;
// Chrome orange, and named for what it is. The palette carries two real golds
// (`lockedGold`, `goldInk`) for locked value and value emphasis; the affordance
// rows down here are neither, and an alias claiming otherwise sent the next
// reader looking for a gold that was never on screen.
const ORANGE = HUD_COLORS.orange;

// ——— Provenance footer captions ——————————————————————————————————————
// Every row down here names a piece of record-keeping, and a label alone
// leaves the reader to guess which one. One short sentence each, in the house
// caption grammar: what the row is, never a second number.
/** MEMORY TRACE exists only while the creating link is still in the retained
 *  causal ring — that retention IS the row. */
const TRACE_CAPTION = 'THE CREATING WRITE THIS SESSION STILL HOLDS IN MEMORY';
const TRACE_CAPTION_RECALL = `${TRACE_CAPTION} · SELECT TO REPLAY ITS INPUTS`;
/**
 * …and what the caption says while the affordance is still DISABLED.
 *
 * The control arms only after the three identity proofs are read, and the
 * whole instruction for reading them lived in a `title` on a disabled element
 * — a tooltip most browsers will not even show for one — while the caption
 * under it invited a click it would refuse. A caption on a disabled control
 * has exactly one job: name the unmet condition.
 *
 * WHERE · WHAT · WHEN are the register's own labels for the three facts
 * (D-6 renamed STATE to WHERE for this reason), and `VERIFY ◇◇◇ 0/3` beside
 * it is the count, so the sentence and the mark say the same thing.
 */
const TRACE_CAPTION_UNARMED = 'READ WHERE · WHAT · WHEN ABOVE TO ARM';
/** PROOF is the index's anchor block: the height everything the index added
 *  above was true at — said on the row, on hover, and not printed under it.
 *
 *  The user's D-19 ruling of 2026-09-05 kept ORIGIN TX's caption and moved the
 *  other three explainers to `title`. This is one of the three: it is the same
 *  sentence on every card that has an index record at all, it explains the row
 *  rather than reading anything off this Cell, and it was the widest line in
 *  the provenance footer. ORIGIN TX's caption stays a caption because it names
 *  a relationship a reader cannot deduce from the row (that THIS transaction
 *  is the one that created THIS Cell); this one names a convention. */
const PROOF_TITLE = 'ENRICHMENT ANCHOR · EVERY INDEXED FACT ABOVE IS AS OF THIS BLOCK';

/** A register row's READING: the words, and the ink they are printed in. The
 *  ink is optional because two facts are printed in body ink on purpose — see
 *  `cellScanFactAccent`, which is where the row's FRAME colour comes from. */
type RowDecode = { label: string; value: string; color?: string };
export type CellInspectionFacet = ConsensusBraidField;
export type CellDetailLayoutSide = 'left' | 'right' | 'above' | 'below';

/** The colour ONE fact answers in — its rail, its selected wash, and the
 *  scene tether the overlay draws while that fact is open. Exported because
 *  the two surfaces live in two files, and they had drifted apart: the tether
 *  kept its own copy of this table, so COMMIT lit an orange line beside a cyan
 *  button and an unrecognized script drew a near-black tether beside an `ink`
 *  row. One function, asked by both.
 *
 *  Separate from `RowDecode.color` because a frame and a reading are not the
 *  same job. COMMIT is the case that proves it: the anchor is a house fact, so
 *  its frame is the instrument's own orange — but a READING may never be
 *  painted in chrome, so the block reference stays body ink until the fact is
 *  selected. CAPACITY reads the same way, in the consensus cyan its bytes zone
 *  is ruled with.
 *
 *  STATE is the same split running the other way, and it is why this function
 *  may not simply return whatever the word is printed in: chrome may FRAME a
 *  fact it may not be read as, and `ember` may be READ as a fact it may not
 *  frame. Nothing this function answers is allowed to be a metabolic tone —
 *  `CellInspectionOverlay.test.ts` walks every branch of it against that. */
export function cellScanFactAccent(
  cell: Cell,
  field: CellInspectionFacet,
  record?: CellSemanticRecord | null,
): string {
  switch (field) {
    case 'lock':
      return scriptIdentityColor(cell.lock_kind, LOCK_COLORS, record?.lock_script);
    case 'asset':
      return scriptIdentityColor(cell.asset_kind, ASSET_COLORS, record?.type_script);
    case 'born':
      return ORANGE;
    // CAPACITY, DATA and STATE are all plain consensus content — what the
    // chain says this output occupies, what it carries, and whether it is
    // still there to carry it.
    //
    // STATE arrived at that default the same way COMMIT arrived at chrome, and
    // for the mirror-image reason. It used to answer `nominal` for a live Cell
    // and `caution` for a spent one, which is a severity ramp spent on the one
    // event this HUD is most certain is not a fault: a Cell being consumed is
    // metabolism, and a chain that stopped spending its outputs would be the
    // emergency. The house already cut a colour for it — `ember` — and this
    // slot cannot take it, because what comes out of this function is a 1px
    // rail, a selected wash, a 3px lamp and a leader line drawn across the
    // stage, and `ember` is documented as never a border. So the FRAME says
    // which kind of fact this is, in the cyan its two siblings wear, and the
    // WORD says which state it is in — see `DECODE.state`, where the metabolic
    // pair lives.
    default:
      return CYAN;
  }
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

/** The keyframe a staged row that is mounted ALREADY LIT comes up through
 *  (`hudTheme.ts`): from the ghost to its own ink. */
export const STAGED_LIGHT_KEYFRAME = HUD_LIGHT_KEYFRAME;

/**
 * What one staged step of the walk does to a row: ink, and only ink. The row
 * is already standing at its final size — this turns it up.
 *
 * ⚠️ A ROW THAT IS KNOWN RESTS AT THE GHOST, as the fact it hangs under does.
 * It rested at 0: the ghost dashes that held its slot while the record was on
 * its way went the frame the record landed, and the slot then stood EMPTY
 * until the walk reached it — measured live at ~1.9 s on a card whose record
 * was in hand at open, ~1.2 s on one whose lookup took 800 ms. Less was shown
 * once the answer was known than while it was not (C-4).
 *
 * ⚠️ …AND A ROW THAT ARRIVES LIT COMES UP FROM THE GHOST. A record that lands
 * after the walk has passed its step mounts its rows already revealed, and a
 * transition has no start state on an element's first paint: they cut in at
 * full ink (measured: every row of a record that took 3 s). So a row that was
 * lit on the frame it mounted plays the light keyframe once, on `reveal`. A
 * row that mounted dark and was lit by the walk never plays it — the
 * transition is its light.
 */
export function stagedInk(revealed: boolean, mountedLit: boolean): CSSProperties {
  const transition = `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`;
  if (!revealed) return { opacity: REVEAL_GHOST_OPACITY, transition };
  return mountedLit
    ? { opacity: 1, transition, animation: `${STAGED_LIGHT_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}` }
    : { opacity: 1, transition };
}

/** A staged row's VALUE: dark until the walk reaches it, inside a row that
 *  rests at the ghost — the fact's own grammar (`CellScanFact`): a ghosted
 *  but readable value reads as a sluggish card, not as a discovery. */
export function stagedValueInk(revealed: boolean): CSSProperties {
  return { opacity: revealed ? 1 : 0, transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}` };
}

/** One leaf's staged ink: whether its step is lit, and whether it was lit on
 *  the frame the leaf first mounted (the late record's case). That second
 *  answer is a memory of the mount, taken once and never moved — a ref, not
 *  state: nothing re-renders for it, and no walking value gets into a card
 *  that renders once per selection by it (`cellScanReveal.test.tsx` counts
 *  this file's states). */
function useStagedInk(revealAt: number): { revealed: boolean; ink: CSSProperties } {
  const revealed = useCellScanStepLit(revealAt);
  const mountedLit = useRef(revealed).current;
  return { revealed, ink: stagedInk(revealed, mountedLit) };
}

function portraitBracket(corner: 'tl' | 'tr' | 'bl' | 'br'): CSSProperties {
  const vertical: CSSProperties = corner[0] === 't'
    ? { top: 0 }
    : { bottom: 0 };
  const horizontal: CSSProperties = corner[1] === 'l'
    ? { left: 0 }
    : { right: 0 };
  const borderWidth = corner === 'tl'
    ? '1px 0 0 1px'
    : corner === 'tr'
      ? '1px 1px 0 0'
      : corner === 'bl'
        ? '0 0 1px 1px'
        : '0 1px 1px 0';
  return {
    position: 'absolute',
    zIndex: 4,
    width: PORTRAIT_BRACKET_PX,
    height: PORTRAIT_BRACKET_PX,
    borderColor: HUD_COLORS.orange,
    borderStyle: 'solid',
    borderWidth,
    opacity: 0.82,
    pointerEvents: 'none',
    ...vertical,
    ...horizontal,
  };
}

export interface CellDetailPanelProps {
  cell: Cell;
  recentLinks?: readonly CellLink[];
  /** Current projection records used to explain exact route-hop identities. */
  routeCellById?: ReadonlyMap<number, Cell>;
  /** Shared scene/HUD model of the selected Cell's real origin transaction. */
  causalLens?: CellCausalLens | null;
  /** Local browser-like path through explicit causal endpoint selections. */
  causalNavigation?: CellCausalNavigationReadout | null;
  tracedWriteSeq?: number | null;
  traceSource?: ConsensusMemoryTraceSource;
  traceReadout?: ConsensusMemoryTraceReadout | null;
  traceResponseRef?: ConsensusMemoryCellResponseRef;
  traceEvidenceFocusSourceId?: number | null;
  traceEvidencePreviewSourceId?: number | null;
  onTraceEvidenceFocusChange?: (sourceId: number | null) => void;
  traceRouteHopFocus?: ConsensusMemoryRouteHopFocus | null;
  onTraceRouteHopFocusChange?: (
    focus: ConsensusMemoryRouteHopFocus | null,
  ) => void;
  traceRouteHopLock?: ConsensusMemoryRouteHopFocus | null;
  onTraceRouteHopLockChange?: (
    focus: ConsensusMemoryRouteHopFocus | null,
  ) => void;
  identityProofBinding?: CellIdentityProofBinding | null;
  onTraceWrite?: (linkSeq: number) => void;
  onIdentityProofRead?: (
    kind: CellIdentityProofKind,
    cellId: number,
    reducedMotion: boolean,
  ) => void;
  /** Owns pointer orbit gestures inside the nested Cell Scan renderer. */
  onScanInteractionChange?: (active: boolean) => void;
  semanticSource?: EnrichmentSourceStatus;
  semanticPhase?: CellSemanticsPhase;
  semanticRecord?: CellSemanticRecord | null;
  semanticMessage?: string | null;
  semanticTransactionPhase?: CellSemanticsPhase;
  semanticTransactionRecord?: TransactionSemanticRecord | null;
  semanticTransactionMessage?: string | null;
  /** Mirrors a selected readout facet into the scene-to-detail connector. */
  onInspectionFieldChange?: (field: CellInspectionFacet | null) => void;
  /** The channel every instrument registers its box in and the frame writer
   *  moves them through. Optional so the review labs can render the dossier
   *  standing still, with no anchor to place it. */
  handles?: CellConstellationHandles;
  /** The identity chain's colour — the register's own frame, matching the
   *  reticle and the leaders the overlay paints from the same reading. */
  accent?: string;
  /** Which instruments this Cell actually opened. The leaders are drawn by the
   *  overlay and there is one per instrument, so the overlay has to be told —
   *  a Cell holding no bytes has no reader and must grow no line to one. */
  onSlotsChange?: (slots: readonly ConstellationSlot[]) => void;
  /** Review labs render the portrait as a self-contained Canvas instead of
   * through the app's main-context inset pass. */
  portraitStandalone?: boolean;
  /**
   * A PHONE's presentation (the plan's T12, D-9), or null/absent for every
   * page that wears rails. On a phone two instruments stand around the Cell,
   * not four: the braid at its compact measure and one reading plate in the
   * register's slot (`analysis`), whose height the stage decides and whose
   * content scrolls inside it — SCAN·02's reader and SCAN·03's trace are not
   * plates there (their content is the reading plate's to page). The measures
   * are the overlay's (`phoneConstellationMeasures`); this panel only hands
   * them to the plates.
   */
  phone?: PhoneConstellationMeasures | null;
  onClose: () => void;
  style?: CSSProperties;
}

const nowPerf = () => (typeof performance !== 'undefined' ? performance.now() : 0);

/** The DATA fact states how big the output data IS, from the exact count the
 *  Cell carries — never from the bounded hex preview beside it, which stops
 *  at 1 KiB and used to turn a 100 KB Cell into `1024 B+`. The preview's
 *  truncation is a fact about our window, and the content memory below is
 *  where that window admits it. */
function formatCellData(dataBytes: number): string {
  return dataBytes > 0 ? formatDataSize(dataBytes) : 'Empty';
}

/** A script's identity as the CELL itself carries it — the code it runs and
 *  the rule that matches it. No index required: this is canonical. */
function scriptCodeReadout(script: ScriptId): string {
  return `${midTruncate(script.code_hash, 12, 9)} · ${script.hash_type.toUpperCase()}`;
}

/** Args, or the honest word for none. `0x` beside a label reads as a bug. */
function scriptArgsReadout(args: string): string {
  const trimmed = args.trim();
  return trimmed === '' || trimmed === '0x' ? 'EMPTY' : midTruncate(trimmed, 14, 10);
}

/** What pressing ARGS copies: the args whole, or nothing for EMPTY — a word is
 *  not a value to take away. */
function scriptArgsCopy(args: string): string | undefined {
  const trimmed = args.trim();
  return trimmed === '' || trimmed === '0x' ? undefined : trimmed;
}

/** The lifecycle word the index attaches to a script, as a chip beside the
 *  CODE row's label — the state belongs to the script it qualifies, not to a
 *  stamp floating at the far edge of the plate. */
function scriptStateChip(script: SemanticScript | null | undefined): ReactNode {
  if (!script || script.deprecated !== true) return undefined;
  // ⭐ ONLY the exception is printed. `ACTIVE` used to ride both CODE rows of
  // nearly every card in the set — two chips saying that nothing is wrong,
  // twice per Cell, on the ordinary case. A chip is a mark that something is
  // WORTH NOTICING; a chip that is always there marks nothing and reads as
  // decoration on the row it qualifies. The absence of a chip is the ordinary
  // condition, stated by not being stated. (The colour half of this argument
  // was settled in round 2 and stands: the pair was `nominal` over `danger`,
  // the whole severity ramp spent on a word an upstream registry attaches to a
  // CODE HASH — and a Cell locked by a superseded script is not a reorg.)
  //
  // DEPRECATED keeps the middle rung of the ramp, which is the one judgement
  // here rather than a deduction: it is the same shape as the DOSSIER's
  // IDENTIFY row two files over, where an upstream identity that agrees is
  // `dim` and one that disagrees is `caution`. A superseded script is worth
  // noticing and is not worth an alarm, which is exactly what the middle of
  // the ramp is for.
  return (
    <span
      data-cell-script-state="deprecated"
      style={{ flex: '0 0 auto', ...plateStateChip(HUD_COLORS.caution) }}
    >
      DEPRECATED
    </span>
  );
}

/** A DAO moment: the block it happened in, and — once the source states the
 *  timestamp — the wall clock a human remembers it by.
 *
 * ⚠️ …unless that block is the Cell's own birth block, which for a DEPOSITED
 *  row it almost always is: a deposit CREATES the Cell, so the register's
 *  COMMIT fact, ORIGIN TX and this row were three prints of one number on one
 *  card. Then the row states the clock alone — which is the half COMMIT does
 *  not carry, and the reason a reader is looking at this row at all — and says
 *  nothing when there is no clock either, because a lone repeated block
 *  number is the redundancy itself. */
function daoMomentReadout(
  facet: SemanticFacet,
  blockKey: string,
  atMsKey: string,
  birthBlock?: number,
): string | null {
  const block = semanticFacetNumber(facet, blockKey);
  if (block === null) return null;
  const atMs = semanticFacetNumber(facet, atMsKey);
  const clock = atMs !== null && atMs > 0 ? formatWallClock(atMs) : null;
  if (block === birthBlock) return clock;
  return clock === null ? formatBlockRef(block) : `${formatBlockRef(block)} · ${clock}`;
}

/** Facet kinds the register spells out one fact to a line. Everything else
 *  keeps the generic one-line summary — and a kind listed here that stayed out
 *  of this set would print twice, once as its own rows and once as the primary
 *  facet's one-liner underneath them. */
const SPELLED_OUT_FACET_KINDS = new Set(['dao', 'collection', 'composition']);

/** A count an index stated about itself, grouped in the house's pinned
 *  locale so a population cannot read differently on two machines. */
function groupCount(value: number): string {
  return value.toLocaleString('en-US');
}

/** What a collection is MADE OF, in as many of its three facts as the index
 *  stated: how many objects are alive, how many wallets hold one, and how much
 *  CKB the whole population has locked up. A fact that never arrived is absent
 *  rather than zero — a collection with no stated population is not a
 *  collection of none. */
function collectionPopulationReadout(
  facet: SemanticFacet | null,
): string | null {
  const parts: string[] = [];
  const live = semanticFacetNumber(facet, 'live_items');
  if (live !== null) parts.push(`${groupCount(live)} LIVE`);
  const holders = semanticFacetNumber(facet, 'holders');
  if (holders !== null) parts.push(`${groupCount(holders)} HOLDERS`);
  // Shannons, and read off the attribute itself: `semanticFacetValue` appends
  // the unit, which would print `109067222027837 shannons` in the one place
  // the house CKB grammar belongs. A figure that will not parse is withheld —
  // the row simply states the facts it does have.
  const capacity = semanticFacetAttribute(facet, 'owned_capacity')?.value;
  if (capacity) {
    try {
      parts.push(formatCkb(BigInt(capacity)));
    } catch {
      // Not a decimal integer: nothing truthful to print, so nothing is.
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The three tiers a collection's census names outright, in the order it names
 *  them. On-chain and pure are not in this list because they do not read as
 *  siblings of it: `agg_onchain` is the index's own field and already counts
 *  the BTC+CKB objects among the pure ones, `agg_pure_ckb` is the subset that
 *  never leaves CKB, and the wire carries no separate BTC figure. So the pure
 *  count is stated INSIDE the on-chain one wherever both arrived, rather than
 *  beside it as if the two could be added up — and both readouts below fold it
 *  the same way. */
const COMPOSITION_MIX_TERMS = [
  ['agg_decentralized', 'DECENTRALIZED'],
  ['agg_centralized', 'CENTRALIZED'],
  ['agg_unknown', 'UNKNOWN'],
] as const;

/** The population's storage mix as a COUNT breakdown, EVERY count the index
 *  stated — the block's provenance, where a reader who wants the whole census
 *  goes. Never a ratio and never a bar: the question a reader has about a
 *  collection is how many of its objects sit in each tier, and a percentage of
 *  a population whose size is stated a row above says nothing the two numbers
 *  do not already. Counts the index never stated are simply not listed; a
 *  count it stated as zero IS a fact and is listed. */
function compositionCountsReadout(
  facet: SemanticFacet | null,
): string | null {
  const count = (key: string) => semanticFacetNumber(facet, key);
  const parts: string[] = [];
  const onchain = count('agg_onchain');
  const pure = count('agg_pure_ckb');
  if (onchain !== null) {
    parts.push(pure !== null
      ? `on-chain ${groupCount(onchain)} (pure ${groupCount(pure)})`
      : `on-chain ${groupCount(onchain)}`);
  } else if (pure !== null) {
    parts.push(`pure ${groupCount(pure)}`);
  }
  for (const [key, word] of COMPOSITION_MIX_TERMS) {
    const value = count(key);
    if (value !== null) parts.push(`${word.toLowerCase()} ${groupCount(value)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The same mix, printed. A tier holding NONE of a collection's objects is a
 *  term that costs a reader a glance and tells them nothing — `unknown 0` on
 *  screen is four characters saying the census is complete, which the four
 *  terms beside it already said. So the visible line omits the empty tiers and
 *  the title keeps them, and the two functions differ in exactly that. */
function compositionMixReadout(facet: SemanticFacet | null): string | null {
  const count = (key: string) => {
    const value = semanticFacetNumber(facet, key);
    return value !== null && value > 0 ? value : null;
  };
  const parts: string[] = [];
  const onchain = count('agg_onchain');
  const pure = count('agg_pure_ckb');
  if (onchain !== null) {
    parts.push(pure !== null
      ? `${groupCount(onchain)} ON-CHAIN (${groupCount(pure)} PURE)`
      : `${groupCount(onchain)} ON-CHAIN`);
  } else if (pure !== null) {
    parts.push(`${groupCount(pure)} PURE`);
  }
  for (const [key, word] of COMPOSITION_MIX_TERMS) {
    const value = count(key);
    if (value !== null) parts.push(`${groupCount(value)} ${word}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The content issues the index's decode worker found in THIS object — a
 *  source it could not read, media dangling off a dead reference — as a chip
 *  on the COMPOSITION heading, in the same grammar the CODE row's lifecycle
 *  word wears. Upstream emits the key only once there is something to count,
 *  so a chip present at all means a number greater than zero, and only a spore
 *  ever carries one: M-NFT publishes no per-item media profile to find issues
 *  in. The attribute keeps its old `storage` spelling — the row it was named
 *  for is gone, but the oracles that read it are not. */
function compositionIssuesChip(issues: string | null): ReactNode {
  if (!issues) return null;
  return (
    <span
      data-cell-storage-issues={issues}
      title={`${issues} content issue${issues === '1' ? '' : 's'} reported by the index.`}
      style={{ flex: '0 0 auto', marginLeft: 'auto', ...plateStateChip(HUD_COLORS.caution) }}
    >
      {`${issues} ISSUES`}
    </span>
  );
}

type ClusterRowProps = {
  row: string;
  accent: string;
  label: string;
  value: string;
  valueColor?: string;
  valueSize?: number;
  title?: string;
  badge?: ReactNode;
  caption?: string;
  /** The walk step this row's ink waits for. Omitted, the row is simply lit:
   *  every row is mounted at final geometry either way. */
  revealAt?: number;
  /** The whole of a value this row prints shortened: pressed, it goes on the
   *  clipboard (B-2) — once the walk has lit the row, never before. */
  copy?: string;
  style?: CSSProperties;
};

/** One line of cluster evidence in the house row grammar: rail, micro label,
 *  value hard against the right edge of the plate's measure. */
function ClusterRow({
  row,
  accent,
  label,
  value,
  valueColor,
  valueSize = HUD_TYPE.label,
  title,
  badge,
  caption,
  revealAt,
  copy,
  style,
}: ClusterRowProps) {
  const { revealed, ink } = useStagedInk(revealAt ?? 0);
  const staged = revealAt !== undefined;
  const inkStyle = staged ? { ...style, ...ink } : style;
  // ⚠️ U-38: NO TITLE THAT REPEATS WHAT THE ROW PRINTS. The row used to hand
  // `title ?? value` on, so every staged evidence row carried a grey bubble
  // saying its own value again. A title is now only what the caller gives —
  // the whole of a value printed shortened, or what it is — and a value
  // printed whole is named only where the measure clips it. A row the walk
  // has not reached copies nothing and names no value of its own.
  const read = !staged || revealed;
  return (
    <PlateReadoutRow
      accent={accent}
      label={label}
      value={staged
        ? <span data-cell-evidence-ink style={stagedValueInk(revealed)}>{value}</span>
        : value}
      text={read ? value : undefined}
      valueColor={valueColor}
      valueSize={valueSize}
      title={title}
      copy={copy === undefined ? undefined : read ? copy : null}
      badge={badge}
      rowAttributes={{ 'data-cell-evidence-row': row }}
      valueAttributes={{ 'data-cell-evidence-value': row }}
      style={inkStyle}
    >
      {caption ? <PlateReadoutCaption>{caption}</PlateReadoutCaption> : null}
    </PlateReadoutRow>
  );
}

/** WHERE a digital object's content physically lives — the durability half of
 *  what it is worth — as one tinted card under the OBJECT row that names it.
 *
 *  It replaces two rows that said the same sentence twice: the collection's
 *  aggregate tier and this object's own. They were never two facts a reader
 *  was comparing — an object measured on its own account IS the answer, and the
 *  population's mix is the answer only when nobody measured this one. The index
 *  already resolves that, and the facet's `state` is the resolution, so this
 *  block reads the headline rather than choosing between two attributes or
 *  recomputing one from the other.
 *
 *  A card rather than a row because the fact outranks its neighbours: ckbadger
 *  states it as a tinted card too, and this is that card in HUD type — the
 *  tier's colour on the leading edge and washed faintly behind the words, so
 *  the durability reads off the shape of the block before a word of it does. */
function CompositionBlock({ tier, mix, issues, title, revealAt }: {
  /** The wire spelling of the headline tier — the block's live oracle. */
  tier: string;
  /** Counts line, empty tiers already omitted, or null when none arrived. */
  mix: string | null;
  issues: string | null;
  title?: string;
  revealAt: number;
}) {
  const { ink } = useStagedInk(revealAt);
  const color = compositionTierColor(tier);
  return (
    <div
      data-cell-composition-block={tier}
      title={title}
      style={{
        minWidth: 0,
        padding: '3px 8px 4px',
        // The rail every evidence row hangs on, twice as thick and in the
        // tier's own colour: this is a card among rows, and the edge is what
        // says so before the type does.
        borderLeft: `2px solid ${rgba(color, PLATE_ROW_RAIL_LIT_ALPHA)}`,
        // A wash, never a fill. The plate under this block is near-opaque by
        // construction and everything inside it tints DOWN onto that ground —
        // a tint heavy enough to read as a surface of its own would lift the
        // block off the plate it belongs to, which is the one thing the plate
        // grammar does not allow.
        background: rgba(color, 0.07),
        ...ink,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
        <span style={{ flex: '0 0 auto', fontFamily: HUD_FONTS.tech, fontSize: HUD_TYPE.micro, letterSpacing: 1.4, color: HUD_COLORS.dim }}>
          COMPOSITION
        </span>
        {compositionIssuesChip(issues)}
      </div>
      <div
        data-cell-composition-tier={tier}
        style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: HUD_TYPE.value, lineHeight: 1.2, color }}
      >
        {compositionTierLabel(tier)}
      </div>
      {mix ? (
        <PlateReadoutCaption style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <span data-cell-composition-counts="true">{mix}</span>
        </PlateReadoutCaption>
      ) : null}
    </div>
  );
}

/** The slot an expected record will fill, holding its height in advance. A
 *  card that grows a row under the reader's eyes is a card that moved while
 *  they were reading it. The first `captions` ghosts wear the second line a
 *  captioned row carries, so the stack measures exactly what the slot
 *  reserved for it. */
function GhostRows({ rows, captions = 0, accent }: {
  rows: number;
  captions?: number;
  accent: string;
}) {
  return (
    <div
      aria-hidden="true"
      data-cell-evidence-ghost={rows}
      style={{ display: 'grid', alignContent: 'start', gap: EVIDENCE_ROW_GAP_PX, minWidth: 0, opacity: REVEAL_GHOST_OPACITY }}
    >
      {Array.from({ length: rows }, (_, index) => {
        const captioned = index < captions;
        return (
          <span
            key={index}
            style={{ display: 'block', height: EVIDENCE_ROW_PX + (captioned ? EVIDENCE_CAPTION_PX : 0), borderLeft: `1px solid ${rgba(accent, PLATE_ROW_RAIL_ALPHA)}` }}
          >
            <span style={{ display: 'block', height: 1, margin: '9px 0 0 9px', background: HUD_COLORS.dim }} />
            {captioned ? (
              <span style={{ display: 'block', width: '46%', height: 1, margin: '7px 0 0 9px', background: HUD_COLORS.dim, opacity: 0.6 }} />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

type CellScanFactProps = RowDecode & {
  field: CellInspectionFacet;
  /** The fact's frame colour, from `cellScanFactAccent` — never defaulted
   *  here. A local fallback is what let COMMIT sit in cyan while the tether it
   *  is supposed to agree with went orange, for as long as nobody opened both
   *  at once. */
  accent: string;
  /** The walk step that lights this fact, 1-based in panel display order. */
  revealAt: number;
  selected: boolean;
  /** Identity-proof carrier state — only STATE / DATA / COMMIT bear one. */
  proof?: { read: boolean };
  onActivate: (field: CellInspectionFacet) => void;
};

const CellScanFact = memo(function CellScanFact({
  field,
  label,
  value,
  color,
  accent,
  revealAt,
  selected,
  proof,
  onActivate,
}: CellScanFactProps) {
  // Each fact watches its own step of the walk and the lock at the end of it,
  // so a tick wakes six buttons at most — and only on the tick that changed
  // one of their two booleans.
  const revealed = useCellScanStepLit(revealAt);
  const interactive = useCellScanClassified();
  // Pointed at, or focused from the keyboard: one state, because they are one
  // question — is the reader ABOUT to press this? React state and inline
  // styles rather than a `:hover` rule, and the reason is mechanical: every
  // property the treatment touches is written inline from this fact's own
  // accent, and an inline style beats a stylesheet rule. (Measured live: the
  // first cut of this WAS a theme rule, and the hovered rail and the resting
  // one came back byte-identical.)
  const [hot, setHot] = useState(false);
  const lit = interactive && hot;
  return (
    <button
      type="button"
      data-cell-detail-field={field}
      data-cell-detail-field-state={selected ? 'focused' : revealed ? 'resolved' : 'scanning'}
      // A fact is a button, and the rail is what says so.
      data-hud-fact-rail={lit ? 'hot' : 'true'}
      aria-pressed={selected}
      disabled={!interactive}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      onClick={() => onActivate(field)}
      style={{
        ...FADING_WASH_HOST,
        minWidth: 0,
        // A register of six two-line facts is a quarter of the column; the
        // slack inside each one bought nothing but height. The fact still
        // outranks the evidence under it — label over value, its own rail —
        // it just stops reserving a row it does not fill.
        minHeight: 36,
        margin: 0,
        padding: '4px 7px 4px 10px',
        border: 0,
        borderLeft: `1px solid ${selected || lit
          ? rgba(accent, PLATE_ROW_RAIL_HOT_ALPHA)
          : rgba(accent, PLATE_ROW_RAIL_ALPHA)}`,
        background: 'transparent',
        boxShadow: selected ? `-3px 0 10px ${rgba(accent, 0.22)}` : undefined,
        color: accent,
        font: 'inherit',
        textAlign: 'left',
        // ONE cursor for a pressable. `crosshair` said AIM on the facts and the
        // route hops while fourteen other controls said PRESS with `pointer` —
        // two grammars for one act, and the aiming one on the surface a reader
        // is least likely to know is a control at all.
        cursor: interactive ? 'pointer' : 'default',
        opacity: revealed ? 1 : REVEAL_GHOST_OPACITY,
        transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}, border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
        pointerEvents: interactive ? 'auto' : 'none',
      }}
    >
      {/* THE ROOMY REGISTER. `PeerLinkCard`'s `PeerScanFact` prints the same
          sentence one rung tighter (micro/label to this one's label/value);
          both are declared in the tracking ledger in `hudTheme.ts`. This card
          is 440px in a single column, so it can afford the larger pair — the
          peer card, at 340px and two facts to a row, cannot. Neither size is
          the "right" one to standardise on. */}
      <span data-hud-fact-label style={{ display: 'block', fontSize: HUD_TYPE.label, letterSpacing: 1.2, color: lit ? HUD_COLORS.ink : HUD_COLORS.dim, transition: `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}` }}>
        {label}
        {proof ? (
          <span
            data-cell-detail-proof-mark={proof.read ? 'read' : 'unread'}
            title={proof.read
              ? 'IDENTITY PROOF · READ'
              : 'IDENTITY PROOF · select to read — all three arm MEMORY TRACE'}
            // Read against unread is said by the MARK — ◆ filled against ◇
            // hollow, gold against `dim` — and the dimming is the third of the
            // three signals rather than the whole of it. At the old 0.68 this
            // glyph was the dimmest thing on the card at 3.08 : 1, which told
            // a reader to skip the one fact the card wants them to go and get.
            style={{ marginLeft: 5, color: proof.read ? HUD_COLORS.goldInk : HUD_COLORS.dim, opacity: proof.read ? 1 : STALE_OPACITY }}
          >
            {proof.read ? '◆' : '◇'}
          </span>
        ) : null}
      </span>
      <span
        // Its title only when the value is cut by its own ellipsis (B-3); a
        // value not yet read has none at all.
        {...titleWhenClipped(revealed ? value : null)}
        // The value itself stays dark until the probe reaches this facet —
        // a ghosted-but-readable value made the reveal read as sluggish UI
        // instead of discovery.
        style={{ display: 'block', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: HUD_TYPE.value, lineHeight: 1.2, color: selected ? accent : color ?? HUD_COLORS.ink, opacity: revealed ? 1 : 0, transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}` }}
      >
        {value}
      </span>
      <span
        aria-hidden="true"
        style={{ position: 'absolute', left: -2, top: 5, width: 3, height: 3, background: revealed ? accent : 'transparent', boxShadow: revealed ? `0 0 6px ${accent}` : undefined }}
      />
      {/* The wash stands and its opacity moves (`FadingWash`): a gradient
          flipped in `background` cannot ease, and this one was declared to. */}
      <FadingWash
        paint={plateRowWashPaint(accent)}
        opacity={selected ? PLATE_ROW_SELECTED_WASH_ALPHA : lit ? PLATE_ROW_HOT_WASH_ALPHA : 0}
      />
    </button>
  );
}, (previous, next) => (
  previous.field === next.field
  && previous.label === next.label
  && previous.value === next.value
  && previous.color === next.color
  && previous.revealAt === next.revealAt
  && previous.selected === next.selected
  && previous.proof?.read === next.proof?.read
  // The handler carries the reduced-motion answer the proof read reports, so
  // it is a value here, not plumbing to be skipped.
  && previous.onActivate === next.onActivate
));

// ——— The leaves the walk wakes ————————————————————————————————————————
// Everything below subscribes to the scan clock on its own account. That is
// the whole point: the card body is rendered once per selection, and a tick
// re-renders only the handful of leaves whose own slice of the walk moved.

/** A block of evidence whose ink waits for a step of the walk. Same div, same
 *  attributes, same place in the grid — it was never anything but opacity. */
function CellScanStagedBlock({ revealAt, attributes, style, children }: {
  revealAt: number;
  attributes?: Record<string, string | undefined>;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { ink } = useStagedInk(revealAt);
  return (
    <div {...attributes} style={{ ...style, ...ink }}>
      {children}
    </div>
  );
}

/** The generic facet row, on the deep-enrichment step. */
function CellScanFacetRow({ facet, accent, revealAt }: {
  facet: SemanticFacet;
  accent: string;
  revealAt: number;
}) {
  const { ink } = useStagedInk(revealAt);
  return <FacetEvidenceRow facet={facet} accent={accent} style={ink} />;
}

/** The walk's own progress, and only while there is a walk. One span of text
 *  is the only thing in the card that has anything new to say every 80ms.
 *
 *  It used to print `LOCKED · A-LATTICE 6/6` in nominal green directly under
 *  the live flag: UI telemetry in the colour of a chain fact, and — once the
 *  walk it reported on was over — permanent decoration in the card's most
 *  valuable corner. The lit facts are that readout. So it says `SCANNING nn%`
 *  in instrument grey and retires on the lock, and the lattice count lives on
 *  as an attribute for anything that needs to watch the walk. */
function CellScanStatusReadout({ landmarks }: { landmarks: number }) {
  const frame = useCellScanFrame();
  return (
    <span
      data-cell-identity-scan-status="true"
      data-cell-scan-lattice={`${Math.min(frame.lit, landmarks)}/${landmarks}`}
      data-cell-scan-classified={frame.classified ? 'true' : 'false'}
      style={{ color: HUD_COLORS.dim, fontSize: HUD_TYPE.micro, letterSpacing: 0.6, whiteSpace: 'nowrap' }}
    >
      {frame.classified ? '' : `SCANNING ${frame.pct}%`}
    </span>
  );
}

/** The sweep itself — the one piece of the reveal that genuinely wants all
 *  12.5 frames a second. It writes its position and the plate's scan state
 *  straight to the DOM (the PULSE hero's idiom), because the alternative is
 *  re-rendering the plate that owns those attributes 30 times a click. React
 *  never re-renders these two nodes, so it never fights the writer for them. */
function CellScanSweep({ plateRef, reduced }: {
  plateRef: { current: HTMLElement | null };
  reduced: boolean;
}) {
  const clock = useCellScanClock();
  const beamRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const write = () => {
      const { pct, classified } = clock.frame;
      const plate = plateRef.current;
      if (plate) {
        plate.dataset.cellularScanState = classified ? 'locked' : 'scanning';
        plate.dataset.cellularScanProgress = String(pct);
      }
      const beam = beamRef.current;
      if (beam) {
        beam.style.transform = `translate3d(${pct}%,0,0)`;
        beam.style.opacity = classified ? '0.18' : '0.7';
        if (classified) beam.style.willChange = '';
      }
    };
    write();
    return clock.subscribe(write);
  }, [clock, plateRef]);
  return (
    <span
      ref={beamRef}
      aria-hidden="true"
      data-cellular-scan-beam
      style={{ position: 'absolute', zIndex: 2, left: 0, top: 0, bottom: 0, width: '100%', transform: 'translate3d(0%,0,0)', opacity: 0.7, transition: reduced ? undefined : `transform ${SCAN_TICK_MS}ms ${HUD_MOTION.instrumentEase}, opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`, pointerEvents: 'none', willChange: reduced ? undefined : 'transform, opacity' }}
    >
      {/* The beam is the plate's own instrument light sweeping the specimen,
          so it is drawn in the plate's colour rather than a fixed cyan. */}
      <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1, background: `linear-gradient(180deg,transparent,${CELL_CARD_ACCENT},transparent)`, boxShadow: `0 0 12px ${CELL_CARD_ACCENT}` }} />
    </span>
  );
}

/** The ambient specimen sweep. It is live instrumentation DURING the probe
 *  walk; once the specimen is classified it retires (D-6) rather than looping
 *  forever, so the card's `filter` surface stops being damaged every frame.
 *  Reduced motion keeps its prior static, animation-free rendering. */
function CellSpecimenSweep({ reduced }: { reduced: boolean }) {
  const classified = useCellScanClassified();
  // Once classified the sweep stops looping, releases will-change and fades out
  // (opacity is ink the reveal is free to change; the element stays mounted with
  // stable geometry — the card never adds or drops a node while it reveals). A
  // stopped-but-visible sweep would strand a static line, since its keyframes
  // fade to nothing only at a cycle's ends, so retirement is a fade not a freeze.
  const animate = !reduced && !classified;
  return (
    <span
      aria-hidden="true"
      data-cell-specimen-scan-light
      style={{ position: 'absolute', zIndex: 2, left: 5, right: 5, top: '9%', height: '82%', opacity: classified && !reduced ? 0 : 0.8, animation: animate ? `cknerv-cell-specimen-sweep ${HUD_MOTION.hold}ms ${HUD_MOTION.instrumentEase} infinite` : undefined, pointerEvents: 'none', willChange: animate ? 'transform, opacity' : undefined }}
    >
      <span style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1, background: `linear-gradient(90deg,transparent,${rgba(CELL_CARD_ACCENT, 0.85)},${rgba(HUD_COLORS.orange, 0.46)},transparent)`, boxShadow: `0 0 9px ${rgba(CELL_CARD_ACCENT, 0.7)}` }} />
    </span>
  );
}

/** The byte budget joins on the enrichment-context step. */
function CellScanByteBudget({ capacityShannons, knowledge, dataTruncated, revealAt }: {
  capacityShannons: number;
  knowledge: CellSemanticRecord['common_knowledge'] | null;
  dataTruncated: boolean;
  revealAt: number;
}) {
  const revealed = useCellScanStepLit(revealAt);
  return (
    <CellByteBudget
      capacityShannons={capacityShannons}
      knowledge={knowledge}
      dataTruncated={dataTruncated}
      reveal={revealed ? 1 : 0}
    />
  );
}

type CellScanContentMemoryProps = {
  dataHex: string;
  source?: EnrichmentSourceStatus;
  phase?: CellSemanticsPhase;
  record?: CellSemanticRecord | null;
  message?: string | null;
  pending: boolean;
  /** Which decoded segment the reader is standing on, and how to move it.
   *  Passed straight through: the rows are the window's, the LINK between a
   *  row and the bytes under it is the card's — even now that the two are one
   *  column, because a pressed row is keyed to the Cell and outlives the
   *  reader's own scroll. */
  focusedSegment: number | null;
  onSegmentFocus: (index: number) => void;
};

/** THE READING, on the walk's clock.
 *
 *  Content memory decodes THROUGH the walk rather than at a step of it, so it
 *  is one of the two leaves that ride the clock the whole way down. It is built
 *  by this card's render and handed to `CellDataReader` as its `reading` slot
 *  (2026-09-08), which is why it is still a leaf of the CARD and not something
 *  the reader assembles: every input it takes — the source, the phase, the
 *  record, the pressed row — is the card's, and a reader that took all of it to
 *  hand it straight back would be a second place the wiring is written down.
 *  Being a leaf is what keeps this body off the clock: it subscribes, the card
 *  does not. */
function CellScanContentMemory(props: CellScanContentMemoryProps) {
  const progress = useCellScanMemoryProgress();
  return (
    <CellContentMemory
      {...props}
      reveal={clampUnit(progress / CONTENT_DECODED_AT)}
    />
  );
}

/**
 * CKBYTES' plate, and the one thing inside it that waits: the bytes.
 *
 * The section is mounted for every Cell that holds bytes, from the first frame,
 * at the height the analysis plate beside it leaves — so the reveal has nothing
 * to grow. What it no longer does is ghost ITSELF. The frame and the CKBYTES
 * header are drawn lit from frame zero, the way the analysis plate's masthead
 * beside them is: a plate that draws itself is not evidence about the Cell, and
 * a module tag a reader has to wait for is a card that reads as half-arrived.
 *
 * What waits is inside. The reading took the band under that header
 * (2026-09-08) and stages on its own clock in there — the kind, then the fields
 * — and the DUMP and its foot line light together at `CONTENT_DECODED_AT`, the
 * instant the reading finishes decoding, because the rows above them NAME these
 * bytes: a dump lit before the line that says what its bytes mean would be read
 * as noise. So the stage this section used to carry is one wrapper INSIDE the
 * reader, around the dump and the foot line, and it is that wrapper that
 * carries `data-cell-data-reader-reveal-state` now — the attribute names the
 * element that actually stages.
 *
 * The boolean gets down there as a RENDER PROP, and the cost is worth naming.
 * The subscription stays in this leaf rather than in the card body, for the
 * reason every other leaf's does — the body renders once per selection, and a
 * clock read from inside it would drag the whole dossier through the walk's
 * 12.5 ticks a second. A `ReactNode` child was rebuilt by that body and so was
 * the same element object across a tick, which let React bail out of the dump
 * on identity; a function child gives that up and rebuilds the reader whenever
 * THIS leaf renders. It renders twice a walk: `useCellScanSelector` hands
 * `useSyncExternalStore` a BOOLEAN, and a snapshot that reads `false` for two
 * hundred ticks and then `true` wakes its subscriber exactly once. The dump is
 * reconciled at the instant it lights and sleeps through every other tick.
 */
function CellScanReaderPlate({ readingPx, children }: {
  /** The height the panel handed the dump for the reading standing over it, so
   *  a test can read the number the row arithmetic actually spent. jsdom lays
   *  nothing out, so the band itself can never be measured there — the stamp
   *  is the only place the sum is observable. */
  readingPx: number;
  children: (revealed: boolean) => ReactNode;
}) {
  const revealed = useCellScanSelector(
    (frame) => frame.memoryProgress >= CONTENT_DECODED_AT,
  );
  return (
    <section
      aria-label="CKBytes reader"
      data-cell-inspection-satellite="reader"
      data-cell-detail-size="content"
      data-cell-data-reader-placement="apart"
      data-cell-data-reader-reading-px={readingPx}
      // No plate of its own any more, and no `alignSelf` either: the reader is
      // an instrument standing apart, its own height is what it costs, and the
      // frame around it belongs to `ConstellationPanel`. "As tall as the plate
      // beside it" was the whole source of the 249 px of bordered emptiness a
      // one-row payload used to draw under its foot line.
      style={{ position: 'relative', minWidth: 0, padding: '8px 10px 10px 12px' }}
    >
      {children(revealed)}
    </section>
  );
}

/** ORIGIN: the lens ramps with the walk, the block around it resolves at 76%. */
function CellScanCausalBlock({ lens, navigation, transaction, consumed, attributes }: {
  lens: CellCausalLens;
  navigation: CellCausalNavigationReadout | null;
  transaction: TransactionSemanticRecord | null;
  consumed: CellSemanticRecord['consumed'] | null;
  attributes: Record<string, string | undefined>;
}) {
  const progress = useCellScanMemoryProgress();
  const revealed = progress >= CAUSAL_REVEALED_AT;
  return (
    <div
      data-consensus-memory-reveal="causal"
      data-consensus-memory-reveal-state={revealed ? 'resolved' : 'scanning'}
      {...attributes}
      {...revealStageAttributes(revealed)}
      // Mounted at full height from the first frame: the walk turns
      // its ink up, it never pushes the footer down.
      style={{ display: 'block', ...revealStageStyle(revealed) }}
    >
      <CellCausalLensReadout
        lens={lens}
        reveal={progress}
        navigation={navigation}
        transaction={transaction}
        consumed={consumed}
        compact
        summary
      />
    </div>
  );
}

/** The MEMORY TRACE affordance arms at 90% of the walk and turns clickable
 *  when the lattice locks — two booleans, and nothing that ticks. */
function CellScanTraceBlock({
  observed,
  onTraceWrite,
  traceSource,
  traceSelected,
  traceStage,
  traceStateReadout,
  identityProofComplete,
}: {
  observed: CellWriteEvidence;
  onTraceWrite?: (linkSeq: number) => void;
  traceSource: ConsensusMemoryTraceSource;
  traceSelected: boolean;
  traceStage: string | undefined;
  traceStateReadout: string;
  identityProofComplete: boolean;
}) {
  const revealed = useCellScanSelector(
    (frame) => frame.memoryProgress >= TRACE_REVEALED_AT,
  );
  const classified = useCellScanClassified();
  const recallEnabled = classified && identityProofComplete;
  // MEMORY TRACE is a row that does something, and it sat mute under the
  // pointer beside six facts that answer one (report B, B-5). It wears their
  // treatment in the footer's violet: a rail at the row rung, full under a
  // hand or while the recall stands, and the standing wash at its two weights.
  const [hot, hand] = useRowHot();
  const traceLit = recallEnabled && (traceSelected || hot);
  return (
    <div
      // The rule over this affordance was cyan at 0.09 — below the alpha this
      // file's own zone-break comment calls no rule at all, and in the
      // consensus plane's colour inside a footer that is violet. It is the
      // footer's ink at the house rule rung now, and it reads at very nearly
      // the weight it did: violet carries about half the light cyan does.
      data-consensus-memory-reveal="trace"
      data-consensus-memory-reveal-state={revealed ? 'resolved' : 'scanning'}
      {...revealStageAttributes(revealed)}
      style={{ display: 'block', marginTop: 4, paddingTop: 2, borderTop: `1px solid ${rgba(VIOLET, 0.16)}`, ...revealStageStyle(revealed) }}
    >
      {onTraceWrite ? (
        <button
          type="button"
          aria-label={traceSelected ? 'exit causal recall' : 'recall causal path'}
          data-write-observed="true"
          data-trace-available="true"
          data-trace-source={traceSource}
          data-trace-selected={traceSelected ? 'true' : 'false'}
          data-trace-state={traceSelected ? 'active' : 'ready'}
          data-trace-stage={traceSelected ? traceStage ?? 'planning' : 'ready'}
          title={observed.txHash}
          onClick={() => onTraceWrite(observed.seq)}
          {...hand}
          disabled={!recallEnabled}
          style={{
            ...FADING_WASH_HOST,
            display: 'grid', gridTemplateColumns: 'auto 1fr', alignItems: 'baseline', gap: '2px 8px', width: '100%', margin: 0, padding: '3px 2px',
            border: 0,
            borderLeft: `1px solid ${rgba(VIOLET, traceLit ? PLATE_ROW_RAIL_HOT_ALPHA : PLATE_ROW_RAIL_ALPHA)}`,
            background: 'transparent',
            fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.label, letterSpacing: 0.35, color: traceSelected ? HUD_COLORS.memoryInk : ORANGE, textShadow: `0 0 6px ${traceSelected ? VIOLET : ORANGE}55`, whiteSpace: 'nowrap', cursor: recallEnabled ? 'pointer' : 'default', textAlign: 'left', opacity: recallEnabled ? 1 : STALE_OPACITY,
            transition: `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
          }}
        >
          <span>MEMORY TRACE</span>
          {/* The shape of the write and how far the recall has got — and NOT
              the block it landed in. That block is the COMMIT fact in the
              register above and ORIGIN TX's own subject; a dossier that
              printed it here as well said one number three times in six
              rows. */}
          <span style={{ marginLeft: 'auto', color: HUD_COLORS.goldInk }}>
            {observed.inputCount}→{observed.outputCount} · {traceStateReadout}
          </span>
          <PlateReadoutCaption style={{ gridColumn: '1 / -1', whiteSpace: 'normal' }}>
            {recallEnabled ? TRACE_CAPTION_RECALL : TRACE_CAPTION_UNARMED}
          </PlateReadoutCaption>
          <FadingWash paint={plateRowWashPaint(VIOLET)} opacity={plateRowWashOpacity(traceSelected, recallEnabled && hot)} />
        </button>
      ) : (
        <div
          data-write-observed="true"
          title={observed.txHash}
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.label, letterSpacing: 0.35, color: ORANGE, textShadow: `0 0 6px ${ORANGE}55`, whiteSpace: 'nowrap' }}
        >
          <span>MEMORY TRACE</span>
          <span style={{ marginLeft: 'auto', color: HUD_COLORS.goldInk }}>
            {observed.inputCount}→{observed.outputCount}
          </span>
          <PlateReadoutCaption style={{ flexBasis: '100%', whiteSpace: 'normal' }}>
            {TRACE_CAPTION}
          </PlateReadoutCaption>
        </div>
      )}
    </div>
  );
}

// ——— A phone's reading plate (T13) ——————————————————————————————————————
// The register re-edited as pages (`cellReadingPages`): the helpers below word
// the few readings the desktop prints inside components a phone page does not
// mount — the trace's ledger, a facet's title — in the same words.

/** The bytes' stage, as a leaf: the dump on a phone's BYTES page lights when
 *  the reading has decoded, as the card's reader does, and the subscription
 *  stays out of the dossier's body. */
function CellScanBytesLit({ children }: { children: (revealed: boolean) => ReactNode }) {
  const revealed = useCellScanSelector(
    (frame) => frame.memoryProgress >= CONTENT_DECODED_AT,
  );
  return <>{children(revealed)}</>;
}

/** An evidence source's own colour, as the hex the plate grammar reads. */
function evidenceAccent(evidenceIndex: number): string {
  return `#${consensusMemoryEvidenceColor(evidenceIndex)
    .map((channel) => Math.round(Math.max(0, Math.min(1, channel)) * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** How long a route took, in the ledger's words. */
function readingRouteDuration(durationMs: number): string {
  const clamped = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  return clamped < 1_000
    ? `${Math.round(clamped)} MS`
    : `${(clamped / 1_000).toFixed(2)} S`;
}

/** A facet the register has no block for, titled as its evidence row is. */
function readingFacetTitle(facet: SemanticFacet): string {
  const kind = facet.kind.replaceAll('_', ' ');
  return (facet.namespace === 'cell_data' ? `DATA · ${kind}` : kind).toUpperCase();
}

/** What arms MEMORY TRACE, said where a phone reads it: the three facts are
 *  on FACTS, one tag away, and a finger taps rather than selects. */
const READING_TRACE_UNARMED = 'READ WHERE · DATA · COMMIT';
const READING_TRACE_ARMED = 'TAP TO REPLAY';
const READING_TRACE_EXIT = 'TAP TO EXIT';

function CellDetailPanel({
  cell,
  recentLinks = EMPTY_RECENT_LINKS,
  routeCellById,
  causalLens = null,
  causalNavigation = null,
  tracedWriteSeq = null,
  traceSource = 'none',
  traceReadout = null,
  traceResponseRef,
  traceEvidenceFocusSourceId = null,
  traceEvidencePreviewSourceId = null,
  onTraceEvidenceFocusChange,
  traceRouteHopFocus = null,
  onTraceRouteHopFocusChange,
  traceRouteHopLock = null,
  onTraceRouteHopLockChange,
  identityProofBinding = null,
  onTraceWrite,
  onIdentityProofRead,
  onScanInteractionChange,
  semanticSource,
  semanticPhase,
  semanticRecord,
  semanticMessage,
  semanticTransactionPhase,
  semanticTransactionRecord,
  semanticTransactionMessage,
  onInspectionFieldChange,
  handles,
  accent = CELL_CARD_ACCENT,
  onSlotsChange,
  portraitStandalone = false,
  phone = null,
  style,
}: CellDetailPanelProps) {
  const reduced = useReducedMotion();
  const live = cell.death_at_ms === null;
  const semanticValidation = useMemo(
    () => validateCellSemanticRecordForMorphology({
      cell,
      record: semanticRecord,
      source: semanticSource,
      phase: semanticPhase,
    }),
    [cell, semanticPhase, semanticRecord, semanticSource],
  );
  const semanticProofUnavailable = semanticValidation.status === 'inactive'
    && semanticValidation.message !== null;
  const semanticIdentityMismatch = semanticValidation.status === 'mismatch';
  const presentedSemanticPhase = semanticIdentityMismatch
    ? 'error'
    : semanticProofUnavailable ? 'waiting' : semanticPhase;
  const presentedSemanticRecord = semanticIdentityMismatch || semanticProofUnavailable
    ? null
    : semanticRecord;
  const presentedSemanticMessage = semanticValidation.message ?? semanticMessage;
  // A record is on its way: hold the rows it will fill at their final height
  // so the arrival replaces ghosts instead of pushing the card down. When it
  // resolves — record, absence or failure — the reservation drops ONCE.
  //
  // It is settled HERE, beside the record it is about, rather than down among
  // the clusters that ghost on it, because the READING's height is one of the
  // things it decides and that number is spent before the reader renders: the
  // dump's row count is arithmetic in this body (`readingLayout` below), not a
  // measurement taken from the band.
  const enrichmentPending = Boolean(semanticSource)
    && !presentedSemanticRecord
    && (semanticPhase === 'loading' || semanticPhase === 'waiting');
  // The origin-transaction record is looked up by tx hash and may still be the
  // answer to the PREVIOUS selection. A fee printed under the wrong Cell is
  // not a slower fact, it is a false one — so it counts only when the record
  // names this Cell's own creating transaction.
  const originTransaction = useMemo(() => {
    if (!semanticTransactionRecord) return null;
    return semanticTransactionRecord.tx_hash.toLowerCase()
      === cell.out_point.tx_hash.toLowerCase()
      ? semanticTransactionRecord
      : null;
  }, [cell.out_point.tx_hash, semanticTransactionRecord]);
  const enhancedDetail = Boolean(semanticSource && semanticPhase);
  const order = CONSENSUS_BRAID_FIELDS;
  // The walk's start, not its state: the clock owns the walking, and the card
  // only has to know which instant this selection began at. Reading the
  // performance clock here is the same thing a `useState` initialiser did —
  // one epoch per Cell, taken the moment that Cell became the subject.
  const scanEpochRef = useRef<{
    cellId: number;
    reduced: boolean;
    epochMs: number;
  } | null>(null);
  const scanClockRef = useRef<ReturnType<typeof createCellScanClock> | null>(
    null,
  );
  if (scanClockRef.current === null) {
    scanClockRef.current = createCellScanClock();
  }
  const scanClock = scanClockRef.current;
  if (
    scanEpochRef.current === null
    || scanEpochRef.current.cellId !== cell.id
    || scanEpochRef.current.reduced !== reduced
  ) {
    scanEpochRef.current = { cellId: cell.id, reduced, epochMs: nowPerf() };
    // Primed here, walked from the effect below: this render is what carries
    // the first frame down to the leaves, so a new subject's card is painted
    // scanning from zero instead of wearing the last one's finished lattice
    // until the first tick.
    scanClock.prime(scanEpochRef.current.epochMs, order.length, reduced);
  }
  const scanEpochMs = scanEpochRef.current.epochMs;
  const analysisPlateRef = useRef<HTMLElement | null>(null);
  const [selectedFieldState, setSelectedFieldState] = useState<{
    cellId: number;
    field: CellInspectionFacet | null;
  }>(() => ({ cellId: cell.id, field: null }));
  const selectedField = selectedFieldState.cellId === cell.id
    ? selectedFieldState.field
    : null;

  // ——— CKBYTES · SCAN·02 —————————————————————————————————————————————————
  //
  // The reader is a ZONE of this card now, not a satellite that opens: the
  // user's direction of 2026-09-05 was 「hex reader 应该总是展示」, so there is
  // no open/closed state left to keep. What IS kept is where the reader is
  // POINTING — the decoded segment a row of the reading over the dump sent it
  // to — and that is a click, exactly like the selected inspection facet one
  // state above, and never the walk. (The reading moved INTO the zone on
  // 2026-09-08; the state is still the card's, because a reader keyed to the
  // Cell must not carry a pressed row across a change of subject.)
  //
  // Three fields, and each earns its place:
  //
  //   `cellId`, for the reason the facet selection carries one. A card handed
  //   a new subject is pointing at nothing by construction, with no effect to
  //   reset and therefore no frame in which the old Cell's segment is pressed
  //   over the new Cell's bytes.
  //
  //   `index`, into the presented record's own segment list — the same list
  //   the reading draws its rows from and the dump colours its bytes by, so
  //   the two cannot mean different segments by the same number.
  //
  //   `nonce`, because this is a GESTURE and not a value. Clicking the same
  //   row twice has to scroll back to it twice; an effect keyed on the range
  //   would fire once and never again (§4's trap).
  const [segmentFocus, setSegmentFocus] = useState<{
    cellId: number;
    index: number;
    nonce: number;
  } | null>(null);
  const focusedSegment = segmentFocus?.cellId === cell.id
    ? segmentFocus.index
    : null;
  const focusSegment = useCallback((index: number) => {
    setSegmentFocus((current) => ({
      cellId: cell.id,
      index,
      nonce: (current?.nonce ?? 0) + 1,
    }));
  }, [cell.id]);
  // The reader's own gesture outranks the row's: a byte click or a key move
  // in the dump means the reader is no longer standing where the reading's row
  // put it, and the row unpresses.
  const releaseSegmentFocus = useCallback((segment: number | null) => {
    if (segment === null) setSegmentFocus(null);
  }, []);
  // The prefix the browser is already holding, as the reader wants it.
  //
  // MEMOISED, and the memo is load-bearing rather than tidy: `Uint8Array.from`
  // returns a new array on every call, the hook takes `held` as an effect
  // dependency, and an un-memoised conversion would therefore hand it a new
  // identity on every render of this card — which the scan clock ticks 12.5
  // times a second. The request would be aborted and re-issued on each of
  // them, for as long as the card was open — which is now every card with a
  // byte in it.
  const readerHeldPrefix = useMemo(
    () => Uint8Array.from(
      deriveCellContentMemory(cell.data_hex, presentedSemanticRecord?.content)
        .bytes,
    ),
    [cell.data_hex, presentedSemanticRecord?.content],
  );
  // Whether this card has a reader at all, and it is the CHAIN's count that
  // decides — never `data_hex !== '0x'` (§4's first trap). A clipped prefix is
  // still bytes, and an invalid prefix over a positive `data_bytes` is a
  // reader whose held run is empty and whose fetch fills it. A Cell that holds
  // nothing gets NO plate (R2-2): the DATA fact above already reads `Empty`,
  // and a 408 px window saying so a second time is the card restating an
  // absence in a frame.
  const hasBytes = cell.data_bytes > 0;
  const outputData = useCellOutputData({
    outPoint: cell.out_point,
    // The reader is always mounted, so this gate is no longer "is it open" but
    // "does the Cell hold anything to read". The hook's own comparison
    // (`held.length < totalBytes`) is what still keeps ten thousand of the
    // staged Cells off the network entirely.
    enabled: hasBytes,
    held: readerHeldPrefix,
    // `data_bytes` is the chain's own count, and `data_hex` is a window onto
    // it: every row the reader draws is derived from THIS number.
    totalBytes: cell.data_bytes,
  });
  // How tall the reader is, which is the one thing about this zone that has to
  // be MEASURED.
  //
  // The user's ruling of 2026-09-05: CKBYTES stands under the 280 px CELL SCAN
  // square and its bottom is the analysis plate's bottom. The plate's height is
  // the record it received — a full spore dossier's is ~910 px and a bare
  // CKB-only card's is a third of that — so the rows are the plate's remainder
  // after the square, the seam over the reader, and the reader's own chrome,
  // and never a constant.
  //
  // That measurement is a second `useState` in this body. It is admitted for
  // the same reason `segmentFocus` is: it is moved by the browser reporting a
  // layout, never by the scan clock's tick, so the body still renders once per
  // selection plus once per genuine change of the plate's height.
  // `useCanvasClientRect` is the precedent — a ResizeObserver plus a window
  // `resize`, cached outside the frame loop — and the rounding guard is what
  // keeps a sub-pixel reflow from re-rendering the card. In jsdom, where
  // nothing is laid out and the observer stub never fires, this stays 0 and
  // the row count falls back to its declared number.
  const [plateHeightPx, setPlateHeightPx] = useState(0);
  useEffect(() => {
    const plate = analysisPlateRef.current;
    if (!plate) return undefined;
    const measure = () => {
      const height = Math.round(plate.getBoundingClientRect().height);
      setPlateHeightPx((previous) => (previous === height ? previous : height));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(measure);
    observer?.observe(plate);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [cell.id]);
  // THE READING's height, and this is the frame it has to be known in.
  //
  // The window stands in CKBYTES now (2026-09-08), in the band between the
  // header and the dump, so the room the plate leaves the reader is shared: the
  // reading takes its band and the DUMP divides the remainder into 13.5 px
  // rows. That division happens HERE, one render before the band exists to be
  // measured, so the height is a pure function of the record — the reader's
  // standing law, that the numbers a virtualiser needs are handed in and never
  // read back from layout. `cellContentReadingLayout` is the SAME gate the
  // window itself applies (there is no second statement of "is there a
  // reading"), and it answers 0 for the ~98 % of Cells no index answered for,
  // which is why the chrome term below can add it unconditionally.
  //
  // MEMOISED for the reason `readerHeldPrefix` above is: the layout decodes the
  // held prefix a second time, and this body re-renders on a segment click and
  // on every genuine change of the plate's height.
  //
  // ⚠️ D-7, and it is a bargain rather than a bug: a record that lands AFTER
  // the dump has lit settles the reading from its reservation to its real rows,
  // and the dump's top moves once. That is the same trade the provenance footer
  // has always made with a late arrival, and the alternative — holding 152 px
  // of nothing for the whole life of a card the index will never answer for —
  // costs every card to spare one.
  const readingLayout = useMemo(
    () => cellContentReadingLayout({
      dataHex: cell.data_hex,
      source: semanticSource,
      phase: presentedSemanticPhase,
      record: presentedSemanticRecord,
      pending: enrichmentPending,
    }),
    [
      cell.data_hex,
      enrichmentPending,
      presentedSemanticPhase,
      presentedSemanticRecord,
      semanticSource,
    ],
  );
  // How much dump is worth mounting a virtualiser for, now that the reader has
  // no plate to be as tall as.
  //
  // It used to be the analysis plate's own remainder — `readerRowsUnderScan`,
  // the height the register left over after the specimen square and the reading
  // — and that arithmetic is exactly the shared height the instruments came
  // apart to be rid of. What replaces it is the module's own documented default,
  // and it is self-limiting on the smallest stage this runs on: 24 rows is
  // 324 px of dump, and 324 plus this instrument's chrome (a head, a padding, a
  // CKBYTES header, the tallest reading the index emits and a foot line) is
  // 570 — the band an 11" iPad in landscape Safari leaves. Past that the walk
  // caps the panel and the panel scrolls, which is the one honest answer to a
  // payload larger than any screen.
  //
  // The BOX inside it still ends at the payload (`readerBoxRows`, the user's
  // D-7 ruling): a sixteen-byte Cell draws two rows in a two-row frame, not one
  // row in a twenty-four-row one.
  const readerRows = READER_VISIBLE_ROWS;
  // The record's own segments, and only a validated record's: the reader
  // colours bytes by them and names the one under the pointer, so a record
  // this card has already refused to present may not label a byte in it.
  const readerSegments = presentedSemanticRecord?.content?.deterministic
    ?.segments ?? EMPTY_CONTENT_SEGMENTS;
  // Where a click on a segment row sends the reader. Read from the SAME list
  // the rows are drawn from, so a stale index — a record that arrived while a
  // row was pressed — points at nothing rather than at the wrong bytes.
  const focusedSegmentRange = focusedSegment === null
    ? null
    : readerSegments[focusedSegment] ?? null;
  const readerFocus = focusedSegmentRange === null || segmentFocus === null
    ? null
    : {
      start: focusedSegmentRange.start_byte,
      end: focusedSegmentRange.end_byte,
      segment: focusedSegment,
      nonce: segmentFocus.nonce,
    };

  const identity = useMemo(
    () => deriveCellConsensusIdentity(cell, recentLinks),
    [cell, recentLinks],
  );
  const traceSelected = identity.observedWrite?.seq === tracedWriteSeq;
  const showTracePlate = Boolean(traceSelected && traceReadout);
  const selectedIdentityProofBinding = identityProofBinding?.cellId === cell.id
    ? identityProofBinding
    : null;
  const identityProofComplete = cellIdentityProofBindingComplete(
    selectedIdentityProofBinding,
  );
  const identityProofCount =
    selectedIdentityProofBinding?.resolvedKinds.length ?? 0;
  const handlePortraitIdentityProofRead = useCallback((
    kind: CellIdentityProofKind,
  ) => {
    onIdentityProofRead?.(kind, cell.id, reduced);
  }, [cell.id, onIdentityProofRead, reduced]);
  const inspectedCellById = useMemo<CellById>(() => {
    if (routeCellById?.get(cell.id) === cell) return routeCellById;
    // Overlay, not clone: display residents miss the canonical map (or hold
    // a stale record there), and cloning ~12K entries on every churned block
    // while the panel is open was the panel's dominant render cost.
    return {
      get: (id) => (id === cell.id ? cell : routeCellById?.get(id)),
    };
  }, [cell, routeCellById]);
  const resolvedCausalLens = useMemo(
    () => causalLens ?? deriveCellCausalLens(
      cell,
      recentLinks,
      inspectedCellById,
    ),
    [causalLens, cell, inspectedCellById, recentLinks],
  );
  const agreementTarget = useMemo(
    () => consensusBraidAgreementTarget(cell),
    [cell],
  );

  useEffect(() => {
    onInspectionFieldChange?.(selectedField);
  }, [onInspectionFieldChange, selectedField]);

  // Enriched semantics join the same reveal timeline as the six identity
  // facts — two extra steps after the lattice locks, so nothing deep is lit
  // while something shallow still reads as undiscovered.
  const revealSteps = order.length + (enhancedDetail ? 2 : 0);
  // Where the identity facts end and enrichment begins, in walk steps. Every
  // gate in the card is one of these numbers, so a stage can never disagree
  // with the fact above it about which step it belongs to.
  const semanticsRevealAt = (stage: number) => order.length + stage;

  // Start the walk when the subject changes (the epoch is what says it did,
  // reduced motion included); move only its END when late enrichment adds its
  // two steps. Splitting those is what stops a record arriving mid-walk from
  // resetting the epoch and replaying a lattice the reader already watched
  // light.
  useEffect(() => {
    scanClock.run();
    return () => scanClock.stop();
  }, [scanClock, scanEpochMs]);
  useEffect(() => {
    scanClock.setSteps(revealSteps);
  }, [revealSteps, scanClock]);

  // Four of the six print their reading in their own frame colour, so they say
  // it once, through `cellScanFactAccent`. CAPACITY and COMMIT are the two that
  // do not: bytes and a block height are house facts, and body ink is what a
  // house fact reads in — see the note on that function.
  const factAccent = (field: CellInspectionFacet): string => (
    cellScanFactAccent(cell, field, presentedSemanticRecord)
  );
  const DECODE: Record<CellInspectionFacet, RowDecode> = {
    capacity: { label: 'CAPACITY', value: formatCkb(cell.capacity) },
    asset: {
      label: 'ASSET',
      value: formatScriptIdentity(
        formatAssetKind(cell.asset_kind),
        presentedSemanticRecord?.type_script,
      ),
      color: factAccent('asset'),
    },
    lock: {
      label: 'LOCK',
      value: formatScriptIdentity(
        formatLockKind(cell.lock_kind),
        presentedSemanticRecord?.lock_script,
      ),
      color: factAccent('lock'),
    },
    // Content, not condition: what a Cell carries is knowledge, and knowledge
    // is cyan here — the same cyan the DATA byte segment and the open-DATA
    // card frame wear. It used to be nominal green, which said "healthy"
    // about a byte count that cannot be healthy or otherwise.
    data: {
      label: 'DATA',
      value: formatCellData(cell.data_bytes),
      color: factAccent('data'),
    },
    // WHERE, not STATE — the user's D-6 ruling of 2026-09-05, and the fact
    // finally wears the name of what it does. Pressing it runs the OUTPOINT
    // locator read (`activateField` maps this fact to the `address` proof, and
    // MEMORY TRACE arms on WHERE · WHAT · WHEN), so a fact labelled STATE was
    // the only one on the card whose label named its VALUE instead of its
    // subject. Its value is still the state word, and the masthead's lamp no
    // longer says it: two prints of `LIVE` in one column were the last
    // duplication the declutter rounds left open.
    //
    // The one reading on this card that does NOT take its fact's frame colour
    // by way of `factAccent`, because the two answers are on two layers. SPENT
    // is `ember` — the tone the CELL MESH panel counts deaths in and the tone
    // the galaxy withers a consumed body toward, so the three surfaces that
    // name this event finally name it once. It used to be `caution`, which
    // said an ordinary block of spent outputs was a degraded state.
    state: {
      label: 'WHERE',
      value: live ? 'LIVE' : 'SPENT',
      color: live ? HUD_COLORS.nominal : HUD_COLORS.ember,
    },
    born: { label: 'COMMIT', value: formatBlockRef(cell.birth_block) },
  };
  // One handler for all six facts, carried by identity: the facts are memoized
  // and no longer take a per-frame prop, so this callback is the ONLY thing
  // that can tell them the reduced-motion answer they report changed.
  const activateField = useCallback((field: CellInspectionFacet) => {
    // Read, not subscribe: a handler that fires on a click already knows the
    // walk is over (the fact it fired from is disabled until then), and the
    // card has no business re-rendering to learn it.
    if (!scanClock.frame.classified) return;
    setSelectedFieldState((current) => ({
      cellId: cell.id,
      field: current.cellId === cell.id && current.field === field ? null : field,
    }));
    const proofKind: CellIdentityProofKind | null = field === 'state'
      ? 'address'
      : field === 'data'
        ? 'content'
        : field === 'born'
          ? 'anchor'
          : null;
    if (proofKind) onIdentityProofRead?.(proofKind, cell.id, reduced);
  }, [cell.id, onIdentityProofRead, reduced, scanClock]);

  // ——— Consensus-memory reveal math, absorbed from the old plate ——————
  // The memory pieces (content, causal lens, trace row) join the probe walk
  // late: content decodes through the walk, the causal lens resolves at 76%,
  // the trace affordance arms at 90%. All three are already mounted at their
  // final size — passing these gates only turns their ink up, and each one
  // watches the clock from inside its own block (above) rather than from here.
  const observed = identity.observedWrite;
  // WHERE / WHAT / WHEN read-marks in proof order — the same ◆/◇ the scan
  // facts wear, so the unlock is legible instead of an unexplained ritual.
  const proofGlyphs = (['address', 'content', 'anchor'] as const)
    .map((kind) => (
      selectedIdentityProofBinding?.resolvedKinds.includes(kind) ? '◆' : '◇'
    ))
    .join('');
  const traceStateReadout = !traceSelected
    ? !identityProofComplete
      ? `VERIFY ${proofGlyphs} ${identityProofCount}/3`
      : `${traceSource === 'witness' ? 'WITNESS' : traceSource === 'input' ? 'CAUSAL' : 'TRACE'} ${selectedIdentityProofBinding?.phase === 'retained' ? 'RETAINED' : 'READY'}`
    : traceReadout?.stage === 'converging'
      ? `${traceReadout.arrivedSourceCount}/${traceReadout.sourceCount} ARRIVED`
      : traceReadout?.stage === 'locked'
        ? `${traceReadout.resolvedSourceCount}/${traceReadout.sourceCount} VERIFIED`
        : (traceReadout?.stage ?? 'PLANNING').toUpperCase();

  // A channel of its own where none was handed in. The review labs and the
  // component tests render the dossier standing still, with no anchor to place
  // it; a detached channel lets every instrument register itself and measure
  // itself exactly as it does live, and simply nobody moves them.
  const detachedHandles = useRef<CellConstellationHandles | null>(null);
  if (detachedHandles.current === null) {
    detachedHandles.current = createCellConstellationHandles({ detached: true });
  }
  const panelHandles = handles ?? detachedHandles.current;
  const [closedState, setClosedState] = useState<{
    cellId: number;
    slots: ReadonlySet<ConstellationSlot>;
  }>(() => ({ cellId: cell.id, slots: new Set() }));
  const closedSlots = closedState.cellId === cell.id ? closedState.slots : EMPTY_CLOSED_SLOTS;
  useEffect(() => {
    setClosedState((previous) => previous.cellId === cell.id
      ? previous
      : { cellId: cell.id, slots: new Set() });
  }, [cell.id]);
  const closeSlot = useCallback((slot: ConstellationSlot) => {
    setClosedState((previous) => {
      const next = previous.cellId === cell.id ? new Set(previous.slots) : new Set<ConstellationSlot>();
      next.add(slot);
      return { cellId: cell.id, slots: next };
    });
  }, [cell.id]);

  // Which instruments this Cell opened, and nothing else about where they go.
  // The walk owns the geometry; this owns the census — and it is the census the
  // overlay needs, because there is one leader per instrument and a Cell with
  // no bytes must grow no line to a reader that is not there.
  // A phone stands two of them (D-9): the reader's and the trace's content is
  // the reading plate's to page, never a plate of its own there.
  const onPhone = phone !== null;
  const openSlots = useMemo<ConstellationSlot[]>(() => {
    const slots: ConstellationSlot[] = [];
    if (!closedSlots.has('analysis')) slots.push('analysis');
    if (!closedSlots.has('specimen')) slots.push('specimen');
    if (onPhone) return slots;
    if (hasBytes && !closedSlots.has('reader')) slots.push('reader');
    if (showTracePlate && traceReadout && !closedSlots.has('trace')) slots.push('trace');
    return slots;
  }, [closedSlots, hasBytes, onPhone, showTracePlate, traceReadout]);
  useEffect(() => {
    onSlotsChange?.(openSlots);
  }, [onSlotsChange, openSlots]);

  // ——— Register cluster evidence ————————————————————————————————————
  const facet = presentedSemanticRecord
    ? primarySemanticFacet(presentedSemanticRecord)
    : null;
  // The DAO position is spelled out row by row below; every other facet keeps
  // the generic one-line summary.
  const daoFacet = presentedSemanticRecord?.facets.find(
    (candidate) => candidate.kind === 'dao',
  ) ?? null;
  const genericFacet = facet && !SPELLED_OUT_FACET_KINDS.has(facet.kind)
    ? facet
    : null;
  // ——— Whose kin, and where the content lives ————————————————————————
  // Two facets the index attaches to a digital object. Read BY KIND and never
  // by namespace: the family is `spore` for one object and `mnft` for the
  // next, both state these same two things, and a read that filtered on the
  // namespace would silently drop a whole family the day it arrived — which is
  // exactly what it did until the index started answering for M-NFT. The
  // namespace is a LABEL here and nothing else.
  const collectionFacet = presentedSemanticRecord?.facets.find(
    (candidate) => candidate.kind === 'collection',
  ) ?? null;
  const compositionFacet = presentedSemanticRecord?.facets.find(
    (candidate) => candidate.kind === 'composition',
  ) ?? null;
  // The role decides which of these rows are TRUE for this Cell, and only the
  // facet ever states it: an object whose decode named no cluster carries no
  // collection facet at all, and that is kinship UNKNOWN — never solitude.
  // Inferring `sole_item` from an absence is the one mistake this block
  // cannot make, because it would print a lie in the panel's own voice.
  const collectionRole = semanticFacetValue(collectionFacet, 'role');
  const collectionName = collectionFacet?.state?.trim() || null;
  const collectionClusterId = semanticFacetValue(
    collectionFacet,
    'collection_id',
  );
  const collectionDescription = semanticFacetValue(
    collectionFacet,
    'description',
  );
  // A cluster Cell says nothing here: its name is already the OBJECT row and
  // its id is already the ARGS row, and repeating either is the clutter this
  // register's redesign killed.
  const collectionStated = collectionRole === 'item'
    || collectionRole === 'sole_item';
  const collectionValue = collectionRole === 'sole_item'
    ? 'SOLE SPORE'
    : collectionName
      ?? (collectionClusterId
        ? midTruncate(collectionClusterId, 12, 9)
        : 'UNRESOLVED');
  // Gold is the house's value emphasis and belongs to a collection that
  // exists. An object that belongs to nothing states that as a fact in
  // instrument grey rather than wearing the ink of a name it does not have,
  // and so does one whose kin the index could not resolve at all.
  const collectionValueColor = collectionRole === 'sole_item'
    || (!collectionName && !collectionClusterId)
    ? HUD_COLORS.dim
    : HUD_COLORS.goldInk;
  // Provenance: the collection's description when the index stated one, and
  // the full cluster id underneath it whenever the id is what the row had to
  // print in place of a name.
  const collectionTitle = [
    collectionDescription,
    collectionName ? null : collectionClusterId,
  ].filter(Boolean).join(' · ') || undefined;
  // The id gets a row of its own once a NAME has taken the row above it. With
  // no name the COLLECTION row is already printing this hex, and a register
  // that says the same string twice in two lines is the clutter this layout
  // exists to prevent.
  const collectionIdRow = collectionRole === 'item' && collectionName
    ? collectionClusterId
    : null;
  // What that id's family CALLS a collection. Spore keys objects by a cluster
  // and M-NFT by a class, and printing either family's word over the other's
  // id would be the register naming a thing that does not exist upstream. A
  // third family arriving is a group this side has no word for yet, and says
  // so. The row keyword stays `cluster-id` — the label is what changed, and
  // the oracles that read the attribute are not part of that change.
  const collectionIdLabel = collectionFacet?.namespace === 'spore'
    ? 'CLUSTER'
    : collectionFacet?.namespace === 'mnft'
      ? 'CLASS'
      : 'COLLECTION ID';
  // Population is a fact about a group, so it belongs to the two roles that
  // HAVE one.
  const collectionKin = collectionRole === 'item'
    || collectionRole === 'cluster';
  const populationReadout = collectionKin
    ? collectionPopulationReadout(collectionFacet)
    : null;
  // The headline is the facet's `state` and is never recomputed here. The
  // index states this object's OWN tier when it measured one and the
  // population's otherwise — a spore item cell has both keys and a cluster
  // Cell, an M-NFT token and an M-NFT class have only the aggregate — and that
  // choice is upstream's to make once rather than this panel's to make twice.
  const compositionHeadline = compositionFacet?.state?.trim() || null;
  const compositionCounts = compositionCountsReadout(compositionFacet);
  const compositionMix = compositionMixReadout(compositionFacet);
  // Only a spore ever carries this: M-NFT publishes no per-item media profile
  // upstream, so there is nothing to have found issues in.
  const itemIssues = semanticFacetValue(compositionFacet, 'item_issues');
  const assetAmount = presentedSemanticRecord
    ? semanticAssetAmountReadout(presentedSemanticRecord)
    : null;
  const assetIdentity = presentedSemanticRecord
    ? semanticAssetIdentityReadout(presentedSemanticRecord)
    : null;
  const assetObject = semanticObjectReadout(presentedSemanticRecord);
  const lockScript = presentedSemanticRecord?.lock_script ?? null;
  const typeScript = presentedSemanticRecord?.type_script ?? null;
  const lockAccent = factAccent('lock');
  const assetAccent = factAccent('asset');
  // A cluster prints its evidence rail only when it has something to hang on
  // it: an empty rail under a bare fact is the sparseness this layout exists
  // to kill.
  const lockEvidencePresent = Boolean(
    cell.lock_script || presentedSemanticRecord?.address || lockScript
      || enrichmentPending,
  );
  // ⚠️ THE ASSET RESERVATION IS THE CELL'S OWN CALL. A record on its way holds
  // the rows it will fill — but under ASSET the Cell itself already says
  // whether there is anything to fill: a Cell with no type script has no asset,
  // and its record adds nothing there ("absence is the fact", above). Holding
  // three ghost rows for one anyway reserved 66 px the answer always took
  // back: the commonest open shortened its register by that much in one frame
  // when the lookup landed — inside the entrance on a quick index, seconds
  // into the reading on a slow one (C-4, measured live). LOCK reserves for
  // every Cell because its three rows come for every Cell.
  const assetReservation = enrichmentPending && Boolean(cell.type_script);
  const assetEvidencePresent = Boolean(
    cell.type_script || assetAmount || assetIdentity || assetObject
      || typeScript || daoFacet || collectionFacet || compositionFacet
      || genericFacet || assetReservation,
  );
  const knowledge = presentedSemanticRecord?.common_knowledge ?? null;
  const hasKnowledge = Boolean(knowledge && knowledge.total_bytes > 0);
  const dataTruncated = cell.data_hex.endsWith(DATA_HEX_TRUNCATION_MARKER);
  const statusLine = enrichmentStatusMessage(
    presentedSemanticPhase ?? semanticPhase,
    presentedSemanticMessage,
  );
  // The record's PROOF anchor (and CREATED only when it genuinely disagrees
  // with the COMMIT fact) live in the provenance footer with the other
  // record-keeping affordances.
  const createdDiffers = presentedSemanticRecord
    ? presentedSemanticRecord.observed_at_block !== cell.birth_block
    : false;
  // Canonical evidence — what the Cell itself carries — lights with the fact
  // it hangs under, not with the index's timeline.
  const factRevealAt = (field: CellInspectionFacet): number => (
    CKBYTES_REVEAL_ORDER.indexOf(field) + 1
  );
  const scanFact = (field: CellInspectionFacet) => {
    const proofKind = field === 'state'
      ? 'address'
      : field === 'data'
        ? 'content'
        : field === 'born'
          ? 'anchor'
          : null;
    return (
      <CellScanFact
        field={field}
        {...DECODE[field]}
        accent={factAccent(field)}
        revealAt={factRevealAt(field)}
        selected={field === selectedField}
        proof={proofKind
          ? {
            read: selectedIdentityProofBinding?.resolvedKinds
              .includes(proofKind) ?? false,
          }
          : undefined}
        onActivate={activateField}
      />
    );
  };
  const clusterEvidenceStyle: CSSProperties = {
    display: 'grid',
    gap: 3,
    minWidth: 0,
    margin: CLUSTER_EVIDENCE_INDENT,
  };

  // ——— A PHONE's reading plate (T13) ——————————————————————————————————
  // The register re-edited as pages. The model is the readings this body has
  // already worded for the desktop, handed over as data; `cellReadingPages`
  // decides which page each stands on, and prints each once.
  const readingPages = onPhone ? (() => {
    const typeRows: CellReadingTypeRow[] = [];
    if (assetAmount) typeRows.push({ role: 'amount', label: 'AMOUNT', value: assetAmount, color: HUD_COLORS.goldInk });
    if (assetIdentity) typeRows.push({ role: 'identity', label: 'IDENTITY', value: assetIdentity, color: HUD_COLORS.goldInk });
    if (collectionStated) {
      typeRows.push({ role: 'collection', label: 'COLLECTION', value: collectionValue, color: collectionValueColor, title: collectionTitle });
    }
    if (collectionIdRow) {
      typeRows.push({ role: 'cluster-id', label: collectionIdLabel, value: midTruncate(collectionIdRow, 10, 9), title: collectionIdRow });
    }
    if (populationReadout) typeRows.push({ role: 'population', label: 'POPULATION', value: populationReadout });
    if (assetObject) typeRows.push({ role: 'object', label: 'OBJECT', value: assetObject });
    if (compositionHeadline) {
      typeRows.push({
        role: 'composition',
        label: 'COMPOSITION',
        value: compositionTierLabel(compositionHeadline),
        color: compositionTierColor(compositionHeadline),
        title: [compositionTierDescription(compositionHeadline), compositionCounts].filter(Boolean).join(' '),
        // Issues outrank the mix: they are the exception worth a glance, and
        // the counts stay on the row's title.
        note: itemIssues ? `${itemIssues} ISSUES` : compositionMix ?? undefined,
        noteColor: itemIssues ? HUD_COLORS.caution : undefined,
      });
    }
    if (daoFacet?.state) {
      typeRows.push({ role: 'dao-position', label: 'POSITION', value: daoFacet.state.toUpperCase(), color: HUD_COLORS.goldInk });
    }
    if (daoFacet) {
      for (const [role, label, blockKey, atMsKey] of [
        ['dao-deposited', 'DEPOSITED', 'deposit_block', 'deposit_at_ms'],
        ['dao-withdraw-request', 'WITHDRAW REQ', 'withdraw_request_block', 'withdraw_request_at_ms'],
        ['dao-withdrawn', 'WITHDRAWN', 'withdraw_block', 'withdraw_at_ms'],
      ] as const) {
        const value = daoMomentReadout(daoFacet, blockKey, atMsKey, cell.birth_block);
        if (value) typeRows.push({ role, label, value });
      }
    }
    const apc = semanticFacetValue(daoFacet, 'estimated_apc');
    if (apc) typeRows.push({ role: 'dao-apc', label: 'EST APC', value: apc });
    const compensation = semanticFacetValue(daoFacet, 'compensation');
    if (compensation) typeRows.push({ role: 'dao-compensation', label: 'COMPENSATION', value: compensation, color: HUD_COLORS.goldInk });
    if (genericFacet) {
      const parts = [
        genericFacet.state ? genericFacet.state.toUpperCase() : null,
        ...genericFacet.attributes.slice(0, 2).map((attribute) => (
          `${attribute.key.replaceAll('_', ' ').toUpperCase()} ${attribute.value}${attribute.unit ? ` ${attribute.unit}` : ''}`
        )),
      ].filter(Boolean);
      if (parts.length > 0) {
        typeRows.push({ role: 'facet', label: readingFacetTitle(genericFacet), value: parts.join(' · ') });
      }
    }
    const budget = deriveCellByteBudget(knowledge, cell.capacity);
    const lens = resolvedCausalLens;
    const lensStatus = lens?.status ?? 'unavailable';
    const consumed = !live ? presentedSemanticRecord?.consumed ?? null : null;
    const fee = originTransaction?.fee ?? null;
    const feeReadout = fee === null ? null : formatFeeShannons(fee);
    const cycles = originTransaction?.cycles ?? null;
    let trace: CellReadingTrace | null = null;
    if (showTracePlate && traceReadout) {
      const bindings = consensusMemoryEvidenceBindings(
        identity.contentHash,
        traceReadout.evidence,
        agreementTarget,
      );
      const routed = new Set(traceReadout.evidence.map((evidence) => evidence.sourceId));
      const unrouted = traceReadout.consumedInputs.filter((input) => !routed.has(input.id));
      trace = {
        accent: VIOLET,
        stage: traceReadout.stage === 'reading'
          ? 'READING'
          : traceReadout.stage === 'converging' ? 'CONVERGING' : 'LOCKED',
        stageColor: traceReadout.stage === 'reading'
          ? HUD_COLORS.cyanInk
          : traceReadout.stage === 'converging' ? HUD_COLORS.memoryInk : HUD_COLORS.goldInk,
        count: traceReadout.stage === 'reading'
          ? `0/${traceReadout.sourceCount}`
          : traceReadout.stage === 'converging'
            ? `${traceReadout.arrivedSourceCount}/${traceReadout.sourceCount} ARRIVED`
            : `${traceReadout.resolvedSourceCount}/${traceReadout.sourceCount} VERIFIED`,
        evidence: bindings.map((binding) => {
          const evidence = traceReadout.evidence[binding.evidenceIndex];
          const color = evidenceAccent(binding.evidenceIndex);
          const resolved = evidence.state === 'resolved';
          return {
            sourceId: evidence.sourceId,
            label: `E${String(evidence.ordinal).padStart(2, '0')} ◇K${String(binding.knotIndex + 1).padStart(2, '0')}`,
            labelColor: color,
            fingerprint: consensusMemoryEvidenceFingerprint(evidence.contentHash),
            state: resolved ? 'VERIFIED' : evidence.state === 'arrived' ? 'ARRIVED' : 'ROUTING',
            stateColor: resolved
              ? HUD_COLORS.goldInk
              : evidence.state === 'arrived' ? HUD_COLORS.cyanInk : color,
            route: `${evidence.hopCount} HOPS · ${readingRouteDuration(evidence.routeDurationMs)}`,
            focused: traceEvidenceFocusSourceId === evidence.sourceId,
          };
        }),
        spent: unrouted.length > 0
          ? unrouted.map((input) => consensusMemoryEvidenceFingerprint(input.contentHash)).join(' · ')
          : null,
      };
    }
    const scriptModel = (
      canonical: ScriptId | undefined,
      indexed: SemanticScript | null,
    ) => (canonical
      ? {
        codeHash: canonical.code_hash,
        hashType: canonical.hash_type,
        scriptHash: indexed?.script_hash ?? null,
        args: indexed ? indexed.args : null,
        deprecated: indexed?.deprecated === true ? { color: HUD_COLORS.caution } : null,
      }
      : null);
    // A family nothing could name is RAILED in the unlisted band, as on the
    // desktop, but its word is not printed in it: at a phone page's value
    // rung `#33424F` on the plate reads about 2 : 1, and the mock sets the
    // word in instrument grey.
    const kindInk = (color: string | undefined, accent: string) => (
      (color ?? accent) === CONTENT_BANDS.unlisted ? HUD_COLORS.dim : color ?? accent
    );
    const model: CellReadingModel = {
      pending: enrichmentPending,
      asset: {
        kind: DECODE.asset.value,
        color: kindInk(DECODE.asset.color, assetAccent),
        typed: Boolean(cell.type_script),
        rows: typeRows,
      },
      lock: {
        kind: DECODE.lock.value,
        color: kindInk(DECODE.lock.color, lockAccent),
        owner: presentedSemanticRecord?.address
          ? {
            value: midTruncate(presentedSemanticRecord.address, 10, 8),
            title: `${presentedSemanticRecord.address}\nADDRESS ENCODED FROM THE LOCK SCRIPT`,
          }
          : null,
      },
      capacity: {
        value: DECODE.capacity.value,
        title: budget
          ? `${formatUtilizationPercent(budget.utilization)} of ${formatExactCkb(budget.capacityShannons)} occupied · ${formatCkb(budget.freeShannons)} FREE`
          : formatExactCkb(cell.capacity),
        utilization: budget ? budget.utilization : null,
        percent: budget ? formatUtilizationPercent(budget.utilization) : null,
        meterColor: CONTENT_BANDS.value,
      },
      data: { value: DECODE.data.value, color: DECODE.data.color ?? CYAN },
      where: { value: DECODE.state.value, color: DECODE.state.color ?? HUD_COLORS.ink },
      commit: { value: DECODE.born.value },
      accents: {
        lock: factAccent('lock'),
        asset: factAccent('asset'),
        state: factAccent('state'),
        born: factAccent('born'),
        capacity: factAccent('capacity'),
        data: factAccent('data'),
      },
      scripts: {
        lock: scriptModel(cell.lock_script, lockScript),
        type: scriptModel(cell.type_script, typeScript),
        lockColor: lockAccent,
        typeColor: assetAccent,
      },
      origin: {
        txHash: cell.out_point.tx_hash,
        status: lensStatus === 'exact' ? 'EXACT' : lensStatus === 'partial' ? 'PARTIAL' : 'UNAVAILABLE',
        statusColor: lensStatus === 'exact'
          ? HUD_COLORS.cyanInk
          : lensStatus === 'partial' ? HUD_COLORS.goldInk : VIOLET,
        shape: lens && lens.inputCount !== null && lens.outputCount !== null
          ? `${lens.inputCount} IN → ${lens.outputCount} OUT`
          : null,
        born: cell.born_at_ms > 0 ? formatWallClock(cell.born_at_ms) : null,
        proof: presentedSemanticRecord ? formatBlockRef(presentedSemanticRecord.as_of.block) : null,
        created: createdDiffers && presentedSemanticRecord
          ? formatBlockRef(presentedSemanticRecord.observed_at_block)
          : null,
        fee: feeReadout ? { value: feeReadout, title: `${fee} shannons` } : null,
        cycles: cycles !== null && cycles > 0 ? cycles.toLocaleString('en-US') : null,
        consumed: consumed
          ? {
            txHash: consumed.tx_hash,
            block: typeof consumed.block === 'number' ? formatBlockRef(consumed.block) : null,
          }
          : null,
        // A write the session holds but cannot replay (no inputs to route
        // from) is stated, not offered: the desktop prints only that it is
        // held, and a `VERIFY ◇◇◇` here would promise an arming that never
        // comes.
        trace: observed
          ? {
            accent: VIOLET,
            state: onTraceWrite ? traceStateReadout : 'HELD IN MEMORY',
            stateColor: onTraceWrite ? HUD_COLORS.goldInk : HUD_COLORS.dim,
            title: onTraceWrite ? undefined : TRACE_CAPTION,
            caption: onTraceWrite
              ? !identityProofComplete
                ? READING_TRACE_UNARMED
                : traceSelected ? READING_TRACE_EXIT : READING_TRACE_ARMED
              : null,
            armed: identityProofComplete,
            selected: traceSelected,
          }
          : null,
        statusLine,
        statusLineColor: (presentedSemanticPhase ?? semanticPhase) === 'error'
          ? HUD_COLORS.danger
          : HUD_COLORS.dim,
        // The sentence's own last word, for half a row: the desktop's four
        // phase sentences end in these (`RESOLVING SELECTED CELL…`, `WAITING
        // FOR VALIDATED CONTEXT`, `NO VALIDATED RECORD…`, `…UNAVAILABLE`).
        statusWord: statusLine === null
          ? null
          : (() => {
            switch (presentedSemanticPhase ?? semanticPhase) {
              case 'loading': return 'RESOLVING';
              case 'waiting': return 'WAITING';
              case 'unavailable': return 'NO RECORD';
              case 'error': return 'UNAVAILABLE';
              default: return null;
            }
          })(),
      },
      bytes: hasBytes,
      trace,
    };
    return cellReadingPages(model);
  })() : null;
  const readingHandlers: CellReadingHandlers = {
    selectedField,
    onField: activateField,
    revealAt: factRevealAt,
    // The same ◇/◆ the register's facts wear, at the page's label rung.
    proofMark: (field) => {
      const kind: CellIdentityProofKind | null = field === 'state'
        ? 'address'
        : field === 'data' ? 'content' : field === 'born' ? 'anchor' : null;
      if (kind === null) return null;
      const read = selectedIdentityProofBinding?.resolvedKinds.includes(kind) ?? false;
      return (
        <span
          data-cell-detail-proof-mark={read ? 'read' : 'unread'}
          title={read
            ? 'IDENTITY PROOF · READ'
            : 'IDENTITY PROOF · tap to read — all three arm MEMORY TRACE'}
          style={{ flex: '0 0 auto', fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.section, color: read ? HUD_COLORS.goldInk : HUD_COLORS.dim, opacity: read ? 1 : STALE_OPACITY }}
        >
          {read ? '◆' : '◇'}
        </span>
      );
    },
    // …and a COPY fact wears the unread ◇ itself: the page's one sign that a
    // tap does something (O-23). Its `COPIED` stands on its own label line.
    copyMark: () => (
      <span
        data-cell-reading-copy-mark="true"
        title="tap to copy"
        style={{ flex: '0 0 auto', fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.section, color: HUD_COLORS.dim, opacity: STALE_OPACITY }}
      >
        ◇
      </span>
    ),
    onTrace: onTraceWrite && observed ? () => onTraceWrite(observed.seq) : undefined,
    onEvidence: onTraceEvidenceFocusChange,
  };
  const renderReadingBytes = (pageHeightPx: number) => (
    <CellScanBytesLit>
      {(revealed) => (
        <CellDataReader
          key={cell.id}
          phone
          bytesPerRow={READER_PHONE_BYTES_PER_ROW}
          segments={readerSegments}
          {...outputData}
          totalBytes={cell.data_bytes}
          visibleRows={readerPhoneRoomRows(pageHeightPx)}
          focus={readerFocus}
          onFocusChange={releaseSegmentFocus}
          revealed={revealed}
        />
      )}
    </CellScanBytesLit>
  );

  // The clock is handed DOWN, never read here: the card below is rendered by
  // this body once per selection, and the leaves inside it subscribe to the
  // walk on their own account. That is the whole fix — a tick can no longer
  // reach this function.
  return (
    <CellScanClockContext.Provider value={scanClock}>
    <>
      {/* CELL SCAN, SCAN·01 and SCAN·02, APART (the user's direction of
        * 2026-09-10: 「三个panel相互分开，不挨着，分散在三个角上」).
        *
        * There is no card here any more, and no grid. Each instrument is a
        * `ConstellationPanel` — an absolutely-positioned plate whose transform,
        * width and height are written by the frame writer from the walk's
        * answer, and whose only contribution back is how tall its own content
        * came out. What that deletes is the entire width ladder: three rungs, a
        * notch column, a 640 px compact floor, a docked row spec and two
        * mirrored `gridTemplateAreas` — every one of which existed to fit three
        * panels into one box.
        *
        * The masthead is gone from this plate too: the Cell's id, its outpoint
        * and its state are on the chip under the reticle now, because they are
        * facts about the specimen and not about the register. Module tags ride
        * their leaders when a clear segment exists; a tight route falls back
        * to the corresponding head, still exactly once. */}
      {/* A PHONE's reading plate (T13): the same slot, the register re-edited
        * as pages a tag row turns. It is a leaf with its own state — which
        * page is open — so a page turn re-renders the plate, never this body. */}
      {!closedSlots.has('analysis') && phone && readingPages ? (
        <CellReadingInstrument
          cellId={cell.id}
          pages={readingPages}
          traceShown={showTracePlate}
          handles={panelHandles}
          accent={accent}
          width={phone.readingWidth}
          onClose={() => closeSlot('analysis')}
          attributes={{
            'data-cell-detail-module': 'ckbytes',
            'data-cell-detail-scan-field': 'true',
            'data-cell-detail-enhanced': enhancedDetail ? 'true' : 'false',
            'data-cell-detail-readability': 'large',
            'data-memory-identity-binding': 'true',
            'data-memory-identity-phase': selectedIdentityProofBinding?.phase ?? 'collecting',
            'data-memory-identity-count': identityProofCount,
            'data-memory-identity-complete': identityProofComplete ? 'true' : 'false',
          }}
          plateRef={analysisPlateRef}
          sweep={<CellScanSweep plateRef={analysisPlateRef} reduced={reduced} />}
          handlers={readingHandlers}
          renderBytes={hasBytes ? renderReadingBytes : undefined}
        />
      ) : null}
      {!closedSlots.has('analysis') && !(phone && readingPages) ? <ConstellationPanel
        slot="analysis"
        handles={panelHandles}
        accent={accent}
        title="CKBYTES ANALYSIS"
        status={<CellScanStatusReadout landmarks={order.length} />}
        onClose={() => closeSlot('analysis')}
        closeTitle="Close CKBYTES ANALYSIS"
        // A phone's reading plate: its width is the overlay's, its height the
        // room its seat leaves, and the register scrolls inside it (O-16).
        width={phone?.readingWidth}
        sizedBy={phone ? 'stage' : 'content'}
        attributes={{
          'data-cell-detail-module': 'ckbytes',
          'data-cell-detail-scan-field': 'true',
          'data-cell-detail-enhanced': enhancedDetail ? 'true' : 'false',
          'data-cell-detail-readability': 'large',
          'data-memory-identity-binding': 'true',
          'data-memory-identity-phase': selectedIdentityProofBinding?.phase ?? 'collecting',
          'data-memory-identity-count': identityProofCount,
          'data-memory-identity-complete': identityProofComplete ? 'true' : 'false',
        }}
      >
      <section
        ref={analysisPlateRef}
        aria-label="CKBytes analysis"
        data-cell-inspection-satellite="analysis"
        // data-cellular-scan-state / -progress are written by CellScanSweep
        // below, straight to this node: they change 12.5 times a second and
        // this plate holds the whole dossier.
        style={{
          position: 'relative',
          minWidth: 0,
          // One rectangle, one column: register clusters, bytes zone,
          // provenance footer. The plate's own frame and its 12px cut corner
          // belong to the instrument around it now.
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          rowGap: 8,
          alignContent: 'start',
          padding: '9px 12px 10px 14px',
          ...style,
        }}
      >
        <CellScanSweep plateRef={analysisPlateRef} reduced={reduced} />

        {/* ⟨C-1⟩ THE REGISTER IS THE CELL'S, AND A NEW CELL'S MOUNTS DARK.
          * The facts and their evidence are keyed by the Cell, as the reader
          * below is. A switch re-dresses this card in place, and without the
          * key every value of the new Cell was DRAWN AT FULL INK on the
          * switch's first frame and faded OUT over `reveal` — its rows had
          * been lit for the last Cell — before the walk lit it again: the
          * answer shown, withdrawn and re-revealed. Keyed, the new Cell's
          * rows mount at the walk's start, dark, and only the walk lights
          * them, as on an open. The provenance footer is not keyed: it holds
          * the causal path's BACK / FORWARD, and a keyboard that presses
          * FORWARD must keep its focus on the Cell it walks to. */}
        <Fragment key={cell.id}>
        <div
          data-cell-analysis-register="true"
          style={{ minWidth: 0, display: 'grid', gap: 4, alignContent: 'start' }}
        >
          <div data-cell-cluster="lock" style={{ minWidth: 0 }}>
            {scanFact('lock')}
            {lockEvidencePresent ? (
              <div data-cell-cluster-evidence="lock" style={clusterEvidenceStyle}>
                {/* CODE is the Cell's own account of which script guards it —
                  * it needs no index, so ~98% of clicks (bare Cells) still get
                  * a real row under the LOCK fact. */}
                {cell.lock_script ? (
                  <ClusterRow
                    row="lock-code"
                    accent={lockAccent}
                    label="CODE"
                    value={scriptCodeReadout(cell.lock_script)}
                    title={cell.lock_script.code_hash}
                    copy={cell.lock_script.code_hash}
                    badge={scriptStateChip(lockScript)}
                    revealAt={factRevealAt('lock')}
                  />
                ) : null}
                <div
                  data-cell-evidence-slot="lock"
                  style={{ display: 'grid', gap: EVIDENCE_ROW_GAP_PX, minWidth: 0, minHeight: enrichmentPending ? reservedEvidenceHeight(LOCK_ENRICHMENT_ROWS, LOCK_ENRICHMENT_CAPTIONS) : undefined }}
                >
                  {presentedSemanticRecord?.address ? (
                    <ClusterRow
                      row="owner"
                      accent={lockAccent}
                      label="OWNER"
                      value={midTruncate(presentedSemanticRecord.address, 14, 12)}
                      // The address AND where it comes from, on hover. The
                      // sentence was a printed caption under the row (the
                      // user's D-19 ruling moved it): it explains the row's
                      // provenance once, to a reader who wonders, and it is
                      // not a fact about this Cell — every OWNER row on every
                      // card carried the same sixteen words.
                      title={`${presentedSemanticRecord.address}\nADDRESS ENCODED FROM THE LOCK SCRIPT`}
                      copy={presentedSemanticRecord.address}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {lockScript ? (
                    <ClusterRow
                      row="lock-script"
                      accent={lockAccent}
                      label="SCRIPT"
                      value={midTruncate(lockScript.script_hash, 12, 9)}
                      title={lockScript.script_hash}
                      copy={lockScript.script_hash}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {lockScript ? (
                    <ClusterRow
                      row="lock-args"
                      accent={lockAccent}
                      label="ARGS"
                      value={scriptArgsReadout(lockScript.args)}
                      title={lockScript.args}
                      copy={scriptArgsCopy(lockScript.args)}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {enrichmentPending ? (
                    <GhostRows
                      rows={LOCK_ENRICHMENT_ROWS}
                      captions={LOCK_ENRICHMENT_CAPTIONS}
                      accent={lockAccent}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div data-cell-cluster="type" style={{ minWidth: 0 }}>
            {scanFact('asset')}
            {assetEvidencePresent ? (
              <div data-cell-cluster-evidence="type" style={clusterEvidenceStyle}>
                {/* A plain Cell carries no type script at all, and says so by
                  * having no CODE row — absence is the fact. */}
                {cell.type_script ? (
                  <ClusterRow
                    row="type-code"
                    accent={assetAccent}
                    label="CODE"
                    value={scriptCodeReadout(cell.type_script)}
                    title={cell.type_script.code_hash}
                    copy={cell.type_script.code_hash}
                    badge={scriptStateChip(typeScript)}
                    revealAt={factRevealAt('asset')}
                  />
                ) : null}
                <div
                  data-cell-evidence-slot="type"
                  style={{ display: 'grid', gap: EVIDENCE_ROW_GAP_PX, minWidth: 0, minHeight: assetReservation ? reservedEvidenceHeight(ASSET_ENRICHMENT_ROWS) : undefined }}
                >
                  {/* The value rows — how much, of what, where in the DAO,
                    * earning what — read in `goldInk`, the house's
                    * value-emphasis tier. They used to read in caution yellow,
                    * which said "watch out" about somebody's token balance.
                    *
                    * Four rows, one family, and the ink is the whole of the
                    * emphasis. AMOUNT alone used to be lifted to `value` as
                    * well — two rungs over IDENTITY directly beneath it, both
                    * gold, both about the same asset, with nothing anywhere
                    * saying why. The register has ONE type size: the rows step
                    * down to `label`, which is what `PlateReadoutRow`'s own
                    * doc calls the evidence tier, and the single thing in this
                    * stack set at `value` is `CompositionBlock` — which is set
                    * there because it stopped being a row. Ink carries the
                    * emphasis, size carries the register. */}
                  {assetAmount ? (
                    <ClusterRow
                      row="amount"
                      accent={assetAccent}
                      label="AMOUNT"
                      value={assetAmount}
                      valueColor={HUD_COLORS.goldInk}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {assetIdentity ? (
                    <ClusterRow
                      row="identity"
                      accent={assetAccent}
                      label="IDENTITY"
                      value={assetIdentity}
                      valueColor={HUD_COLORS.goldInk}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {/* Whose kin the object is, then the object itself, then
                    * where its content lives — collection facts first, so the
                    * OBJECT row reads as one specimen out of the population
                    * stated above it, and the durability of its bytes sits
                    * under what those bytes are. */}
                  {collectionStated ? (
                    <ClusterRow
                      row="collection"
                      accent={assetAccent}
                      label="COLLECTION"
                      value={collectionValue}
                      valueColor={collectionValueColor}
                      title={collectionTitle}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {collectionIdRow ? (
                    <ClusterRow
                      row="cluster-id"
                      accent={assetAccent}
                      label={collectionIdLabel}
                      value={midTruncate(collectionIdRow, 12, 9)}
                      title={collectionIdRow}
                      copy={collectionIdRow}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {populationReadout ? (
                    <ClusterRow
                      row="population"
                      accent={assetAccent}
                      label="POPULATION"
                      value={populationReadout}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {assetObject ? (
                    <ClusterRow
                      row="object"
                      accent={assetAccent}
                      label="OBJECT"
                      value={assetObject}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {/* Where the content named one row up physically lives —
                    * what it holds, then where that lives. One block, not the
                    * two rows this used to be: the population's mix and this
                    * object's own tier were the same sentence printed twice,
                    * and the index already decides which of them is the
                    * answer for THIS Cell. */}
                  {compositionHeadline ? (
                    <CompositionBlock
                      tier={compositionHeadline}
                      mix={compositionMix}
                      issues={itemIssues}
                      title={[
                        compositionTierDescription(compositionHeadline),
                        compositionCounts,
                      ].filter(Boolean).join(' ')}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {typeScript ? (
                    <ClusterRow
                      row="type-script"
                      accent={assetAccent}
                      label="SCRIPT"
                      value={midTruncate(typeScript.script_hash, 12, 9)}
                      title={typeScript.script_hash}
                      copy={typeScript.script_hash}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {typeScript ? (
                    <ClusterRow
                      row="type-args"
                      accent={assetAccent}
                      label="ARGS"
                      value={scriptArgsReadout(typeScript.args)}
                      title={typeScript.args}
                      copy={scriptArgsCopy(typeScript.args)}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {/* The DAO position, read BY KEY: upstream appends attributes,
                    * so a positional read would print a timestamp under a label
                    * that means compensation. */}
                  {daoFacet?.state ? (
                    <ClusterRow
                      row="dao-position"
                      accent={assetAccent}
                      label="POSITION"
                      value={daoFacet.state.toUpperCase()}
                      valueColor={HUD_COLORS.goldInk}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {daoFacet ? [
                    ['dao-deposited', 'DEPOSITED', 'deposit_block', 'deposit_at_ms'],
                    ['dao-withdraw-request', 'WITHDRAW REQ', 'withdraw_request_block', 'withdraw_request_at_ms'],
                    ['dao-withdrawn', 'WITHDRAWN', 'withdraw_block', 'withdraw_at_ms'],
                  ].map(([row, label, blockKey, atMsKey]) => {
                    const value = daoMomentReadout(
                      daoFacet,
                      blockKey,
                      atMsKey,
                      cell.birth_block,
                    );
                    return value ? (
                      <ClusterRow
                        key={row}
                        row={row}
                        accent={assetAccent}
                        label={label}
                        value={value}
                        revealAt={semanticsRevealAt(1)}
                      />
                    ) : null;
                  }) : null}
                  {semanticFacetValue(daoFacet, 'estimated_apc') ? (
                    <ClusterRow
                      row="dao-apc"
                      accent={assetAccent}
                      label="EST APC"
                      value={semanticFacetValue(daoFacet, 'estimated_apc') ?? ''}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {semanticFacetValue(daoFacet, 'compensation') ? (
                    <ClusterRow
                      row="dao-compensation"
                      accent={assetAccent}
                      label="COMPENSATION"
                      value={semanticFacetValue(daoFacet, 'compensation') ?? ''}
                      valueColor={HUD_COLORS.goldInk}
                      revealAt={semanticsRevealAt(1)}
                    />
                  ) : null}
                  {genericFacet ? (
                    <CellScanFacetRow
                      facet={genericFacet}
                      accent={assetAccent}
                      revealAt={semanticsRevealAt(2)}
                    />
                  ) : null}
                  {assetReservation ? (
                    <GhostRows rows={ASSET_ENRICHMENT_ROWS} accent={assetAccent} />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div
            data-cell-cluster="consensus"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '4px 10px', minWidth: 0 }}
          >
            {scanFact('state')}
            {scanFact('born')}
            {/* When the Cell was written, in a clock a human keeps — and ONLY
              * that. The block is the COMMIT fact one row up; printing it
              * again here made the cluster say the same number twice in the
              * space of two lines. Composition backfill emits born_at_ms 0 for
              * Cells born before the retained window, and an epoch-relative
              * date would be a lie, so those drop the row entirely and let
              * COMMIT stand alone. */}
            {cell.born_at_ms > 0 ? (
              <ClusterRow
                row="born"
                accent={CYAN}
                label="BORN"
                value={formatWallClock(cell.born_at_ms)}
                revealAt={factRevealAt('born')}
                style={{ gridColumn: '1 / -1', margin: CLUSTER_EVIDENCE_INDENT }}
              />
            ) : null}
          </div>

        </div>

        {/* Zone break. The rules between the three ranks were drawn at 0.12
          * and 0.18 alpha — under this background that is no rule at all —
          * while the gap INSIDE the register (6) all but matched the gap
          * BETWEEN ranks (7). Fourteen bands of equal weight read as one
          * undifferentiated column, which is the clutter. Ranks separate
          * wide and visibly; clusters inside a rank sit close.
          *
          * That raise landed on TWO numbers, 0.24 here and 0.32 on the
          * footer below, and nothing ever argued the difference. One rung
          * now — the alpha table in `hudTheme.ts` — and it is the higher of
          * the two, because the failure this comment records is a rule going
          * invisible and the footer's violet is half the luminance of this
          * cyan. */}
        <div
          data-cell-analysis-bytes="true"
          style={{
            minWidth: 0,
            paddingTop: 11,
            borderTop: `1px solid ${rgba(CYAN, 0.32)}`,
            display: 'grid',
            gap: 6,
          }}
        >
          {/* The budget reads as the CAPACITY fact's evidence, under it in
            * the same indent every other cluster's evidence uses — arriving
            * knowledge must never reflow the fact beside it. */}
          <div data-cell-cluster="capacity" style={{ minWidth: 0 }}>
            {scanFact('capacity')}
            <div
              data-cell-evidence-slot="capacity"
              style={{ minWidth: 0, margin: CLUSTER_EVIDENCE_INDENT, minHeight: enrichmentPending ? reservedEvidenceHeight(BYTE_BUDGET_GHOST_ROWS) : undefined }}
            >
              {hasKnowledge ? (
                <CellScanByteBudget
                  capacityShannons={cell.capacity}
                  knowledge={knowledge}
                  dataTruncated={dataTruncated}
                  revealAt={semanticsRevealAt(1)}
                />
              ) : enrichmentPending ? (
                /* The ghosts take the CAPACITY fact's own accent, the way
                 * every other cluster's do. They were railed in chrome
                 * orange, so a stack of orange rails hung under a cyan fact
                 * for as long as the index took to answer — and then the
                 * arriving bar replaced them with something a different
                 * colour, which is the one thing a placeholder must not do. */
                <GhostRows rows={BYTE_BUDGET_GHOST_ROWS} accent={factAccent('capacity')} />
              ) : null}
            </div>
          </div>

          {/* DATA is a FACT here and nothing else (the user's direction of
            * 2026-09-08: 「scan01中的data decode section, 能不能移动到 scan02
            * 里面?」). The size of the payload and the proof of what it is
            * belong in the register with the other five facts; the READING of
            * the payload travels with the payload, and the payload is drawn
            * under the square by CKBYTES.
            *
            * So this cluster has no evidence rail and cannot grow. The last
            * thing on this plate that still moves when the index answers is
            * the CAPACITY cluster's byte budget above, and it holds its own
            * reservation — nothing left down here can shove the provenance
            * footer or the MEMORY TRACE affordance. What the plate gives up is
            * a block of height, which is content and not a reveal, and the
            * reader beside it is measured from what is left. */}
          <div data-cell-cluster="data" style={{ minWidth: 0 }}>
            {scanFact('data')}
          </div>
        </div>
        </Fragment>

        <div
          data-cell-provenance-footer="true"
          style={{ minWidth: 0, paddingTop: 11, borderTop: `1px solid ${rgba(VIOLET, 0.32)}` }}
        >
          {resolvedCausalLens ? (
            <CellScanCausalBlock
              lens={resolvedCausalLens}
              navigation={causalNavigation}
              transaction={originTransaction}
              consumed={presentedSemanticRecord?.consumed ?? null}
              // The origin transaction's own evidence has a second source
              // behind it, on its own clock. Its state is stamped, never
              // reserved: the footer sits below the fold of the reveal, so a
              // fee that arrives late costs the reader nothing.
              attributes={{
                'data-cell-origin-tx-phase': semanticTransactionPhase ?? 'none',
                'data-cell-origin-tx-state': originTransaction
                  ? 'resolved'
                  : semanticTransactionRecord ? 'mismatch' : 'absent',
                'data-cell-origin-tx-note': semanticTransactionMessage ?? undefined,
              }}
            />
          ) : null}
          {observed ? (
            <CellScanTraceBlock
              observed={observed}
              onTraceWrite={onTraceWrite}
              traceSource={traceSource}
              traceSelected={traceSelected}
              traceStage={traceReadout?.stage}
              traceStateReadout={traceStateReadout}
              identityProofComplete={identityProofComplete}
            />
          ) : null}
          {/* Which block the index's answer is true at, and how healthy the
            * index behind it is — one line, because they are one subject.
            * The source strip used to hang off the bottom of the REGISTER,
            * railless and unaligned between the consensus pair and CAPACITY,
            * which is the middle of a column of chain facts stating something
            * about our own record-keeping. It belongs down here with the
            * anchor it qualifies. */}
          {presentedSemanticRecord || (semanticSource && semanticPhase) ? (
            <CellScanStagedBlock
              revealAt={semanticsRevealAt(1)}
              attributes={{
                'data-cell-provenance-proof': presentedSemanticRecord
                  ? 'true'
                  : undefined,
                'data-cell-semantics-phase': semanticPhase
                  ? presentedSemanticPhase ?? semanticPhase
                  : undefined,
                'data-cell-semantics-source': semanticSource?.status,
              }}
              style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 14, rowGap: 2, marginTop: 4, minWidth: 0 }}
            >
              {presentedSemanticRecord ? (
                <EvidenceFact
                  label="PROOF"
                  value={formatBlockRef(presentedSemanticRecord.as_of.block)}
                  title={PROOF_TITLE}
                  color={HUD_COLORS.cyanWire}
                />
              ) : null}
              {createdDiffers && presentedSemanticRecord ? (
                <EvidenceFact
                  label="CREATED"
                  value={formatBlockRef(
                    presentedSemanticRecord.observed_at_block,
                  )}
                />
              ) : null}
              {semanticSource && semanticPhase ? (
                <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'baseline', gap: 5, minWidth: 0 }}>
                  <span aria-hidden="true" style={{ alignSelf: 'center', width: 4, height: 4, borderRadius: '50%', background: enrichmentSourceColor(semanticSource.status), boxShadow: `0 0 6px ${enrichmentSourceColor(semanticSource.status)}` }} />
                  <span style={{ color: enrichmentSourceColor(semanticSource.status), fontSize: HUD_TYPE.micro, letterSpacing: 0.9, whiteSpace: 'nowrap' }}>
                    {semanticSource.status.toUpperCase()}
                  </span>
                  {semanticSource.lag_blocks != null ? (
                    <span style={{ color: HUD_COLORS.dim, fontSize: HUD_TYPE.micro, letterSpacing: 0.6, whiteSpace: 'nowrap' }}>
                      · {semanticSource.lag_blocks} BLOCK LAG
                    </span>
                  ) : null}
                </span>
              ) : null}
              {statusLine ? (
                <div style={{ flexBasis: '100%', minWidth: 0, color: (presentedSemanticPhase ?? semanticPhase) === 'error' ? HUD_COLORS.danger : HUD_COLORS.dim, fontSize: HUD_TYPE.label, lineHeight: 1.45 }}>
                  {statusLine}
                </div>
              ) : null}
            </CellScanStagedBlock>
          ) : null}
        </div>
      </section>
      </ConstellationPanel> : null}

      {/* CELL SCAN — the specimen, its own instrument. The window is the whole
        * of it: a head, then a 280 px square that is a hole through the DOM
        * onto the scene, because the braid renders on the MAIN canvas beneath
        * (`CellPortraitInset`). Nothing stands under it any more waiting for a
        * column to end, so there is no leftover for it to leave. */}
      {!closedSlots.has('specimen') ? <ConstellationPanel
        slot="specimen"
        handles={panelHandles}
        title="CELL SCAN"
        accent={CELL_CARD_ACCENT}
        status={(
          <span
            data-cell-scan-drag-affordance
            // A phone's head prints the mark alone, so its title names it; a
            // desktop's prints DRAG TO ORBIT, and a title saying it again is a
            // tooltip over the braid (B-3).
            title={phone ? 'Drag the specimen square to orbit it' : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: HUD_COLORS.dim, fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.label, letterSpacing: 0.9, whiteSpace: 'nowrap' }}
          >
            {/* The words are a desktop's 280 px head; a phone's compact braid
              * (180–197 px) keeps the mark and the title, so its head still
              * holds the plate's own close control. */}
            {phone ? null : 'DRAG TO ORBIT'}
            <DragAxisMark />
          </span>
        )}
        onClose={() => closeSlot('specimen')}
        closeTitle="Close CELL SCAN"
        windowed
        width={phone?.specimenWidth}
        closeAbove={phone != null}
        attributes={{ 'data-cell-detail-module': 'specimen' }}
      >
      <section
        aria-label="Interactive Cell scan"
        data-cell-inspection-satellite="specimen"
        // The one transparent window on this instrument, and the reason the
        // overlay has to find it from outside: `background: 'transparent'` is a
        // hole through the whole DOM HUD, so whatever the HUD has under it
        // prints on the specimen. `dimHudPanelsUnder` reads this box.
        data-cell-scan-window="true"
        data-cell-portrait-frame
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          width: '100%',
          aspectRatio: '1 / 1',
          overflow: 'hidden',
          background: 'transparent',
          // The viewfinder idiom, kept: the brackets and the CELL SCAN word in
          // house orange, the frame in the Cell's own rose. The border used to
          // be orange too, which made this the one plate on the card not
          // painted in the identity its siblings wore.
          border: `1px solid ${rgba(CELL_CARD_ACCENT, 0.3)}`,
          boxShadow: `inset 0 0 26px ${rgba(CELL_CARD_ACCENT, 0.08)},0 0 20px ${rgba(HUD_COLORS.orange, 0.06)}`,
        }}
      >
        <CellNucleusPortrait
          cell={cell}
          reducedMotion={reduced}
          scanEpochMs={scanEpochMs}
          // The portrait re-measures its offset when this changes; the
          // instruments do not mirror any more, so it is one word forever.
          layoutSide="left"
          standalone={portraitStandalone}
          // A field can only be selected once the lattice has locked (the
          // facts are disabled until then) and the selection is cleared with
          // the Cell, so a set field IS a classified scan.
          focusField={selectedField}
          traceReadout={traceReadout}
          traceResponseRef={traceResponseRef}
          traceEvidenceFocusSourceId={traceEvidenceFocusSourceId}
          semanticRecord={semanticValidation.record}
          identityProofBinding={selectedIdentityProofBinding}
          onIdentityProofRead={onIdentityProofRead
            ? handlePortraitIdentityProofRead
            : undefined}
          onInteractionChange={onScanInteractionChange}
        />
        {/* Ambient specimen sweep — live instrumentation DURING the probe walk
          * (it animates transform/opacity only, never `top`, so it stays off the
          * layout path), retired once the specimen is classified (D-6) so the
          * card's filter surface stops being damaged every frame. */}
        <CellSpecimenSweep key={cell.id} reduced={reduced} />
        <span style={portraitBracket('tl')} /><span style={portraitBracket('tr')} />
        <span style={portraitBracket('bl')} /><span style={portraitBracket('br')} />
      </section>
      </ConstellationPanel> : null}

      {/* CKBYTES, under the CELL SCAN square, for every Cell that holds a byte
        * (the user's directions of 2026-09-05: 「hex reader 应该总是展示，可以把
        * 窗口放在 cell scan 下方合适位置」).
        *
        * It was a satellite that opened from a door in the analysis plate's
        * DATA cluster and stood in a 660 px column beside it. Two things were
        * wrong with that and the user named both: the surface was too large
        * for what it did, and a reader that has to be opened is a reader
        * nobody opens. So the door is gone, the column is gone, and the zone
        * stands where the bytes it draws belong — directly under the square
        * that portrays the Cell they came from, wider than the square by the
        * 120 px notch it reaches toward the Cell itself.
        *
        * ⭐ AND THE READING STANDS IN IT (the user's direction of 2026-09-08:
        * 「scan01中的data decode section, 能不能移动到 scan02 里面?」). The
        * segment rows are a TABLE OF CONTENTS for this dump — they name what
        * each run of these bytes is, and pressing one scrolls the dump to it —
        * and a table of contents drawn six hundred pixels up a different plate
        * was a claim about bytes nobody could see from it. `reading` is
        * therefore a slot filled from HERE, with the card's own leaf, so the
        * window keeps the card's wiring and the card's clock; it is handed in
        * only when `readingLayout.rendered`, because a slot mounted empty for
        * the ~98 % of Cells no index answered for would be six pixels of
        * nothing between the header and the dump. A Cell whose `data_bytes` is
        * zero has no zone at all and therefore no reading either, which is the
        * same answer the card already gives: the DATA fact reads `Empty`, and
        * a decode of bytes the chain says are not there is a claim with nothing
        * under it to check.
        *
        * ⚠️ D-7: the dump's rows were divided from the room LEFT by that band
        * (`READER_CHROME_PX + readingLayout.heightPx`), which means a record
        * that lands after the dump has lit settles the reading from its
        * reservation to its real rows and moves the dump's top ONCE. Same
        * bargain the provenance footer makes with a late fee, and taken for
        * the same reason: the alternative is every card holding the tallest
        * possible reading for a record that never comes.
        *
        * The plate is `CellScanReaderPlate` because its ink waits on the walk
        * and its geometry does not: the section is mounted at final size from
        * the first frame, and the leaf up there subscribes to the clock so
        * this body does not. It hands the boolean back as a render prop — the
        * frame and the header are lit from frame zero and only the DUMP is
        * staged, so the section can no longer be the thing that ghosts.
        *
        * `key={cell.id}` is NOT decoration. ⚠️ The reader carries a selection,
        * a scroll position and a copy acknowledgement, all of them about the
        * bytes they were made over; it used to be unmounted on a Cell change
        * by `readerOpen === (request.cellId === cell.id)`, and an always-on
        * zone has no such unmount. Without the key, a selection made on one
        * Cell would point at a byte of the next. */}
      {hasBytes && !onPhone && !closedSlots.has('reader') ? (
        <ConstellationPanel
          slot="reader"
          handles={panelHandles}
          title="CKBYTES"
          accent={CELL_CARD_ACCENT}
          status={(
            <span style={{ ...CJK_BASELINE_LIFT, fontFamily: HUD_FONTS.cjk, fontWeight: 400, fontSize: HUD_TYPE.label, color: HUD_COLORS.cyanInk, opacity: COMPANION_OPACITY }}>
              字节元
            </span>
          )}
          onClose={() => closeSlot('reader')}
          closeTitle="Close CKBYTES"
          attributes={{ 'data-cell-detail-module': 'reader' }}
        >
        <CellScanReaderPlate readingPx={readingLayout.heightPx}>
          {(revealed) => (
            <CellDataReader
              key={cell.id}
              segments={readerSegments}
              {...outputData}
              totalBytes={cell.data_bytes}
              visibleRows={readerRows}
              focus={readerFocus}
              onFocusChange={releaseSegmentFocus}
              revealed={revealed}
              reading={readingLayout.rendered ? (
                <CellScanContentMemory
                  dataHex={cell.data_hex}
                  source={semanticSource}
                  phase={presentedSemanticPhase}
                  record={presentedSemanticRecord}
                  message={presentedSemanticMessage}
                  pending={enrichmentPending}
                  focusedSegment={focusedSegment}
                  onSegmentFocus={focusSegment}
                />
              ) : undefined}
            />
          )}
        </CellScanReaderPlate>
        </ConstellationPanel>
      ) : null}

      {/* An armed trace joins the same whole-group solve as the other
        * instruments. It keeps its own height, close control and route while
        * the solver may use a side column or a folded shelf to keep all four
        * modules clear. */}
      {showTracePlate && traceReadout && !onPhone && !closedSlots.has('trace') ? (
        <ConstellationPanel
          slot="trace"
          handles={panelHandles}
          title="MEMORY TRACE"
          accent={CELL_CARD_ACCENT}
          status={(
            <span style={{ color: HUD_COLORS.dim, fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.micro, letterSpacing: 0.6 }}>
              LIVE EVIDENCE
            </span>
          )}
          onClose={() => closeSlot('trace')}
          closeTitle="Close MEMORY TRACE"
          attributes={{ 'data-cell-detail-module': 'trace' }}
        >
          <section
            aria-label="Consensus memory trace"
            data-cell-inspection-satellite="trace"
            data-cell-detail-size="content"
            style={{ position: 'relative', minWidth: 0, padding: '8px 10px 10px 12px' }}
          >
            {/* The ledger rows keep a readable measure — micro-type evidence
              * lines stretched to the full width read as unbounded spreads. */}
            <div style={{ minWidth: 0, maxWidth: 560 }}>
              <ConsensusMemoryTracePlate
                readout={traceReadout}
                reducedMotion={reduced}
                targetContentHash={identity.contentHash}
                agreementCount={agreementTarget}
                focusedSourceId={traceEvidenceFocusSourceId}
                previewSourceId={traceEvidencePreviewSourceId}
                onFocusChange={onTraceEvidenceFocusChange}
                focusedHop={traceRouteHopFocus}
                onHopFocusChange={onTraceRouteHopFocusChange}
                lockedHop={traceRouteHopLock}
                onHopLockChange={onTraceRouteHopLockChange}
                routeCellById={inspectedCellById}
              />
            </div>
          </section>
        </ConstellationPanel>
      ) : null}
    </>
    </CellScanClockContext.Provider>
  );
}

// Memoized behind the overlay's own memo: the overlay re-renders itself for a
// facet focus (it re-tints the connector from state), and that render carried
// the whole dossier with it — the same props, spread through unchanged. The
// facet's click already re-renders this body once for its own selection state;
// this saves the second pass.
export default memo(CellDetailPanel);
