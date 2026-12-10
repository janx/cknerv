import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type {
  ActivityFeedRecord,
  AssetEcosystemRecord,
  ScriptFamilyCensusRecord,
  ScriptRegistryRecord,
  ChainEntry,
  Peer,
  ChainNode,
  DaoStateRecord,
  EnrichmentSourceStatus,
  NetworkAtlasRecord,
  ProtocolEraRecord,
  ScriptCensus,
  TransactionHorizonRecord,
} from '@cknerv/types';
import type { ActiveReplayProgress } from '@cknerv/cache';
import { summarizeNetwork } from '../../derives/peers.derive';
import { fleetConsensus } from '../../derives/fleetTelemetry';
import { ecgCondition, expectedBlockMs, windowMeanMs, ECG_WINDOW, type EcgCondition } from '../../derives/ecgCondition';
import { alertLevel, reorgAlertStanding } from '../../derives/alertLevel';
import { useHeldAlert } from '../../hooks/useHeldAlert';
import { hudDocumentTitle, titleTipFrozen } from '../../derives/documentTitle.derive';
import { presenceMounted, usePresence, usePresenceSlot, type PresencePhase } from '../../hooks/usePresence';
import { RailMembershipFlip, railArrival } from './railFlip';
import { RAIL_PANE_SHRINKING_VIEWPORT_STYLE, RAIL_PANE_VIEWPORT_STYLE, RailPane } from './railPane';
import type { CellsStats } from '../../derives/cellsStats.derive';
import type { CellPopulationFieldModel } from '../../derives/cellPopulationField.derive';
import type { BlockProducerView } from '../../derives/blockProducers.derive';
import { useBootSequence } from '../../boot/bootSequence';
import {
  HUD_COLORS,
  HUD_FONTS,
  HUD_MOTION,
  HUD_RAIL,
  injectHudTheme,
  warmHudFaceAtIdle,
  rgba,
  viewportMinusSafeArea,
} from './hudTheme';
import { revealStageStyle, STAT_ROW_LIFTED_HEIGHT_PX, topSeatTransition } from './primitives';
import { stageCellsControlStands, useStageCellsDisclosed } from './stageCellsDisclosure';
import { useCellDisplayRuntime } from '../../tweaks/cellDisplay';
import StatusStrip, {
  PhoneMenuContent,
  STATUS_STRIP_HEIGHTS,
  type BuildInfo,
  type HudPanelControl,
} from './StatusStrip';
// ⚠️ From the hook's own file, and never re-exported through `StatusStrip`.
// `HudOverlay.clock.test.tsx` replaces that module with a default-only
// counting factory, so a named import taken from it would arrive `undefined`
// in exactly the suite that renders this component the most.
import {
  STATUS_STRIP_FOLD_ESTIMATE_QUERY,
  useStatusStripFold,
} from './useStatusStripFold';
import BlockchainReadout, {
  type ChainReadout,
  CHAIN_PANEL_DENSE_WIDTH_PX,
  CHAIN_PANEL_WIDTH_PX,
} from './BlockchainReadout';
import BlockCadenceEcg from './BlockCadenceEcg';
import DaoStatePanel from './DaoStatePanel';
import { canRenderDaoStateReadout } from './DaoStateReadout';
import NetworkPanel from './NetworkPanel';
import BackfillBar, { REPLAY_PLATE_MAX_WIDTH_PX, REPLAY_PLATE_SIDES_PX } from './BackfillBar';
import BootSequenceBanner from './BootSequenceBanner';
import StageComposingBanner from './StageComposingBanner';
import { TOP_BAND_HEIGHT } from './TopBand';
import { createStageComposeWatch, sampleStageCompose } from '../../boot/stageCompose';
import CellsPanel from './CellsPanel';
import StageCapacityPanel from './StageCapacityPanel';
import RenderStatsPanel from './RenderStatsPanel';
import { useCellChurn } from './useCellChurn';
import WarningBar, { WARNING_BAR_HEIGHT, warningBarStanding } from './WarningBar';
import { REDUCED_MOTION_QUERY, useReducedMotion } from './useReducedMotion';
import { useMediaQuery } from './useMediaQuery';
import {
  deriveStreamHealthPhase,
  deriveStreamHealthSummary,
  joinStreamChannels,
  streamInterruptedChannels,
  streamOutageEarnsRecovery,
  type StreamHealthChannels,
} from '../../derives/streamHealth.derive';
import StreamHealthBanner from './StreamHealthBanner';
import { useHudClockMs, useHudClockSelector } from './hudClock';
import { invalidateHudOcclusionRects } from '../hudOcclusion';
import { useHudCameraFrame, type HudCameraFrame } from './useHudCameraFrame';
import { useHudLayoutClass, usePhoneDock } from './hudLayoutClass';
import PhoneHud from './PhoneHud';
import PanelSheet, { SheetZoom, type PhoneSheetDescription } from './PanelSheet';
import { MODULE_TABS_HEIGHT_PX } from './ModuleTabs';
import {
  isPhoneMenuInstrumentId,
  PHONE_SHEET_COMMON_MEASURE_PX,
  phoneSheetBandPlate,
  phoneSheetTakesAcrossPx,
  type PhoneSheetBox,
  type PhoneSheetId,
} from './phoneSheet';
import {
  deriveModuleTabs,
  MODULE_TAB_IDS,
  type ModuleTab,
  type ModuleTabId,
} from '../../derives/moduleTabs.derive';

// We're "syncing" (catching up, benign) if the node is in IBD, our tip trails the
// network best-known by more than a couple of blocks, or most peers are ahead of us.
const SYNC_LAG_THRESHOLD = 2; // blocks behind best-known before we count as syncing
const SYNC_AHEAD_RATIO = 0.5; // fraction of peers ahead of our tip = we're behind

// `fontFamily` is on the ROOT for a reason that took a scan to find (report
// F, F-3): a HUD element that names no face inherits the BODY's, and
// `index.html` sets the body to `ui-monospace, monospace` — the OS monospace,
// which carries no `◇`. Two of them were drawing in it, in the two components
// that sit closest to the frame (`BackfillBar`'s tell glyph and `TopBand`'s),
// and nothing said so: they looked like every other HUD element on screen
// because the fallback happened to be a monospace too.
//
// One line here covers every inheritor, including the ones nobody has written
// yet, and it is `mono` because that is what a HUD leaf that says nothing is
// asking for — the readout voice. A leaf that wants a different one still says
// so; this is the floor, not a decision taken away from it.
//
// ——— And the frame stands inside the SAFE AREA, not inside the viewport ———
//
// `ui-app/index.html` asks for `viewport-fit=cover`. That is a promise to
// paint edge to edge and a debt taken on in the same breath: the page is then
// handed the whole screen INCLUDING whatever a system surface is sitting on,
// and the only thing it gets back is a measurement of where those parts are
// (`env(safe-area-inset-*)`). iPadOS 26 Safari floats its toolbar OVER the
// page rather than standing above it, and 2026-09-09 measured what the unpaid
// debt costs: on an 11" iPad in landscape the toolbar covers the page's top
// ~33 px, so all 36 px of the status strip sat under it and the only thing
// that reached the screen was its 1 px accent rail. Every control the
// instrument has — the PANELS menu, the stage-cells slider, the quality
// selector, the ckbadger chip, both links — lives in that row, so an iPad
// could read the HUD and touch none of it.
//
// All four sides, because it is one reason and not four: a rail standing
// 14 px off the page edge (`RAIL_INSET_PX`) is measuring from an edge the
// reader can SEE, and on a covered edge that measurement is a fiction. On a
// desktop every inset resolves to `0px` and this is `inset: 0` again, pixel
// for pixel — the rule costs nothing where nothing is covered.
//
// ⚠️ The CANVAS underneath is deliberately NOT inset. The ground the galaxy
// is painted on is meant to run under the system's chrome, full bleed; it is
// the instrument's READINGS that move in. And this is the HUD frame only:
// `INSPECTION_LAYER_STYLE` (`sceneInspection.tsx`) stays at `inset: 0` because
// a card is placed by its cell's PROJECTED screen position, so insetting that
// layer would slide every card off the thing it points at.
const ROOT_STYLE: CSSProperties = {
  position: 'fixed',
  top: 'env(safe-area-inset-top, 0px)',
  right: 'env(safe-area-inset-right, 0px)',
  bottom: 'env(safe-area-inset-bottom, 0px)',
  left: 'env(safe-area-inset-left, 0px)',
  zIndex: 15,
  pointerEvents: 'none',
  userSelect: 'none',
  overflow: 'hidden',
  fontFamily: HUD_FONTS.mono,
};
// The scan lines are the first thing the root paints and the only thing under
// them is the root's own transparent ground: every band, rail and panel below
// carries a z-index or arrives later in the tree, so all of them paint above.
// No blend mode, therefore — an `overlay` against a zero-alpha backdrop
// resolves to the plain source-over already written here, and asking for one
// costs the compositor an isolated full-viewport blending group per frame.
//
// ⭐ AND THEY STAY UNDER REDUCED MOTION (D-11, and `MOTION_POLICY` in
// `hudTheme.ts`). This layer used to be removed for a visitor who asked for
// stillness, which was the policy exactly inverted: it is a static gradient —
// it does not move, it has never moved, and there is nothing in it to stop —
// while twelve thousand cells kept spinning under it (report E, E-6).
// Reduced motion is about MOTION. Texture is what the instrument is made of,
// and taking it away turned the request into a different, quieter HUD nobody
// asked for.
const SCAN_STYLE: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none', background: `repeating-linear-gradient(0deg,${rgba(HUD_COLORS.heroInk, 0.035)} 0 1px,transparent 1px 3px)`, opacity: 0.5 };
/** How far each rail stands off the page edge. One number: the two rails are
 *  one frame, and the collapse rule below measures the stage BETWEEN them. */
const RAIL_INSET_PX = 14;
// Right-edge MESH RAIL: the CELL zone stacked over the PEER zone, right-anchored.
// Each zone is a flex row [detail | mesh] (network detail fans LEFT of its mesh); the
// rail is a flex column so the zones stack and details top-align to their mesh
// with no height math. Panels flow via PANEL_FLOW (position:relative) instead of
// self-positioning. Container shrink-wraps and pins its right edge, so the meshes
// never shift when a detail appears — the row just grows leftward.
const MESH_RAIL_STYLE: CSSProperties = { position: 'absolute', top: 42, right: RAIL_INSET_PX, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' };
/** The mesh rail's scroller: the column the summaries stack in. */
const MESH_RAIL_SCROLLER_STYLE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-end' };
const LEFT_PANEL_GAP_PX = 12;
// Left HUD layout: the upper information cluster may scroll, while PULSE uses an
// auto margin as a true bottom-left anchor. The two regions share one bounded
// flex column, so an unusually tall CKB/DAO readout can never overlap ECG·04.
const LEFT_HUD_STYLE: CSSProperties = { position: 'absolute', left: RAIL_INSET_PX, bottom: 14, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start', minHeight: 0 };
// The cluster stretches to reserve the vertical space above PULSE. It must
// stay click-through: otherwise its transparent tail intercepts CellGalaxy
// pointer events far below the actual CKB / DAO panels. Each panel stands in
// a scroll pane of its own (`RailPane`), so a short viewport scrolls the panel
// instead of clipping it — and a pane takes the pointer only while it does
// (`HUD_RAIL_POINTER_RULES`, T34a): the panel's ground is the stage's.

const CHAIN_CLUSTER_STYLE: CSSProperties = { display: 'flex', flex: '1 1 auto', flexDirection: 'row', gap: LEFT_PANEL_GAP_PX, alignItems: 'flex-start', minHeight: 0, maxWidth: '100%', overflowX: 'auto', overflowY: 'hidden', overscrollBehavior: 'contain', scrollbarWidth: 'thin', scrollbarColor: `${rgba(HUD_COLORS.orange, 0.35)} transparent`, pointerEvents: 'none' };

// ——— A SHORT RAIL KEEPS CKB·01'S HEAD —————————————————————————————————————
//
// The rail is one bounded column: the chain cluster above, the bottom stack
// (DAO·05 over ECG·04) pinned to the floor. The stack used to be `0 0 auto` —
// it never gave a pixel — so on a rail shorter than the two of them the
// cluster alone gave way, all the way to zero: measured on a phone on its side
// (852×393) CKB·01 had NO height, and the 342 px stack still ran 37 px of
// PULSE past the bottom of a 282 px rail. Now the stack gives way too — its
// DAO pane is a scroller, so that is the pane that shrinks — and the cluster
// never gives up the panel's head.
/** CKB·01's head: the panel's top padding, its title, the title's margin and
 *  the tip row — the panel's name and the one number it exists to show.
 *
 *  The 13 and the 11 are `HudPanel`'s padding and `PanelHeader`'s margin,
 *  restated for the reason `HUD_PANEL_FRAME_PX` is (a test reads both off the
 *  rendered panel); the 19 is the title's line box at `panelTitle` in the
 *  display face, measured live (headless Chromium, fonts loaded, `4fb88e78`).
 *  At the folded measure `COMMON KNOWLEDGE BASE` takes two lines — 87 px in
 *  all; at the full one, one — 68. */
const HUD_PANEL_PAD_TOP_PX = 13;
const PANEL_HEADER_GAP_PX = 11;
const CHAIN_TITLE_LINE_PX = 19;
function chainPanelHeadPx(folded: boolean): number {
  return HUD_PANEL_PAD_TOP_PX
    + (folded ? 2 : 1) * CHAIN_TITLE_LINE_PX
    + PANEL_HEADER_GAP_PX
    + STAT_ROW_LIFTED_HEIGHT_PX.hero;
}
const CHAIN_CLUSTER_HEAD_STYLE: Record<'full' | 'folded', CSSProperties> = {
  full: { ...CHAIN_CLUSTER_STYLE, minHeight: chainPanelHeadPx(false) },
  folded: { ...CHAIN_CLUSTER_STYLE, minHeight: chainPanelHeadPx(true) },
};
/** The bottom stack: pinned to the rail's floor by its auto margin while there
 *  is room, and shrinkable when there is not. */
const BOTTOM_STACK_STYLE: CSSProperties = { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: LEFT_PANEL_GAP_PX, alignItems: 'flex-start', minHeight: 0, maxWidth: '100%', flex: '0 1 auto' };
/* DAO·05's pane is the part of the stack that gives way: it already scrolls,
 * and ECG·04 under it is a strip chart that cannot
 * (`RAIL_PANE_SHRINKING_VIEWPORT_STYLE`). */
const PANEL_FLOW: CSSProperties = { position: 'relative' };
const PULSE_ANCHOR_STYLE: CSSProperties = { position: 'relative', flex: '0 0 auto', maxWidth: '100%' };
// The panel widths are constants, so their flow styles are constants too: a
// memoized panel handed a fresh `{ ...PANEL_FLOW, width }` per render is not
// memoized at all.
const CHAIN_PANEL_STYLE: CSSProperties = { ...PANEL_FLOW, width: `min(${CHAIN_PANEL_WIDTH_PX}px, ${viewportMinusSafeArea('width', 58)})` };
const CHAIN_PANEL_DENSE_STYLE: CSSProperties = { ...PANEL_FLOW, width: `min(${CHAIN_PANEL_DENSE_WIDTH_PX}px, ${viewportMinusSafeArea('width', 58)})` };
// ECG·04 is the lower companion to CKB·01, not a footer for the whole
// CKB + DAO cluster. Keep their outer edges aligned even when DAO·05 is
// visible or CKB·01 is temporarily hidden from the panel menu.
const PULSE_PANEL_STYLE: CSSProperties = { ...PANEL_FLOW, width: `min(${CHAIN_PANEL_WIDTH_PX}px, ${viewportMinusSafeArea('width', 58)})` };
const PULSE_PANEL_DENSE_STYLE: CSSProperties = { ...PANEL_FLOW, width: `min(${CHAIN_PANEL_DENSE_WIDTH_PX}px, ${viewportMinusSafeArea('width', 58)})` };
// ——— A phone's sheet lays every panel out at one measure at least (O-12) ———
// The collapsed-rail style each panel already wears, plus `min-width` at the
// common measure (CKB·01's): CSS takes the larger of the two, which is
// `phoneSheetPanelMeasure` — so PEER·02, CELL·03 and GL·08 fill CKB·01's
// measure and read at its scale, and STAGE·07 keeps its own wider one. Their
// own `width` is untouched: they are still the panels a collapsed rail draws.
const SHEET_MEASURE: CSSProperties = { minWidth: PHONE_SHEET_COMMON_MEASURE_PX };
const SHEET_CHAIN_PANEL_STYLE: CSSProperties = { ...CHAIN_PANEL_DENSE_STYLE, ...SHEET_MEASURE };
const SHEET_PULSE_PANEL_STYLE: CSSProperties = { ...PULSE_PANEL_DENSE_STYLE, ...SHEET_MEASURE };
const SHEET_PANEL_FLOW: CSSProperties = { ...PANEL_FLOW, ...SHEET_MEASURE };

/** What a `HudPanel` adds around its declared measure: `13px 15px` of padding
 *  on a box that is not `border-box`, so 30 px of width. Restated here rather
 *  than imported as a style — the primitive states it as a CSS shorthand, and
 *  the arithmetic below needs a number. A test renders a `HudPanel` and fails
 *  if the two ever disagree. */
const HUD_PANEL_FRAME_PX = 30;
/** The mesh rail's own measure, restated from `CellsPanel` / `NetworkPanel`
 *  (which state it twice between them). Same bargain as the frame above: the
 *  toll is a test that renders both panels and reads the width they actually
 *  set. */
const MESH_PANEL_WIDTH_PX = 302;

/** The page the two rails take when neither has collapsed: an inset, a chain
 *  panel and its frame on the left; a mesh panel and its frame and an inset on
 *  the right. 730 px, at every viewport — which is the whole trouble. */
const RAILS_FULL_WIDTH_PX = RAIL_INSET_PX * 2
  + (CHAIN_PANEL_WIDTH_PX + HUD_PANEL_FRAME_PX)
  + (MESH_PANEL_WIDTH_PX + HUD_PANEL_FRAME_PX);

/** The stage an INSTRUMENT needs to stand beside the thing it points at: the
 *  widest of them, the tether the placement leaves between an instrument and
 *  its entity, and a margin so it lands on stage rather than flush against a
 *  rail. `cellConstellationFrame.CONSTELLATION_WIDTH.analysis` and
 *  `sceneInspection.INSPECTOR_GAP_PX` are the two authorities; both are
 *  restated here and both are tolled by a test that imports them.
 *
 * ⚠️ Restated, not imported, and the reason is A1's: `INSPECTOR_GAP_PX` lives
 * in `sceneInspection.tsx`, which pulls in `@react-three/fiber`. The DOM-only
 * HUD root does not acquire an R3F import to say how wide an instrument is.
 *
 * ⭐ IT WAS A WHOLE CARD (728) UNTIL THE INSTRUMENTS CAME APART (2026-09-10),
 * and it is deliberately NOT the widest one of them now.
 *
 * The register alone is 440, and stating the requirement as 440 was the first
 * cut of this — measured, it takes a 1,280 page's stage from 57 % to 43 %,
 * because the rails then stay up on every page between the two thresholds and
 * the walk has 550 px of hole to seat three panels in. What actually has to fit
 * beside a cell is the pair that shares a side of it: the register and the
 * specimen, `CONSTELLATION_MIN_GAP_PX` apart. The reader takes the other side.
 *
 * So 736, which is what that pair measures, and the number barely moved —
 * which is the honest answer, because the constellation covers about as much
 * of a narrow stage as the card did. It is spread differently, not smaller. */
const RAILS_COLLAPSE_CARD_PX = 440 + 16 + 280;
const RAILS_COLLAPSE_TETHER_PX = 42;
const RAILS_COLLAPSE_MARGIN_PX = 24;
const RAILS_COLLAPSE_HOLE_PX = RAILS_COLLAPSE_CARD_PX
  + RAILS_COLLAPSE_TETHER_PX
  + RAILS_COLLAPSE_MARGIN_PX;

/** The widest page whose rails collapse: the one where the stage between two
 *  FULL rails is a pixel short of holding a card beside its cell. `max-width`
 *  is inclusive, hence the −1; a page one pixel wider keeps its rails and
 *  still has room. */
const RAILS_COLLAPSE_MAX_WIDTH_PX = RAILS_FULL_WIDTH_PX + RAILS_COLLAPSE_HOLE_PX - 1;
const RAILS_COLLAPSE_QUERY = `(max-width: ${RAILS_COLLAPSE_MAX_WIDTH_PX}px)`;

export {
  chainPanelHeadPx,
  HUD_PANEL_FRAME_PX,
  MESH_PANEL_WIDTH_PX,
  RAILS_FULL_WIDTH_PX,
  RAILS_COLLAPSE_HOLE_PX,
  RAILS_COLLAPSE_MARGIN_PX,
  RAILS_COLLAPSE_MAX_WIDTH_PX,
};

/** The stream banner with its own clock: its `LAST FRAME` age is the one
 *  reading in the top slot that changes every second, so the summary is
 *  derived here, in a leaf, and the overlay renders nothing for the tick.
 *
 *  It is mounted only while a channel is INTERRUPTED, which is the phase the
 *  root has already read without a clock. The banner prints nothing on `live`
 *  — it returned null there — so mounting it anyway bought a session-long
 *  subscription to the second: a leaf render, a whole summary derived and a
 *  banner rendered every tick, for a page that is well. */
function LiveStreamHealthBanner({ channels, reducedMotion, top, presence, recovered }: {
  channels: StreamHealthChannels;
  reducedMotion: boolean;
  top: number;
  presence: PresencePhase;
  /** The channels of an outage that has just ended, while the band says so. */
  recovered: ReadonlyArray<keyof StreamHealthChannels> | null;
}) {
  const nowMs = useHudClockMs();
  const summary = useMemo(
    () => deriveStreamHealthSummary(channels, nowMs),
    [channels, nowMs],
  );
  // The band on its way out (C-6) says what it said last: the channel that let
  // it go is live, and the banner prints nothing on `live`, so a band that
  // read the live summary while it faded would empty first and leave by a cut.
  const said = useRef(summary);
  if (presence !== 'leaving' || said.current.phase === 'live') said.current = summary;
  // …and a recovery on its way out is still a recovery.
  const saidRecovered = useRef(recovered);
  if (presence !== 'leaving' || saidRecovered.current === null) saidRecovered.current = recovered;
  return (
    <StreamHealthBanner
      summary={said.current}
      reducedMotion={reducedMotion}
      top={top}
      presence={presence}
      recovered={saidRecovered.current}
    />
  );
}

// ⚠️ `sound` IS IN THE REGISTRY AND IS NOT A HUD PANEL. SND·06 is the app-side
// Jukebox chip, and it held a module number the registry's own menu could not
// show — a code says "I am one of the modules", and a module the module list
// does not list is a number wearing a costume (report E, E-11; the user's
// D-14). The visibility lives here with the other seven because the REGISTRY is
// one thing; what the flag reaches is a callback, since the chip is mounted by
// the app.
const HUD_PANEL_IDS = ['chain', 'stage', 'render', 'dao', 'pulse', 'cells', 'peers', 'sound'] as const;
type HudPanelId = typeof HUD_PANEL_IDS[number];
type HudPanelVisibility = Record<HudPanelId, boolean>;
const DEFAULT_PANEL_VISIBILITY: HudPanelVisibility = {
  chain: true,
  // The two dev instruments are opt-in: they dock beside CKB·01 when asked
  // for and cost nothing when not.
  stage: false,
  render: false,
  dao: true,
  pulse: true,
  cells: true,
  peers: true,
  sound: true,
};

/** The rails' answer to "which tabs": none, as one identity. */
const NO_MODULE_TABS: readonly ModuleTab[] = [];

function isHudPanelId(id: string): id is HudPanelId {
  return (HUD_PANEL_IDS as readonly string[]).includes(id);
}

// ——— Boot count-off —————————————————————————————————————————
// A module registry is a list of numbers until you watch it come up. Once per
// session the panels light in module order — CKB·01 → PEER·02 → CELL·03 →
// ECG·04 → DAO·05 → STAGE·07 → GL·08 — so the codes stop being decoration and
// become the order the instrument boots in. It is the same reveal the
// inspection cards perform: every panel is mounted at final geometry on the
// first frame and only the ink arrives, because a reveal that moves layout is
// a reveal that shoves whatever you had started reading.
//
// ⚠️ AND THE ORDER IS THE RAIL'S, NOT A LIST'S. That claim was false on
// screen: the eye read 01 → 03 → 02 → 05 → 04, because CELL·03 stood ABOVE
// PEER·02 on the mesh rail, and a count-off that zig-zags teaches nothing
// (report A, A-7). The right rail is swapped — PEER·02 over CELL·03 — so the
// mesh half now counts down the way it is read.
//
// ⚠️ THE BOTTOM STACK IS NOT, and the difference is the user's D-17 ruling.
// DAO·05 above ECG·04 is a position somebody chose; renumbering the two to
// tidy the count-off would move identities that live in memory notes, tests
// and the PANELS menu for the sake of one ritual. **The codes are identities,
// not positions.** What this order is, then, is the module registry read in
// its own order — which the rail now agrees with for the pair where agreeing
// cost one line of JSX.
// ⚠️ `sound` is deliberately absent: the count-off lights the panels the HUD
// itself brings up, and the chip is neither on a rail nor drawn by this file.
const BOOT_MODULE_ORDER: readonly HudPanelId[] = [
  'chain', 'peers', 'cells', 'pulse', 'dao', 'stage', 'render',
];
/** One module per beat, and the beat is `HUD_MOTION.flip` — a module coming
 *  up is a state change with no travel, which is the rung's whole definition.
 *  Seven beats plus the reveal the last one takes to finish arriving lands the
 *  ritual just inside 1.1s; a default boot (STAGE·07 / GL·08 off) counts to
 *  four and is done in well under a second. It was 130, ten off the rung and
 *  a number nothing else in the HUD wore (E1). */
const BOOT_SLOT_MS = HUD_MOTION.flip;
/** Where the beat counter stands once the count-off has finished: past every
 *  slot there is or could be, so a module that arrives afterwards is lit and
 *  no later arrival can make the count run again. */
const BOOT_COUNT_OVER = Number.POSITIVE_INFINITY;

// ——— Boot readout linger ————————————————————————————————————
/** How long the finished boot sequence keeps the top slot after its last line
 *  ticks over. The whole trail lit is the only frame in which a visitor can see
 *  what actually happened while they waited, and on a fast local boot that
 *  frame would otherwise last a few milliseconds. Nothing waits on it — the
 *  galaxy has been on screen behind the band since `first_light`. Skipped
 *  entirely under reduced motion, where a banner that outstays its state is
 *  just a banner that will not leave. */
const BOOT_READOUT_LINGER_MS = HUD_MOTION.linger;

/** Does this session want the ritual at all? Read once, synchronously, from
 *  the same query `useReducedMotion` seeds itself with — that hook answers on
 *  the first committed frame now (E2), so this could read the hook; it does
 *  not, because the ritual is a decision the session makes ONCE and a hook
 *  that flips mid-session would restart a count-off that is already over.
 *  `bootRitual` below is what tracks the live setting.
 *
 *  ⚠️ Not `mediaQueryMatches` inverted: no `matchMedia` at all (jsdom, an
 *  ancient browser) is not a request for stillness, and the helper answers
 *  `false` for "cannot ask" — which would read here as "wants motion stopped".
 *  Spelled out rather than negated. */
function prefersFullMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return true;
  return !window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function isModuleTabId(id: PhoneSheetId | null): id is ModuleTabId {
  return id !== null && (MODULE_TAB_IDS as readonly string[]).includes(id);
}

/** MENU's sheet: its name, and the cyan edge the mock draws it with (MENU is
 *  chrome, not an instrument). */
const MENU_SHEET: PhoneSheetDescription = {
  label: 'MENU',
  closeTitle: 'Close MENU',
  accent: HUD_COLORS.cyanWire,
};

function HudOverlay({ chain, peers, localNode, hostedName, cellsStats, stageScripts, cellPopulation, cellCount, cellCapacity, enrichmentSource, assetEcosystem, protocolEra, daoState, activityFeed, transactionHorizon, networkAtlas, scriptRegistry, scriptFamilyCensus, backfill, streamHealth, build, topBarActions, colonyCount, producerView, onSoundVisibleChange, onCameraFrame, phoneSheet, onPhoneSheetChange, onPhoneSheetBox, onSoundSheetSlot }: {
  chain: ChainEntry; peers: Peer[]; localNode: ChainNode | undefined; cellsStats: CellsStats;
  /** Public service name; the tab continues to report the observed tip. */
  hostedName?: string;
  /** The staged set counted by script identity, for the panel named after it.
   *  A different scope from `cellsStats.scripts`, which the backend counts
   *  over its whole retained window; the two never share a bar. */
  stageScripts?: ScriptCensus;
  /** How much of the Cell set this dashboard has individualized, and at what
   *  scope. Omitted by a consumer that derives none; the panel is then absent
   *  rather than guessing. */
  cellPopulation?: CellPopulationFieldModel | null;
  /** Records available to CellGalaxy before the top-bar display cap. */
  cellCount?: number;
  /** Resolved server live-Cell cap exposed to the top-bar controller. */
  cellCapacity?: number;
  enrichmentSource?: EnrichmentSourceStatus;
  assetEcosystem?: AssetEcosystemRecord | null;
  scriptRegistry?: ScriptRegistryRecord | null;
  scriptFamilyCensus?: ScriptFamilyCensusRecord | null;
  protocolEra?: ProtocolEraRecord | null;
  daoState?: DaoStateRecord | null;
  activityFeed?: ActivityFeedRecord | null;
  transactionHorizon?: TransactionHorizonRecord | null;
  networkAtlas?: NetworkAtlasRecord | null;
  backfill?: ActiveReplayProgress | null;
  /** Browser transport health for the independent chain and cells streams.
   * Kept separate from node sync/IBD so a frozen dashboard cannot look
   * nominal, and a syncing node is not mislabeled as a broken connection. */
  streamHealth?: StreamHealthChannels;
  build?: BuildInfo;
  /** Product-owned controls inserted into the shared status strip. */
  topBarActions?: ReactNode;
  /** Whole inferred-colony node count — a count of what the scene draws, so
   *  it reads in the stage instrument and not in the peer mesh summary. */
  colonyCount?: number;
  /** SND·06's switch, because the module it names is mounted by the app.
   *  The registry stays here — one list, one menu, one "diverged" reading —
   *  and this is the one entry whose flag has to travel back out. */
  onSoundVisibleChange?: (visible: boolean) => void;
  /** Measured rail footprint, available before the scene's first paint and
   *  updated only for viewport or user-selected panel-layout changes. */
  onCameraFrame?: (frame: HudCameraFrame) => void;
  /** Who has been making the chain's blocks lately, with the window every
   *  share is measured over. Chain-derived and local-first — it needs no
   *  crawler — so it reads in the peer mesh beside the other network facts. */
  producerView?: BlockProducerView | null;
  /** What a phone's one sheet slot holds, when the host owns it — the app
   *  does, because a tap on its stage closes the sheet and opening one clears
   *  its selection. Omitted, the overlay keeps the slot itself. */
  phoneSheet?: PhoneSheetId | null;
  /** Every change of the slot — a tab, MENU, a MENU row, the ×, Escape, or the
   *  page leaving the phone class — whether or not the host owns it. */
  onPhoneSheetChange?: (id: PhoneSheetId | null) => void;
  /** Where the open sheet stands, in the camera frame's coordinates (the
   *  canvas's), or `null` with no sheet open — what the app's camera slides
   *  the stage by (`stageViewOffset`). */
  onPhoneSheetBox?: (box: PhoneSheetBox | null) => void;
  /** SND·06's slot in a phone's sheet — the node the app mounts its player
   *  into on a phone. The sheet keeps it in the document whether or not
   *  SND·06 is the open sheet, so closing the surface never stops the music
   *  (O-9); `null` when there is no phone sheet to hold it. */
  onSoundSheetSlot?: (el: HTMLDivElement | null) => void;
}) {
  useEffect(() => { injectHudTheme(document); }, []);

  const reduced = useReducedMotion();

  // The page's own boot record. The store is module-level and lives in this
  // package, so the slot arbitration below needs nothing from the app — and one
  // subscription here serves both the decision and the banner.
  const boot = useBootSequence();
  const [bootLingering, setBootLingering] = useState(false);
  const bootWasActive = useRef(false);
  useEffect(() => {
    if (boot.active) { bootWasActive.current = true; return; }
    // A HUD that mounted after the record closed has nothing to hold: it never
    // showed the sequence, so there is no last frame of it to let anyone read.
    if (!bootWasActive.current || reduced) return;
    setBootLingering(true);
    const id = setTimeout(() => {
      bootWasActive.current = false;
      setBootLingering(false);
    }, BOOT_READOUT_LINGER_MS);
    return () => clearTimeout(id);
  }, [boot.active, reduced]);
  // The fullscreen startup layer hands off on the first completed main-scene
  // draw. Diagnostic phases may continue afterwards (fabric, data plane,
  // first-light smoothness), but they must not suppress normal runtime bands.
  const bootReadoutVisible = !boot.viewPresented && (boot.active || bootLingering);

  // The boot readout's second chapter. A freshly started server announces its
  // dashboard before its composition is back — so the page it auto-opens boots
  // against a placeholder world, and the Cells, edges and bridges that arrive
  // afterwards used to sprout with nothing on screen naming them. The boot
  // record itself must not be held open for that (it reports what the PAGE
  // did, and on a cold server the composition converges for minutes), so the
  // band changes chapter instead: same slot, same object, one word different.
  // `boot/stageCompose.ts` owns the decision; a resolved watch stops the
  // sampling interval and is terminal for the session.
  const [stageCompose, setStageCompose] = useState(createStageComposeWatch);
  const stagedLive = cellPopulation?.stagedLive ?? null;
  const stageBudget = cellPopulation?.stageBudget ?? null;
  const stageCurated = cellPopulation?.stagedResidentLive ?? null;
  const stageComposed = cellPopulation?.stagedCurated ?? false;
  const stageComposedAtMs = cellPopulation?.stageComposedAtMs ?? null;
  useEffect(() => {
    if (stageCompose.phase === 'resolved') return undefined;
    const sample = () => setStageCompose((watch) => sampleStageCompose(watch, {
      nowMs: Date.now(),
      stagedLive,
      budget: stageBudget,
      curatedLive: stageCurated,
      composed: stageComposed,
      composedAtMs: stageComposedAtMs,
    }));
    sample();
    // The settle resolve needs time to pass, not props to change — but only
    // once there is something to sample. The watch cannot leave `idle`
    // without a count, and a number that has not arrived is not evidence of
    // anything, so a page that never gets a model — a Lab, a HUD harness, a
    // snapshot that failed — was asking once a second for its whole life to
    // be told nothing again. The first count moves `stagedLive`, which this
    // effect is keyed on, so the second starts where it means something.
    if (stagedLive === null) return undefined;
    const id = setInterval(sample, 1_000);
    return () => clearInterval(id);
  }, [
    stagedLive,
    stageBudget,
    stageCurated,
    stageComposed,
    stageComposedAtMs,
    stageCompose.phase,
  ]);

  // Below ~1100px the rail's summaries would crowd the left-hand panels, so it
  // narrows and scrolls instead of fanning. Tunable breakpoint, and the RAIL'S
  // alone: it used to fold the top bar as well, next to a flat `1280px` query
  // that existed so "the control-dense top bar reflows before the panel rail
  // does". That was an ordering wish rather than a measurement, and it is what
  // folded every iPad but the 13" in landscape — the strip's one row wants
  // ~1,079 px and an 11" iPad hands it 1,194. The strip has its own reason to
  // fold now, and it reads it off the row (below).
  const narrowRail = useMediaQuery('(max-width: 1100px)');
  // …and at a width of its own the rails themselves collapse: the mesh panels
  // drop to a header, a hero and one row, and CKB·01's three lower sections
  // fold to their headers and their counts. Its own query rather than a share
  // of the top bar's: what the strip does with its controls and what a rail
  // does with a stage are two decisions, and they will not always break at one
  // number.
  //
  // The number is DERIVED and not chosen (`RAILS_COLLAPSE_MAX_WIDTH_PX`,
  // 1,523 px today). The first cut of this rule was a flat `1280px`, picked
  // because 1,280 was the laptop stage the round put in scope; but what a rail
  // owes the stage is not a screen size, it is a clearance. A card stands
  // BESIDE the cell it points at, and it can only do that if the stage between
  // the rails can hold card + tether + margin. So the rails collapse exactly
  // when they would otherwise take that away — at `25c7d5a` a 1,440 px page
  // left 710 px of stage for a 728 px card, and the card had nowhere to be but
  // on top of a rail.
  //
  // ⚠️ It is a step, and an honest reading owns it: two rail measures and one
  // threshold mean the stage GROWS by 164 px as the page narrows past 1,524,
  // and the card's own ladder answers that by going wide again. Any collapse
  // rule with two fixed measures has that step somewhere; this one puts it
  // where the alternative is a composition that does not exist — below the
  // threshold a card cannot stand beside its cell at all — rather than where
  // the only loss is some clear stage.
  const railsCollapsed = useMediaQuery(RAILS_COLLAPSE_QUERY);
  // ——— AND BELOW ALL OF THAT, NO RAILS AT ALL ——————————————————————————
  //
  // The HUD's one branch (`hudLayoutClass.ts` argues the numbers): a phone, in
  // portrait or on its side, wears `PhoneHud` in place of the rails and the
  // strip. Everything else in this body — the boot count-off, the occlusion
  // invalidation, the camera frame, the bands, the alarm, the backfill
  // readout — is one contract for both, and the rails, the probe and the fold
  // stand exactly as they did wherever the answer is `rails`.
  const layoutClass = useHudLayoutClass();
  const phone = layoutClass === 'phone';
  const phoneDock = usePhoneDock();
  // ——— What a phone's one sheet slot holds ———————————————————————————————
  //
  // One instrument at a time (R1): a module tab, MENU, or an instrument MENU
  // opens (O-9) — one state, so opening any of them closes whatever was open.
  // The app owns it when it passes `phoneSheet` (its stage closes the sheet,
  // O-10, and a sheet opening clears its selection); otherwise the overlay
  // keeps it. Either way every change is announced, and the rails have no
  // slot at all.
  const [ownPhoneSheet, setOwnPhoneSheet] = useState<PhoneSheetId | null>(null);
  const sheetControlled = phoneSheet !== undefined;
  const sheet = phone ? (sheetControlled ? phoneSheet : ownPhoneSheet) : null;
  const setSheet = useCallback((next: PhoneSheetId | null) => {
    if (!sheetControlled) setOwnPhoneSheet(next);
    onPhoneSheetChange?.(next);
  }, [sheetControlled, onPhoneSheetChange]);
  const pressModuleTab = useCallback((id: ModuleTabId) => {
    setSheet(sheet === id ? null : id);
  }, [setSheet, sheet]);
  const pressMenu = useCallback(() => {
    setSheet(sheet === 'menu' ? null : 'menu');
  }, [setSheet, sheet]);
  const openInstrument = useCallback((id: string) => {
    if (isPhoneMenuInstrumentId(id)) setSheet(id);
  }, [setSheet]);
  const closeSheet = useCallback(() => { setSheet(null); }, [setSheet]);
  // A page that stops being a phone has no slot: what it held is closed, so
  // the host that owns it is not left holding a sheet nothing draws.
  const slotHeld = (sheetControlled ? phoneSheet : ownPhoneSheet) !== null;
  useEffect(() => {
    if (!phone && slotHeld) setSheet(null);
  }, [phone, slotHeld, setSheet]);
  // Escape closes the sheet — after anything further in has had it: a modal
  // that claims Escape in capture (the Jukebox's player) prevents it.
  useEffect(() => {
    if (sheet === null) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setSheet(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheet, setSheet]);
  const moduleTabsRef = useRef<HTMLDivElement>(null);
  // ——— And the top bar folds for want of room, which is a measurement ———
  //
  // `useStatusStripFold` owns the rule and argues it in full; what happens
  // here is that the overlay renders the strip a second time as a hidden
  // PROBE (below), hands the hook the probe's box and its own — the strip
  // spans this root, so the root's `clientWidth` is the room the row has —
  // and folds when what the row wants no longer fits. Until a box has been
  // laid out the hook answers with the estimate, which is the same query the
  // boot band in `index.html` runs, so the band and the strip stand at the
  // same height across the handover.
  //
  // ⚠️ The phone class still ORs in (below), and it is not the same kind of
  // statement. The phone's bar is one 44 px row with MENU — a design for a
  // touch screen, not an answer to a fit question — so it stays a media query
  // and wins over the measurement.
  const rootRef = useRef<HTMLDivElement>(null);
  // The box the camera's frame is stated in: the full-bleed host the canvas
  // fills. This root stands inside the safe area and the canvas does not, and
  // the overlay is mounted BESIDE the Canvas, in the Canvas's own host
  // (`#root` in `ui-app`, 100vw × 100dvh) — so that host is this root's
  // parent. Read through the ref at measuring time, never cached.
  const stageRef = useMemo(() => ({
    get current(): HTMLElement | null { return rootRef.current?.parentElement ?? null; },
  }), []);
  const leftRailRef = useRef<HTMLDivElement>(null);
  // WHAT CKB·01 PRINTS OFF THE CHAIN, and nothing else that rides along with
  // it. `chain` is shallow-cloned by every batch that touches the entity — a
  // mempool tick, a peer refresh, a transaction, an enrichment status — and
  // the panel re-rendered for all of them, re-deriving its three enrichment
  // sections each time for records that had not moved (report L4-3).
  const chainReadout = useMemo<ChainReadout>(() => ({
    tip: chain.tip,
    epoch: chain.epoch,
    mempool: chain.mempool,
    reorgs: chain.reorgs,
    chain_name: chain.chain_name,
    // The two nested objects are listed by the FIELDS they carry, not by
    // identity: a clone that rebuilt `epoch` or `mempool` with the same
    // numbers in it is not news either.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    chain.tip,
    chain.epoch.number,
    chain.epoch.index,
    chain.epoch.length,
    chain.mempool.pending,
    chain.mempool.proposed,
    chain.reorgs,
    chain.chain_name,
  ]);
  const stripProbeRef = useRef<HTMLDivElement>(null);
  // The same two stores the cap control itself subscribes to, read here so the
  // count can be withheld before it ever reaches a strip. Both publish on
  // change only — a tier click, a cap drag — so this costs no render.
  const stageCellsStands = stageCellsControlStands(
    useStageCellsDisclosed(),
    useCellDisplayRuntime().mode,
  );
  const stripEstimate = useMediaQuery(STATUS_STRIP_FOLD_ESTIMATE_QUERY);
  const stripFolded = useStatusStripFold(stripProbeRef, rootRef, stripEstimate);
  const compactTopBar = phone || stripFolded;
  const shortViewport = useMediaQuery('(max-height: 860px)');
  const [panelVisibility, setPanelVisibility] = useState<HudPanelVisibility>(
    DEFAULT_PANEL_VISIBILITY,
  );
  const daoPanelAvailable = canRenderDaoStateReadout(enrichmentSource, daoState);
  const chainPanelVisible = panelVisibility.chain;
  const daoPanelVisible = panelVisibility.dao && daoPanelAvailable;

  // Whether this session performs the boot count-off is settled on the first
  // render (see `prefersFullMotion`); `reduced` then keeps it honest if the OS
  // setting flips mid-session.
  const [bootRitualArmed] = useState(prefersFullMotion);
  const bootRitual = bootRitualArmed && !reduced;
  // The roster is exactly the modules that were on stage when the session
  // opened, in module order. Hidden panels leave no dead slot behind: with
  // STAGE·07 and GL·08 off by default a normal boot counts to four — five once
  // DAO·05 has already validated — and finishes that much sooner. Captured
  // once, so nothing that arrives later can renumber a module mid-count.
  const [bootRoster] = useState<readonly HudPanelId[]>(() => BOOT_MODULE_ORDER
    .filter((id) => (id === 'dao' ? daoPanelVisible : panelVisibility[id])));
  // ⚠️ …AND A MODULE THE SESSION MEANT TO BRING UP IS NOT NEWS. DAO·05's record
  // rides the semantics stream and validates a few milliseconds after this
  // first render, so on an enriched boot it missed the roster every time — and
  // "absent from the roster" used to mean "appears, lit". It stood at full ink
  // through the whole wait while CKB·01 → ECG·04 sat ghosted, so the ritual
  // that exists to say 01 comes up first opened on 05 (report E, E-3). A module
  // whose switch was on when the session opened but whose panel could not stand
  // yet is LATE, not absent: it waits in the ghost with the others and takes one
  // beat after the roster's last slot. The roster is still captured once and
  // never renumbered — a late module counts after it, never inside it. A dev
  // instrument summoned from the menu had its switch off at open, so it is not
  // late; it was never part of this count and still simply appears, lit.
  const [bootLate] = useState<readonly HudPanelId[]>(() => BOOT_MODULE_ORDER
    .filter((id) => panelVisibility[id] && !bootRoster.includes(id)));
  const bootLateStanding = bootLate.some(
    (id) => (id === 'dao' ? daoPanelVisible : panelVisibility[id]),
  );
  /** The count's length: the roster, and one beat more only while a late
   *  module is actually standing to take it — a DAO record that never comes
   *  leaves no dead beat at the end, as a hidden panel leaves none inside. */
  const bootBeats = bootRoster.length + (bootLateStanding ? 1 : 0);
  // The beat that would light the last slot reads the length as it stands when
  // it fires, so a record that lands mid-beat neither restarts the beat nor is
  // dropped. Synced in a layout effect: before any timer can run, and without
  // a render of its own.
  const bootBeatsRef = useRef(bootBeats);
  useLayoutEffect(() => { bootBeatsRef.current = bootBeats; }, [bootBeats]);
  const [bootLit, setBootLit] = useState(0);
  // ——— One clock, and it is the galaxy's ————————————————————————————————
  //
  // The count-off used to start the moment the HUD mounted — when the SNAPSHOT
  // had decoded, before the GL context existed — so the instrument finished
  // "coming up" three to four seconds before the thing it instruments appeared
  // (report E, E-3: the canvas at +1.0 s, the band gone at +5.2 s, the ritual
  // over by +0.9 s). Two count-offs ran at once in two vocabularies: module
  // codes on the rails, phase names in the band, neither reading the other.
  //
  // So the rails wait until the current Canvas has actually presented, with
  // FIRST LIGHT retained as the older smooth-frame diagnostic exit. A panel
  // saying CKB·01 IS UP while the stage behind it is still black would make
  // the instrument lie about its own state.
  //
  // ⚠️ AND IT NEVER WAITS FOREVER, which took two conditions rather than one.
  // A HUD that joined after the page was up sees a record that is no longer
  // active — but a FAILED boot keeps `active` true for the session on purpose
  // ("a boot that reported a fault never completes"), so a record-only gate
  // would leave every panel ghosted for as long as the tab is open. Any fault
  // ends the wait too: the galaxy is not coming, and a HUD that refuses to
  // light is a worse answer than one that lights early.
  //
  // ⚠️ AND THE STAGE IS NOT CLEAR UNTIL THE SHELL HAS GONE. `viewPresented` is
  // the frame the startup layer BEGINS to fade, not the frame it is out of the
  // way: the count used to spend its first two or three beats under a layer
  // still 60–20 % opaque, CKB·01 lighting behind a wordmark dissolving at the
  // centre of the stage — two entrances played at once (report E, E-12). While
  // the page's readout says a shell is standing (`boot.shell`), the count waits
  // for its removal, and neither the first frame, nor FIRST LIGHT, nor a record
  // that completed during the fade ends that wait — only a fault, for the
  // reason above. A page with no shell keeps the exits it always had.
  const galaxyLit = boot.phases.some(
    (phase) => phase.id === 'first_light' && phase.state === 'done',
  );
  const bootFaulted = boot.phases.some((phase) => phase.state === 'failed');
  const shellStanding = boot.shell === 'standing';
  const bootWaiting = bootRitual && !bootFaulted && (shellStanding
    || (!boot.viewPresented && boot.active && !galaxyLit));
  const bootCounting = bootRitual && !bootWaiting && bootLit < bootBeats;
  // One timeout alive at a time, re-armed by its own result: the ritual costs
  // exactly one re-render per module and stops re-arming when the roster runs
  // out, leaving this body with no steady-state heartbeat at all — the 1 Hz
  // clock lives in `hudClock` and reaches only the spans that print it. The
  // beat that lights the last slot closes the count for good (`BOOT_COUNT_OVER`):
  // a late module whose record lands after that is news, and must not reopen a
  // count that has already finished.
  useEffect(() => {
    if (!bootCounting) return;
    const id = setTimeout(() => setBootLit(
      (lit) => (lit + 1 >= bootBeatsRef.current ? BOOT_COUNT_OVER : lit + 1),
    ), BOOT_SLOT_MS);
    return () => clearTimeout(id);
  }, [bootCounting, bootLit]);
  // The label face's 700 is drawn first by a card header, a state chip or a
  // phone's page tag — none of which stands at boot — so it is fetched once the
  // boot has settled (no shell, no count), at the browser's next idle moment,
  // and the first inspection does not swap its headers inside its own reveal
  // (`warmHudFaceAtIdle`, report E, E-8).
  const bootSettled = !shellStanding && !bootWaiting && !bootCounting;
  useEffect(() => {
    if (!bootSettled) return;
    return warmHudFaceAtIdle(document);
  }, [bootSettled]);
  /** One panel wrapper's dress during the count-off. Opacity and pointer-events
   *  only — the wrapper keeps its own geometry and its own pointer contract and
   *  merely borrows the house ghost, so nothing moves while the HUD fills in.
   *  Deliberately *not* `revealStageAttributes`: a card's ghost is a fact the
   *  probe has not read yet and belongs out of the accessibility tree, but a
   *  booting panel is fully readable — flickering it out of that tree for half
   *  a second would be pure hostility. A late module (above) takes the slot
   *  after the roster's last; a module that is neither (a dev instrument
   *  summoned from the menu) was never part of this count and simply appears,
   *  lit. */
  const bootPanelLit = (id: HudPanelId): boolean => {
    if (!bootRitual) return true;
    const rostered = bootRoster.indexOf(id);
    const slot = rostered >= 0 ? rostered : bootLate.includes(id) ? bootRoster.length : -1;
    return !(bootCounting || bootWaiting) || slot < 0 || slot < bootLit;
  };
  const bootPanelStyle = (
    id: HudPanelId,
    base?: CSSProperties,
  ): CSSProperties | undefined => {
    if (!bootRitual) return base;
    const lit = bootPanelLit(id);
    const { opacity, transition } = revealStageStyle(lit);
    // Unlit, the panel is inert; lit, it answers by the rails' one rule.
    return { ...base, opacity, transition, ...(lit ? null : { pointerEvents: 'none' as const }) };
  };
  /** …and on a phone the modules the HUD brings up are its TABS, so the
   *  count-off lights those, in the same order and on the same beat. Keyed on
   *  the ritual's own state, so the ribbon's memo sees one object per beat. */
  const tabBootStyles = useMemo(() => (phone
    ? Object.fromEntries(MODULE_TAB_IDS.map((id) => [id, bootPanelStyle(id)])) as Partial<Record<ModuleTabId, CSSProperties>>
    : undefined),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [phone, bootRitual, bootRoster, bootLate, bootCounting, bootWaiting, bootLit]);

  // ——— A RAIL THAT CHANGES IS NOT A CUT (C-5) ——————————————————————————————
  //
  // Every rail panel was `visible ? <panel/> : null`: summoned from PANELS it
  // stood whole in a frame, dismissed it was gone in a frame, and whatever sat
  // under it in the rail jumped by its height (lane A, 9). Each desktop rail
  // panel now has a presence of its own (`usePresence`): it arrives lit from
  // the ghost on `reveal`, leaves on `flip` and is unmounted after, and
  // `railArrival` says what that asks of its wrapper on top of the count-off's
  // dress. The panels that stay travel to their new places on `seat`
  // (`RailMembershipFlip`, keyed on which panels stand in the rails). A
  // phone's sheet is not a rail and keeps its own rules.
  const railPresence = {
    chain: usePresence(chainPanelVisible),
    stage: usePresence(panelVisibility.stage),
    render: usePresence(panelVisibility.render),
    dao: usePresence(daoPanelVisible),
    pulse: usePresence(panelVisibility.pulse),
    peers: usePresence(panelVisibility.peers),
    cells: usePresence(panelVisibility.cells),
  };
  const railHas = (id: keyof typeof railPresence): boolean => presenceMounted(railPresence[id]);
  const railPanelStyle = (
    id: keyof typeof railPresence,
    base?: CSSProperties,
  ): CSSProperties => ({ ...bootPanelStyle(id, base), ...railArrival(railPresence[id]) });
  // A panel counting in or fading out answers no pointer: its leaves do not
  // opt back in, and its pane does not capture (`HUD_RAIL.inert`, T34a).
  const railPanelAttributes = (id: keyof typeof railPresence) => ({
    'data-presence': railPresence[id],
    ...(railPresence[id] === 'leaving' ? { 'aria-hidden': true } : {}),
    ...(railPresence[id] === 'leaving' || !bootPanelLit(id) ? { [HUD_RAIL.inert]: true } : {}),
  });
  const railMembership = phone
    ? ''
    : `${(['chain', 'stage', 'render', 'dao', 'pulse'] as const).filter(railHas).join(',')}|${(['peers', 'cells'] as const).filter(railHas).join(',')}`;

  // Menu order is module-number order — the codes ARE the registry, so the
  // list reads 01→08 regardless of which rail a panel docks on, and ·06 is in
  // it: the Jukebox chip is app-side but it wears a module code, and a
  // registry that skips one of its own numbers is a registry with a hole in
  // it. Memoized on the
  // visibility record: the strip that renders it is memoized, and a fresh
  // array per render would hand it a new prop every time.
  //
  // ⭐ THE PREFIX NAMES THE SUBJECT, NOT THE FAMILY. ·02 and ·03 shared a
  // `MESH·0x` prefix for as long as their being a PAIR was the interesting
  // thing about them, and it cost both of them the one job a code has: two
  // adjacent panels on the same rail, addressed by strings that differ in a
  // single digit, in a menu where the label is the only thing telling them
  // apart. `PEER·02` and `CELL·03` say which plane each one reads before the
  // label does. Nothing about the pair is lost — they are still the HUD's two
  // meshes, still the only two panels that tint their tag, and the tint is
  // what carries the pairing now, in the two colours the meshes wear on stage.
  const panelControls = useMemo<HudPanelControl[]>(() => [
    {
      id: 'chain',
      code: 'CKB·01',
      label: 'COMMON KNOWLEDGE BASE',
      visible: panelVisibility.chain,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.chain,
    },
    {
      id: 'peers',
      code: 'PEER·02',
      label: 'PEER MESH',
      visible: panelVisibility.peers,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.peers,
    },
    {
      id: 'cells',
      code: 'CELL·03',
      label: 'CELL MESH',
      visible: panelVisibility.cells,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.cells,
    },
    {
      id: 'pulse',
      code: 'ECG·04',
      label: 'PULSE',
      visible: panelVisibility.pulse,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.pulse,
    },
    ...(daoPanelAvailable ? [{
      id: 'dao',
      code: 'DAO·05',
      label: 'NERVOS DAO',
      visible: panelVisibility.dao,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.dao,
    }] : []),
    {
      id: 'sound',
      code: 'SND·06',
      label: 'JUKEBOX',
      visible: panelVisibility.sound,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.sound,
    },
    {
      id: 'stage',
      code: 'STAGE·07',
      label: 'STAGE SAMPLE',
      visible: panelVisibility.stage,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.stage,
    },
    {
      id: 'render',
      code: 'GL·08',
      label: 'RENDER STATS',
      visible: panelVisibility.render,
      defaultVisible: DEFAULT_PANEL_VISIBILITY.render,
    },
  ], [panelVisibility, daoPanelAvailable]);
  const setPanelVisible = useCallback((id: string, visible: boolean) => {
    if (!isHudPanelId(id)) return;
    setPanelVisibility((current) => ({ ...current, [id]: visible }));
  }, []);
  // The rail used to wrap each summary in a zone so a detail card could fan
  // out beside it. Every detail now follows its own entity in scene space, so
  // the summaries are the rail's whole content and need no zone around them.
  // It can still outgrow the viewport when narrow: its height is capped and it
  // is a rail pane (`RailPane`) — the pane takes the pointer only while it
  // overflows, by the one rule both rails answer by (T34a).
  const railRef = useRef<HTMLDivElement>(null);
  const topBarHeight = phone
    ? STATUS_STRIP_HEIGHTS.phone
    : compactTopBar
      ? STATUS_STRIP_HEIGHTS.compact
      : STATUS_STRIP_HEIGHTS.wide;
  // The bar is part of the camera's frame now — the fit keeps the galaxy
  // under it as well as between the rails — so the bar's height is part of
  // the layout the frame is keyed on, and a bar that folds re-measures.
  const stripRef = useRef<HTMLDivElement>(null);
  // …and on a phone, the module tabs: their top is the hole's floor, and the
  // ribbon's height is the dock's, so the dock is part of the layout too.
  // …and whether a rail panel the READER switched off is still LEAVING (T27):
  // it stands in its rail for its `flip` exit, so the frame measured when the
  // reader's choice changes is the rail it is leaving; the frame is read again
  // when the leaving is over, so a rail that empties re-fits the camera (T42).
  // An arrival is laid out in the render that asks for it (`usePresence`), so
  // it needs no second reading. Only the reader's own choice counts (I-a3): a
  // panel that leaves because its data went — DAO·05 stands only while its
  // record validates — is no input, as data that brings a panel in is none.
  const railLeaving = (Object.keys(railPresence) as (keyof typeof railPresence)[])
    .some((id) => railPresence[id] === 'leaving' && !panelVisibility[id]);
  const cameraLayoutKey = `${layoutClass}${phone ? `:${phoneDock}` : ''}:${railsCollapsed}:${topBarHeight}:${HUD_PANEL_IDS.filter((id) => panelVisibility[id]).join(',')}:${railLeaving ? 'leaving' : 'standing'}`;
  useHudCameraFrame(rootRef, leftRailRef, railRef, cameraLayoutKey, onCameraFrame, stripRef, stageRef, moduleTabsRef);
  const prevCond = useRef<EcgCondition>('FINE');
  const churn = useCellChurn(chain.tip, cellsStats.born, cellsStats.dead);

  // The phase needs no clock — it is the worst channel's own word — and it is
  // what the layout below clears its rails under. The silence beside it is
  // the banner's business, in its own leaf.
  const streamPhase = streamHealth ? deriveStreamHealthPhase(streamHealth) : null;
  const streamInterrupted = streamPhase !== null && streamPhase !== 'live';

  // ——— A reorg is an event, and an event needs a depth and a dwell ————————
  //
  // Two things were wrong with `chain.reorgs - previous` and they were wrong in
  // opposite directions (report E, E-8). It measured how many reorg EVENTS
  // landed in one batch, which is 1 for every real reorg — so the ramp's upper
  // rungs could not be reached and every one-block fork raised the full band.
  // And the count was caught up in an effect after the commit, so the alarm it
  // raised lived exactly one render: 109 sub-second amber blinks in one
  // session's history, not one of them a designed alarm.
  //
  // The delta stays, because it is what says an event HAPPENED — a `reorgs`
  // that went up is a witness, and nothing else in the entity is. What the
  // depth comes from is the reducer's own subtraction against `from_block`.
  // A snapshot that arrives with a higher count and no depth is not a witness
  // to anything, so it reads as the shallowest reorg there is.
  const prevReorgs = useRef(chain.reorgs);
  const reorgDepth = chain.reorgs > prevReorgs.current
    ? Math.max(1, chain.last_reorg_depth ?? 1)
    : 0;

  // Both walk `peers` (with allocations/sorts); key them on their actual
  // inputs instead of recomputing for unrelated overlay updates.
  const summary = useMemo(
    () => summarizeNetwork(peers, chain, localNode),
    // Keyed on the three chain fields the summary reads, not on the entity:
    // `chain` is shallow-cloned by every batch that touches it (a mempool tick
    // above all), and PEER·02 is memoized behind this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [peers, chain.tip, chain.best_known_block, chain.ibd, localNode],
  );
  const consensus = useMemo(
    () => fleetConsensus(peers, chain.tip),
    [peers, chain.tip],
  );
  const targetMs = expectedBlockMs(chain.epoch.length);
  const blocksBehind = Math.max(0, chain.best_known_block - chain.tip);
  const syncing = chain.ibd || blocksBehind > SYNC_LAG_THRESHOLD || consensus.aheadRatio > SYNC_AHEAD_RATIO;
  // The condition word rides the clock — a silent chain flatlines by the
  // second passing — so it is a selector on the shared tick: the string is
  // re-derived per tick and this body re-renders only when it flips. The gap
  // clamps at 0 because last_block_ts_ms is fresh receive time and the clock
  // only re-ticks once a second, so right after a block the difference is
  // briefly negative.
  const intervalsMs = chain.recent_block_intervals_ms;
  const lastBlockTsMs = chain.last_block_ts_ms;
  const condition = useHudClockSelector((nowMs) => ecgCondition({
    intervalsMs,
    targetMs,
    msSinceLast: lastBlockTsMs ? Math.max(0, nowMs - lastBlockTsMs) : 0,
    syncing,
    prev: prevCond.current,
  }));
  const avgMs = windowMeanMs(chain.recent_block_intervals_ms, ECG_WINDOW);
  // The tabs' values, keyed on the readings they print and nothing else — a
  // tick reaches ECG·04's own leaf, never this.
  const daoDeposited = daoPanelAvailable ? daoState?.total_deposited_shannons ?? null : null;
  const moduleTabs = useMemo<readonly ModuleTab[]>(() => (phone
    ? deriveModuleTabs({
      tip: chain.tip,
      peerCount: summary.peerCount,
      cellsLive: cellsStats.live,
      pulseCondition: condition,
      daoDepositedShannons: daoDeposited,
    })
    : NO_MODULE_TABS), [phone, chain.tip, summary.peerCount, cellsStats.live, condition, daoDeposited]);
  // …and the dwell, which is the other half: `useHeldAlert` keeps whatever this
  // computes on screen for `HUD_MOTION.hold` before it is allowed to fall, and
  // lets an escalation past immediately.
  const alert = useHeldAlert(alertLevel({ ecg: condition, reorgDepth, syncing }));
  const syncRatio = chain.best_known_block > 0 ? Math.min(1, chain.tip / chain.best_known_block) : 1;

  // Two bands, one stack — and the geometry lives here, below the alert, because
  // it is the alert that everything under the top slot has to clear.
  //
  // ⭐ AND THE BAND IS NOT PART OF IT. It used to be: whichever banner stood in
  // the slot pushed both rails down by its 30px and let them spring back when
  // it stopped speaking. On an ordinary cold start that is one 30px jump of the
  // whole HUD somewhere around fifty seconds in — the composing chapter's
  // settle clock re-arms on every convergence burst (`boot/stageCompose.ts`),
  // so the band stands for the whole window and then leaves — and it moves TIP,
  // EPOCH and every other number out from under a reader's eye at the one
  // moment nothing at all is happening. The band is chrome over the stage now
  // (`TopBand.tsx` draws it so it can pass over a rail and land as nothing), so
  // the rails stand where they stand and nothing they hold ever moves for it.
  //
  // The alarm is the second band and was the half nobody carried: the bar knew
  // to sit under a banner, and nothing knew to sit under the bar. It is also
  // the ONE tenant of this corner that still moves the content, and it should:
  // a raised alarm is the news, not chrome over it, and it is the surface a
  // reader must not have to look behind. So its height comes from the bar
  // itself, and whether it is standing comes from the same predicate the bar
  // uses to decide it renders at all — the layout and the band can then never
  // disagree about whether the slot is occupied.
  const alarmStanding = warningBarStanding(alert.level);
  const alarmBandHeight = alarmStanding ? WARNING_BAR_HEIGHT : 0;

  // One voice in the slot, and the boot record has the first claim on it: a
  // page that is still coming up says so before it says anything about the
  // world it is coming up into. Every fault surface outranks the chapter too —
  // a stream fault, a replay or a raised alarm is a different kind of news, and
  // two of them are drawn in this same band.
  const stageComposingVisible = stageCompose.visible
    && !bootReadoutVisible
    && !streamInterrupted
    && !backfill
    && !alarmStanding;
  /** Something is standing in the top slot, whichever tenant is speaking. The
   *  rails no longer ask — but the alarm does, because it is the second band in
   *  a stack of two and has to sit under whichever one is there. */
  // ⟨C-9⟩ AN OUTAGE THAT ENDS. A fault the band showed for a `hold` has been
  // read, and its ending is said: the band keeps the slot for a `linger`
  // reading `DATA PLANE LIVE` over the channels it was about, then goes on
  // `flip`. The clock starts when the FAULT takes the slot, not when a
  // channel first stops being live — a boot's `connecting` is a line inside
  // the boot record, never a fault the band showed — and a blip shorter than
  // a hold is let go on the exit's fade alone.
  const streamFaultShown = Boolean(
    streamHealth && streamInterrupted && !bootReadoutVisible && !stageComposingVisible,
  );
  const [streamRecovery, setStreamRecovery] = useState<ReadonlyArray<keyof StreamHealthChannels> | null>(null);
  const outageSince = useRef<number | null>(null);
  const outageChannels = useRef<Array<keyof StreamHealthChannels>>([]);
  useEffect(() => {
    if (streamFaultShown) {
      outageSince.current ??= Date.now();
      setStreamRecovery(null);
      return undefined;
    }
    const since = outageSince.current;
    outageSince.current = null;
    if (since === null || !streamOutageEarnsRecovery(since, Date.now())) {
      outageChannels.current = [];
      return undefined;
    }
    setStreamRecovery(outageChannels.current);
    outageChannels.current = [];
    const id = setTimeout(() => setStreamRecovery(null), HUD_MOTION.linger);
    return () => clearTimeout(id);
  }, [streamFaultShown]);
  // Which channels it was about — every one that fell during it, named in the
  // band's own order and not the order they fell in (measured live: a thaw
  // read `SEMANTICS + CELLS + CHAIN`, where every other line of the band says
  // `CHAIN + CELLS + SEMANTICS`).
  useEffect(() => {
    if (!streamFaultShown || !streamHealth) return;
    const fell = streamInterruptedChannels(streamHealth);
    const known = outageChannels.current;
    if (fell.every((name) => known.includes(name))) return;
    outageChannels.current = joinStreamChannels(known, fell);
  }, [streamFaultShown, streamHealth]);
  // The thaw's OWN render already knows: decided only in the effect, the band
  // was let go for a frame and taken back the next — a dip, measured live.
  const thawing = !streamFaultShown && outageSince.current !== null
    && streamOutageEarnsRecovery(outageSince.current, Date.now());
  const recoveredChannels = streamRecovery ?? (thawing ? outageChannels.current : null);
  const streamRecovering = recoveredChannels !== null;
  const topBandVisible = bootReadoutVisible || stageComposingVisible || streamRecovering;
  /** …and who has it. One voice, on the ladder (C-6): a tenant that takes the
   *  slot after the page lights in place on `reveal`, one let go fades on
   *  `flip`, and the next waits for it, so two titles never cross on the
   *  centre line. The boot record standing at the first frame arrives with
   *  the page — the band is not re-staged on a boot. */
  const band = usePresenceSlot<'boot' | 'composing' | 'stream'>(
    bootReadoutVisible
      ? 'boot'
      : stageComposingVisible
        ? 'composing'
        : (streamHealth && streamInterrupted && !topBandVisible) || streamRecovering ? 'stream' : null,
  );
  const bandDrawn = presenceMounted(band.phase);
  /** Where the alarm stands: on the band's shoulders when one is speaking, on
   *  the strip's when none is. One expression, read by the bar that draws there
   *  and by the rails that clear it, so the two can never disagree. */
  const alarmTop = topBarHeight
    + (topBandVisible || streamInterrupted ? TOP_BAND_HEIGHT : 0);
  /** …and where the instruments begin: 12px under the last thing that claims
   *  room. A band claims none. */
  const contentTop = alarmStanding
    ? alarmTop + WARNING_BAR_HEIGHT + 12
    : topBarHeight + 12;
  /** The alarm moves what is already standing, so the rails get there on
   *  `seat` — "a thing already here moving" — and land at once under reduced
   *  motion, where a travel shows its end. The alarm itself still arrives in a
   *  frame: it is the news. */
  const railTravel = topSeatTransition(reduced);
  const railStyle: CSSProperties = narrowRail
    ? { ...MESH_RAIL_STYLE, top: contentTop, maxHeight: viewportMinusSafeArea('height', contentTop + 14), transition: railTravel }
    : { ...MESH_RAIL_STYLE, top: contentTop, transition: railTravel };
  // The rails' boxes are the walk's obstacles, and a travel ends a seat after
  // the commit that started it: measured on the next frame they would be read
  // where the travel began. Asked again once it has landed.
  useEffect(() => {
    if (reduced) return undefined;
    const id = setTimeout(invalidateHudOcclusionRects, HUD_MOTION.seat);
    return () => clearTimeout(id);
  }, [contentTop, reduced]);

  // SND·06's flag out to the app that mounts it. An effect and not a render
  // call, because publishing during a render is a write to somebody else's
  // state mid-render; the chip appearing one frame late is invisible and
  // correct.
  //
  // ⭐ A phone has no switch for SND·06 (O-9): MENU's row OPENS it in the one
  // sheet, and the phone never writes the desktop's visibility record. So on a
  // phone the module is always mounted — docked in the sheet's kept slot, its
  // chip first (O-14), the music outliving the sheet — whatever a desktop
  // window once switched off. Off a phone the switch decides, as it always did.
  const soundModuleMounted = phone || panelVisibility.sound;
  useEffect(() => {
    onSoundVisibleChange?.(soundModuleMounted);
  }, [onSoundVisibleChange, soundModuleMounted]);

  // ——— THE TAB IS A READOUT TOO ————————————————————————————————————————————
  //
  // The document title was `cknerv`, lowercase, written once in `index.html`
  // and never touched again (report E, E-13) — so a reader with this dashboard
  // in a background tab, which is most of what a chain visualiser is FOR, had
  // no reading at all. The tip is the one number that answers "is it still
  // alive" without switching windows, and it is the same number CKB·01 opens
  // with. Same case, same separator, same `#` the whole HUD spells a height
  // with.
  //
  // …and it can say NO (C-9): while the TIP is frozen the title leads with
  // `FROZEN · `, so a background tab stops vouching for a number that has not
  // moved because nothing is arriving (`hudDocumentTitle`). Only while the
  // tip itself is frozen (U-30, `titleTipFrozen`): a stale semantics stream
  // leaves the tip advancing, and the band already names that channel.
  const tipFrozen = titleTipFrozen(streamHealth);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = hudDocumentTitle(hostedName, chain.tip, tipFrozen);
  }, [chain.tip, hostedName, tipFrozen]);

  // persist the across-render baselines after each commit
  useEffect(() => { prevReorgs.current = chain.reorgs; }, [chain.reorgs]);
  useEffect(() => { prevCond.current = condition; }, [condition]);

  // Tell the inspector's occlusion reader that the HUD's own boxes moved.
  // Resize and visibility it can see for itself; a React commit it cannot —
  // nothing in the DOM announces one, and the alternative is polling the HUD
  // with `getBoundingClientRect` forever for the handful of moments a panel
  // actually moves. The dependency list is exactly what changes the set of
  // panels or where they start: which modules are on stage, whether the rails
  // are narrow or the top bar compact, how far down the content begins (a
  // banner claiming the top slot moves every panel under it), and the
  // count-off, which brings the panels in one at a time. The reader is
  // rAF-coalesced and does nothing at all while no card is open, so a burst of
  // these costs one measurement or none.
  useEffect(() => {
    invalidateHudOcclusionRects();
  }, [
    layoutClass,
    panelVisibility,
    daoPanelAvailable,
    narrowRail,
    compactTopBar,
    railsCollapsed,
    contentTop,
    bootLit,
    sheet,
    railMembership,
  ]);

  /** Everything the strip is told that is not which layout to wear — built
   *  once and spread into both copies, so the probe measures the row the
   *  reader is actually looking at and the two `memo`s see one set of
   *  identities. */
  const stripProps = {
    build,
    // ⭐ THE COUNT TRAVELS ONLY WHILE SOMETHING UP THERE PRINTS IT. The bar
    // carries `cellCount` for exactly one module — the STAGE CELLS cap — and
    // that module is not in the bar until the quality rail has been used
    // (`stageCellsDisclosure.ts`). Handed down unconditionally it moved on
    // every cells batch, which re-rendered BOTH strip copies, the visible one
    // and the hidden probe the fold is measured on, for a number nothing was
    // showing (report L4-1).
    cellCount: stageCellsStands ? cellCount ?? cellsStats.inView : undefined,
    cellCapacity,
    enrichmentSource,
    actions: topBarActions,
    panelControls,
    onPanelVisibilityChange: setPanelVisible,
  };

  // ——— The phone's sheet: what each slot holds, and what it is called ———
  //
  // The panels are the ones the collapsed rails draw, with the props a
  // collapsed rail passes — said EXPLICITLY (`folded`, `dense`, the dense
  // measures) and not through `railsCollapsed`, which is false on a phone-class
  // window wider than the rails' threshold — enlarged to the sheet's width
  // (`SheetZoom`). Each keeps its own `data-hud-panel`.
  const describeSheet = (id: PhoneSheetId): PhoneSheetDescription => {
    if (id === 'menu') return MENU_SHEET;
    const panel = panelControls.find((control) => control.id === id);
    const name = panel ? `${panel.code} ${panel.label}` : id.toUpperCase();
    return { label: name, closeTitle: `Close ${panel?.code ?? name}`, accent: HUD_COLORS.orange };
  };
  const renderSheet = (id: PhoneSheetId, width: number): ReactNode => {
    switch (id) {
      case 'menu':
        return (
          <div role="menu" aria-label="Menu" data-phone-menu>
            <PhoneMenuContent
              build={stripProps.build}
              cellCount={stripProps.cellCount}
              cellCapacity={stripProps.cellCapacity}
              enrichmentSource={stripProps.enrichmentSource}
              actions={stripProps.actions}
              panelControls={stripProps.panelControls}
              onOpenInstrument={openInstrument}
            />
          </div>
        );
      case 'chain':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="chain">
              <BlockchainReadout
                chain={chainReadout}
                cellPopulation={cellPopulation}
                enrichmentSource={enrichmentSource}
                assetEcosystem={assetEcosystem}
                scriptFamilyCensus={scriptFamilyCensus}
                protocolEra={protocolEra}
                activityFeed={activityFeed}
                transactionHorizon={transactionHorizon}
                compactActivity={shortViewport}
                folded
                reorgLive={reorgAlertStanding(alert)}
                reducedMotion={reduced}
                replaying={Boolean(backfill)}
                style={SHEET_CHAIN_PANEL_STYLE}
              />
            </div>
          </SheetZoom>
        );
      case 'peers':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="peers">
              <NetworkPanel summary={summary} consensus={consensus} syncRatio={syncRatio} enrichmentSource={enrichmentSource} networkAtlas={networkAtlas} producers={producerView} dense style={SHEET_PANEL_FLOW} />
            </div>
          </SheetZoom>
        );
      case 'cells':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="cells">
              <CellsPanel stats={cellsStats} churn={churn} reducedMotion={reduced} dense style={SHEET_PANEL_FLOW} />
            </div>
          </SheetZoom>
        );
      case 'pulse':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="pulse">
              <BlockCadenceEcg
                intervalsMs={chain.recent_block_intervals_ms}
                sizes={chain.recent_block_sizes}
                txCounts={chain.recent_block_tx_counts}
                lastBlockTsMs={chain.last_block_ts_ms ?? null}
                targetMs={targetMs}
                avgMs={avgMs}
                condition={condition}
                reducedMotion={reduced}
                style={SHEET_PULSE_PANEL_STYLE}
              />
            </div>
          </SheetZoom>
        );
      case 'dao':
        return daoPanelAvailable ? (
          <SheetZoom available={width}>
            <div data-hud-panel="dao">
              <DaoStatePanel source={enrichmentSource} record={daoState} style={SHEET_PULSE_PANEL_STYLE} />
            </div>
          </SheetZoom>
        ) : null;
      case 'stage':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="stage">
              <StageCapacityPanel
                stats={cellsStats}
                stageScripts={stageScripts}
                scriptRegistry={scriptRegistry}
                model={cellPopulation}
                colonyCount={colonyCount}
                style={SHEET_PANEL_FLOW}
              />
            </div>
          </SheetZoom>
        );
      case 'render':
        return (
          <SheetZoom available={width}>
            <div data-hud-panel="render">
              <RenderStatsPanel style={SHEET_PANEL_FLOW} />
            </div>
          </SheetZoom>
        );
      default:
        return null;
    }
  };
  // SND·06 is the app's node, not a panel this body draws: its sheet is the
  // kept slot, and `renderSheet` has nothing to add for it.
  const soundKeep = useMemo(
    () => (onSoundSheetSlot ? { id: 'sound' as const, slotRef: onSoundSheetSlot } : undefined),
    [onSoundSheetSlot],
  );
  /** The highest a sheet stands: under the bar, and under the alarm when one
   *  is raised — the alarm is the news, and a sheet does not cover it. */
  const sheetTop = alarmStanding ? alarmTop + WARNING_BAR_HEIGHT : topBarHeight;
  /** The replay plate stands over the stage, so with a sheet open beside the
   *  stage it stands in the band the sheet leaves, not across the sheet. */
  const sheetTakesAcross = sheet !== null ? phoneSheetTakesAcrossPx(phoneDock) : 0;
  const replayPlateAcross = sheetTakesAcross > 0
    ? phoneSheetBandPlate(sheetTakesAcross, REPLAY_PLATE_MAX_WIDTH_PX, REPLAY_PLATE_SIDES_PX)
    : null;

  return (
    <div
      ref={rootRef}
      style={ROOT_STYLE}
      data-stream-phase={streamPhase ?? undefined}
      data-hud-boot={bootWaiting ? 'waiting' : bootCounting ? 'counting' : 'done'}
    >
      <RailMembershipFlip membership={railMembership} reduced={reduced} root={rootRef} />
      <div style={SCAN_STYLE} />
      {/* Chrome and safety surfaces are exempt from the ritual: a status
          strip, an alert, a frozen-stream banner and a backfill readout are
          how you find out something is wrong, and nothing that reports a
          fault may be dimmed for style. */}
      {/* One props object, two strips: the one a reader sees and the one the
          fold is measured on. A fresh object per render costs nothing — what
          `memo` compares is the VALUES, and every one of them is a value, a
          record or a callback this body already held by identity, which is
          why a clock tick still reaches neither strip.
          The probe comes AFTER the real strip on purpose: it wears its own
          class and no landmark role, but a document order that put it first
          would still hand the first `[data-status-layout]` or the first
          `.cknerv-status-strip-probe`-adjacent selector to a box nobody can
          see. First in the tree is the strip, always.
          ⚠️ And `topBarActions` is therefore MOUNTED TWICE — once visible,
          once hidden and inert. That is the point (a chip in that slot is one
          of the things that can push the row past its room), and it is a
          contract on the prop: whatever the app puts there must be safe to
          mount twice. */}
      {/* The phone's one sheet, ahead of the bar and the tabs in the tree so
          a sheet sliding in from under the stage passes BEHIND the tabs, as
          the mock draws it. */}
      {phone ? (
        <PanelSheet
          id={sheet}
          dock={phoneDock}
          top={sheetTop}
          floor={phoneDock === 'bottom' ? MODULE_TABS_HEIGHT_PX.bottom : 0}
          describe={describeSheet}
          onClose={closeSheet}
          onBox={onPhoneSheetBox}
          keep={soundKeep}
          reducedMotion={reduced}
        >
          {renderSheet}
        </PanelSheet>
      ) : null}
      {phone ? (
        <PhoneHud
          {...stripProps}
          stripRef={stripRef}
          tabs={moduleTabs}
          openTab={isModuleTabId(sheet) ? sheet : null}
          onTabPress={pressModuleTab}
          dock={phoneDock}
          lastBlockTsMs={chain.last_block_ts_ms ?? null}
          tabsRef={moduleTabsRef}
          tabBootStyles={tabBootStyles}
          menuOpen={sheet === 'menu'}
          onMenuPress={pressMenu}
          tabsGiveWay={sheetTakesAcross}
        />
      ) : (
        <StatusStrip
          {...stripProps}
          compact={compactTopBar}
          stripRef={stripRef}
        />
      )}
      <StatusStrip {...stripProps} probe probeRef={stripProbeRef} />
      {/* One voice in the top slot. While the page is coming up the boot
          sequence owns it outright: `CONNECTING DATA PLANE` and the replay
          plate's block count are already lines INSIDE the sequence
          (`data_plane`, `seeding`), and the arrangement they replace was
          measured shouting CONNECTING over a galaxy that had finished
          rendering half a second earlier.
          Once the fullscreen layer hands off, diagnostic phases no longer own
          this slot; stream health and stage composition can report the live
          application even when first-light smoothness is still pending. Like
          the chrome above it this band is exempt from the count-off — it
          reports a state, and nothing that reports a state is dimmed for style. */}
      {bandDrawn && band.tenant === 'boot' ? (
        <BootSequenceBanner
          boot={boot}
          top={topBarHeight}
          dense={compactTopBar}
          reducedMotion={reduced}
          presence={band.phase}
        />
      ) : null}
      {/* The record's second chapter, and the reason it is a chapter rather
          than a plate underneath: the composition landing is the same story
          the boot lines were telling, told one step further on. It waits for
          the boot chapter to finish — including its held last frame — so the
          band never changes its mind about which of the two it is. */}
      {bandDrawn && band.tenant === 'composing' ? (
        <StageComposingBanner
          staged={stagedLive}
          budget={stageBudget}
          curated={stageCurated}
          composed={stageComposed}
          top={topBarHeight}
          presence={band.phase}
        />
      ) : null}
      {bandDrawn && band.tenant === 'stream' && streamHealth ? (
        <LiveStreamHealthBanner
          channels={streamHealth}
          reducedMotion={reduced}
          top={topBarHeight}
          presence={band.phase}
          recovered={recoveredChannels}
        />
      ) : null}
      {/* One band, one shift, and the shift is the ALARM's: whichever tenant is
          standing in the slot moves the alert down by its 30px, and they are
          never two at a time. The other half of that rule — this bar's own 34px
          moving everything below it — is `contentTop` above, taken from the bar
          rather than typed again here. Nothing in either number is the band's:
          it is an overlay and clears nobody. */}
      <WarningBar level={alert.level} trigger={alert.trigger} reducedMotion={reduced} top={alarmTop} />
      {/* The rails are the `rails` class's alone: a phone has none. */}
      {!phone && (railHas('chain')
      || railHas('stage')
      || railHas('render')
      || railHas('dao')
      || railHas('pulse')) ? (
        <div
          ref={leftRailRef}
          data-hud-left-rail
          {...{ [HUD_RAIL.rail]: true }}
          style={{ ...LEFT_HUD_STYLE, top: contentTop, maxWidth: viewportMinusSafeArea('width', 28), transition: railTravel }}
        >
          {railHas('chain') || railHas('stage') || railHas('render') ? (
            <div
              className="cknerv-chain-cluster"
              data-hud-chain-cluster
              style={railHas('chain')
                ? CHAIN_CLUSTER_HEAD_STYLE[railsCollapsed ? 'folded' : 'full']
                : CHAIN_CLUSTER_STYLE}
            >
              {railHas('chain') ? (
                <RailPane
                  scrollerClassName="cknerv-chain-panel-scroll"
                  scrollerAttributes={{ 'data-chain-panel-scroll': true }}
                  attributes={{ 'data-hud-panel': 'chain', ...railPanelAttributes('chain') }}
                  style={railPanelStyle('chain', RAIL_PANE_VIEWPORT_STYLE)}
                >
                  <BlockchainReadout
                    chain={chainReadout}
                    cellPopulation={cellPopulation}
                    enrichmentSource={enrichmentSource}
                    assetEcosystem={assetEcosystem}
                    scriptFamilyCensus={scriptFamilyCensus}
                    protocolEra={protocolEra}
                    activityFeed={activityFeed}
                    transactionHorizon={transactionHorizon}
                    compactActivity={shortViewport}
                    folded={railsCollapsed}
                    reorgLive={reorgAlertStanding(alert)}
                    reducedMotion={reduced}
                    replaying={Boolean(backfill)}
                    style={railsCollapsed ? CHAIN_PANEL_DENSE_STYLE : CHAIN_PANEL_STYLE}
                  />
                </RailPane>
              ) : null}
              {/* The two opt-in dev instruments dock in a row beside CKB·01,
                  keeping the bottom-right corner free for the Jukebox chip. */}
              {railHas('stage') ? (
                <RailPane
                  scrollerClassName="cknerv-chain-panel-scroll"
                  attributes={{ 'data-hud-panel': 'stage', ...railPanelAttributes('stage') }}
                  style={railPanelStyle('stage', RAIL_PANE_VIEWPORT_STYLE)}
                >
                  <StageCapacityPanel
                    stats={cellsStats}
                    stageScripts={stageScripts}
                    scriptRegistry={scriptRegistry}
                    model={cellPopulation}
                    colonyCount={colonyCount}
                    style={PANEL_FLOW}
                  />
                </RailPane>
              ) : null}
              {railHas('render') ? (
                <RailPane
                  scrollerClassName="cknerv-chain-panel-scroll"
                  attributes={{ 'data-hud-panel': 'render', ...railPanelAttributes('render') }}
                  style={railPanelStyle('render', RAIL_PANE_VIEWPORT_STYLE)}
                >
                  <RenderStatsPanel style={PANEL_FLOW} />
                </RailPane>
              ) : null}
            </div>
          ) : null}
          {railHas('dao') || railHas('pulse') ? (
            <div
              data-hud-bottom-stack
              style={BOTTOM_STACK_STYLE}
            >
              {railHas('dao') ? (
                <RailPane
                  scrollerClassName="cknerv-chain-panel-scroll"
                  attributes={{ 'data-hud-panel': 'dao', ...railPanelAttributes('dao') }}
                  style={railPanelStyle('dao', RAIL_PANE_SHRINKING_VIEWPORT_STYLE)}
                >
                  <DaoStatePanel
                    source={enrichmentSource}
                    record={daoState}
                    style={railsCollapsed ? PULSE_PANEL_DENSE_STYLE : PULSE_PANEL_STYLE}
                  />
                </RailPane>
              ) : null}
              {railHas('pulse') ? (
                <div
                  data-hud-panel="pulse"
                  data-hud-pulse-anchor
                  {...railPanelAttributes('pulse')}
                  style={railPanelStyle('pulse', PULSE_ANCHOR_STYLE)}
                >
                  <BlockCadenceEcg
                    intervalsMs={chain.recent_block_intervals_ms}
                    sizes={chain.recent_block_sizes}
                    txCounts={chain.recent_block_tx_counts}
                    lastBlockTsMs={chain.last_block_ts_ms ?? null}
                    targetMs={targetMs}
                    avgMs={avgMs}
                    condition={condition}
                    reducedMotion={reduced}
                    style={railsCollapsed ? PULSE_PANEL_DENSE_STYLE : PULSE_PANEL_STYLE}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {/* MESH RAIL — fixed summary telemetry only. Cell, peer and local-node
          detail all follow their entity in scene space now; nothing docks
          beside a summary here any more. */}
      {!phone && (railHas('cells') || railHas('peers')) ? (
        <RailPane
          viewportRef={railRef}
          attributes={{ className: 'cknerv-mesh-rail', [HUD_RAIL.rail]: true }}
          scrollerClassName="cknerv-mesh-rail-scroll"
          scrollerStyle={MESH_RAIL_SCROLLER_STYLE}
          style={railStyle}
        >
          {/* ⭐ PEER·02 STANDS OVER CELL·03, which is a swap and not a
              preference. The eye reads this rail top-down, so the codes on it
              ran 03 then 02 — and the count-off below claims the panels light
              "in module order", which made the ritual zig-zag: top-left,
              right-BOTTOM, right-TOP (report A, A-7). One flex column, one
              line, and the numbers now go down the rail the way they are
              read. The bottom stack keeps its own codes: DAO·05 sitting above
              ECG·04 is a user ruling about where the DAO belongs, and a code
              is an identity that lives in memory notes, tests and the panel
              menu — moving one to make a position tidy is the tail wagging the
              dog (the user's D-17). */}
          {railHas('peers') ? (
            <div data-hud-panel="peers" {...railPanelAttributes('peers')} style={railPanelStyle('peers')}>
              <NetworkPanel summary={summary} consensus={consensus} syncRatio={syncRatio} enrichmentSource={enrichmentSource} networkAtlas={networkAtlas} producers={producerView} dense={railsCollapsed} style={PANEL_FLOW} />
            </div>
          ) : null}
          {railHas('cells') ? (
            <div data-hud-panel="cells" {...railPanelAttributes('cells')} style={railPanelStyle('cells')}>
              <CellsPanel
                stats={cellsStats}
                churn={churn}
                reducedMotion={reduced}
                dense={railsCollapsed}
                style={PANEL_FLOW}
              />
            </div>
          ) : null}
        </RailPane>
      ) : null}
      {/* Held while the boot readout is up: the same replay is already the
          sequence's `seeding` line, with the same done/total off the same
          mirror. Always mounted, and it comes and goes on its own presence
          (C-6): the end of the boot record lets a running replay light in
          place on `reveal` rather than cut in, and the end of a replay fades
          the plate on `flip`. */}
      <BackfillBar
        backfill={bootReadoutVisible ? null : backfill ?? null}
        style={{ top: topBarHeight + (streamInterrupted || streamRecovering ? 40 : 10) + alarmBandHeight, ...replayPlateAcross }}
      />
    </div>
  );
}

// Memoized: App re-renders on selection/scene state that never reaches the
// HUD — no scene selection is a prop here at all any more — so with the
// App-side props held stable (build / streamHealth), this shallow compare
// limits HUD re-renders to genuine data changes. The 1 Hz clock is not one of
// them: it reaches its leaves through `hudClock`, never this body.
export default memo(HudOverlay);
