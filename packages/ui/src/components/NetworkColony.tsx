// NetworkColony — the assembled P2P "colony" that replaces the retired
// hub-and-spoke peer constellation. The peer network has its OWN visual language,
// a *data-flow mesh* (soft current along straight links), deliberately unlike the
// cells' neural galaxy (sharp spikes on curved dendrites). It composes:
//   • ColonyEdges — ALL edges as ONE glow-line primitive on a confidence gradient
//     (measured brighter, inferred fainter) carrying an ambient data-flow current
//     PLUS a per-block bright surge that flows outward along the propagation tree.
//   • ColonyNodes — the faint inferred cloud + bright measured nodes, unified as
//     ONE glow primitive on a confidence gradient (rendered OVER the edges). A
//     new block sends a radial brightness shockwave across these existing nodes;
//     the local "you" is the galaxy's anchor, not drawn here.
//   • ColonyCohorts — one ray-traced quad per POW cohort plus the 96 specks
//     falling into each: light bent around a mass lying in this plane, whose
//     shadow is the hole in it. ⚠️ It is drawn LAST inside the rotating group
//     because that shadow is the colony's only normally-blended occluder and it
//     occludes by DRAW ORDER, not by depth (renderOrder 1 for the quad, 2 for
//     the specks; measured on 2026-09-03 at exactly 0/255 inside the hole).
//   • ColonyCourierLayer — a faint glint accent riding the edge surge: a small,
//     dimmed glow-mote flung node→node along the shortest-path tree, timed by the
//     flood arrivals. The edge surge traces the actual route while the node
//     shockwave supplies the broad network response.
//   • BlockDeliveryLayer — the block's last hop, one per measured worker (timed
//     by cf.arrivals) plus the local source: a courier mote + plume (the same
//     vocabulary as ColonyCourierLayer, via courierGlyph.ts) thrown up into the
//     Cell field in the block's carrier hue and absorbed at contact, where the
//     tissue answers on one radius function through three media — the soft
//     annulus front, the fibre flush, and plain landing flashes on the Cells
//     the crest passes. The held breath before the hop is the worker's own
//     halo drawing in (ColonyNodes' measured material), not anything drawn here.
//
// Block wiring (ported from the retired hub-and-spoke layer): on each new block
// pulse we stamp `pulseRef` with { at: simClock.elapsedSec, entryId: cf.entryId };
// the delivery layer reads it every frame. Deliveries run off `colonyFlood`, so
// the measured workers already feed the galaxy on the flood's timing.
//
// Catch-up quiescence: during a backfill / large-restore-gap the cells projection
// SUPPRESSES the block Pulse delta server-side (cknerv-core projection/cells.rs:
// the Pulse delta is only pushed while `backfill.is_none()`), so `blockPulseAtMs`
// (= cellsCache.lastPulseAtMs) FREEZES. Every pulse effect below keys on it, so
// the flood + carriers are ALREADY quiet during catch-up (frozen pulse ⇒ no
// strobe). We ALSO gate every pulse effect on `backfillActive` as a defensive
// safety belt: should a pulse ever advance mid-backfill, we CONSUME it (advance
// the local guard so the backlog can't replay as one strobe when `backfill`
// clears) but do NOT fire — matching advanceLinkCursor's nerve suppression.
//
// The block wavefront belongs to the peer network: ColonyEdges carries the
// graph-accurate surge, ColonyNodes carries the broad brightness shockwave, and
// ColonyCourierLayer adds a faint glint. Each owner keys its clock on
// `blockPulseAtMs` and gates on `backfillActive` (consume-then-bail);
// NetworkColony keeps `cf`/`blockPulseAtMs`/`backfillActive` to feed the peer
// effects and to stamp its own `pulseRef` for delivery into the Cell field.
import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { useSimClock } from '../tweaks/SimClockScope';
import { useSimFrame } from '../tweaks/useSimFrame';
import { LIVE, motionScale } from '../tweaks/liveTweaks';
import { colonyFrame } from '../tweaks/colonyFrame';
import type { NetworkTopology, Vec3 } from '../types';
import type { ColonyFlood } from '../derives/networkFlood.derive';
import type { ProducerStanding } from '../derives/blockProducers.derive';
import ColonyNodes from './ColonyNodes';
import { makeColonyHoverUniforms } from '../materials/peerNodeMaterial';
import ColonyEdges from './ColonyEdges';
import ColonyCohorts, { type ProducerSharesRef } from './ColonyCohorts';
import ColonyCourierLayer from './ColonyCourierLayer';
import BlockDeliveryLayer, { type BlockDeliveryPulse } from './BlockDeliveryLayer';
import { consensusBlockColor } from '../derives/consensusFlow.derive';
import { dampContextEnergy } from '../nerve/contextDamp';
import {
  ambientTurnSeconds,
  dampCellGalaxyRotationScale,
  networkColonyRotationScaleTarget,
} from '../derives/cellInteraction.derive';
import {
  cellDetailPeerContextEnergy,
  cellDetailPeerLinkContextEnergy,
} from '../derives/sceneView.derive';
import type { LandingFlashQueue } from './landingFlashQueue';

interface NetworkColonyProps {
  topology: NetworkTopology;
  cf: ColonyFlood;
  /** Increments on each new block; stamps the delivery pulse. */
  blockPulseAtMs: number;
  /** Calm catch-up gate (`!!cellsCache.backfill`), handed down from the app.
   *  It was read here through `useCellGalaxyOptional()`, but that subscription
   *  re-rendered the WHOLE colony subtree on every cells publish, not just on a
   *  block — bypassing `memo(NetworkColony)` (A2-4). The app already recomputes
   *  it in the same cells-cache render that advances `blockPulseAtMs`, and its
   *  value is stable across blocks (it flips only on a backfill transition), so
   *  as a scalar prop it holds the memo across a publish and re-renders the
   *  colony exactly when the gate — the thing every pulse effect keys on when
   *  `blockPulseAtMs` advances — actually changes. */
  backfillActive?: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The galaxy's landing queue (owned by the app, drained by CellGalaxy's
   *  LandingFlashLayer). Each released front schedules a plain flash on the
   *  Cells its crest will pass by pushing here — the galaxy visibly RECEIVES
   *  the delivery on its own landing geometry, never through the write seal. */
  landingFlashRef: { readonly current: LandingFlashQueue };
  /** Local node version — drives measured version-mismatch coloring (violet). */
  localVersion: string;
  /** The chain's recent mining cohorts, LIVE, by reference. Passed straight
   *  through to the cohort layer, which keeps a share lane written in place —
   *  ⭐ the share IS the sink's strength there, so a cohort holding 62 % of its
   *  window visibly draws the substance in faster than one holding 2 %, in the
   *  disc and in the specks alike (see that file's header). The topology is
   *  keyed on the producer key set
   *  alone (a per-block key would rebuild the colony's geometry once a block and
   *  truncate every in-flight wave), so the standings hanging off the staged
   *  nodes are stale between key-set changes and this is the live reading.
   *
   *  ⚠️ It holds `BlockProducerView`'s `staging` array — key-ascending, the
   *  same sequence the topology was built from — and never `ranked`, which is
   *  ordered by a tally. Nothing below reads it positionally; the cohort
   *  layer walks the staged nodes and looks each share up by key.
   *
   *  ⭐ A REF, NOT THE ARRAY. The array is fresh on every attributed block,
   *  and as a prop it defeated this root's memo once a block for a change
   *  that moves one instanced lane. The holder is stable for the app's life;
   *  the cohort layer reads it once a frame by identity. */
  producersRef?: ProducerSharesRef | null;
  /** Shared camera-distance focus. Optional keeps standalone scenes unchanged. */
  cellDetailViewFocusRef?: { readonly current: number };
  /** Optional overlay rendered inside the colony's ROTATING group, so
   *  consumer layers (e.g. the peer inspection anchor) sit in colony space —
   *  and turn with it — without coupling NetworkColony to them. Passive: the
   *  colony reads nothing from it. */
  overlay?: ReactNode;
  /** The colony counter-rotates against the cell canopy by default (same
   *  rate knob, opposite sign). Review labs opt out: their two-anchor chain
   *  registry stands the local node OFF the rotation axis, and a fixed review
   *  framing must not have its subject carried out of shot. */
  rotationEnabled?: boolean;
}

function NetworkColony({
  topology,
  cf,
  blockPulseAtMs,
  backfillActive = false,
  selectedId,
  onSelect,
  landingFlashRef,
  localVersion,
  producersRef,
  cellDetailViewFocusRef,
  overlay,
  rotationEnabled = true,
}: NetworkColonyProps) {
  const simClock = useSimClock();
  // Calm catch-up signal (same flag beams/nerves already respect) — now a
  // scalar prop, not a `useCellGalaxyOptional()` read. Subscribing to the cells
  // cache re-rendered the whole colony on every publish; the app hands the flag
  // down instead, recomputed in the same render that advances `blockPulseAtMs`,
  // so `memo(NetworkColony)` holds across a publish (A2-4). The exported
  // NetworkColony still mounts standalone — it now takes no context at all.
  const nodeContextEnergyRef = useRef(1);
  const linkContextEnergyRef = useRef(1);
  // ⟨H-4⟩ The colony's ONE hover: `ColonyNodes` writes it (it stands every
  // staged node's hit target, so it hears the word) and every tier reads it —
  // the measured halos, the staged beads, and the cohorts' lens, which is a
  // sibling, so the pair is owned here, above both.
  const colonyHover = useMemo(() => makeColonyHoverUniforms(), []);
  // The colony's structural body (edges + nodes + inspection anchors) turns
  // as one piece inside this group; the courier glints and the delivery
  // carriers stay OUTSIDE in world space (their per-frame billboard math is
  // world-frame) and follow the turn by reading `colonyFrame.rotationY`.
  const rotationGroupRef = useRef<Group>(null);
  const rotationScaleRef = useRef(1);
  // Counter-rotation: the canopy's own rate knob with the sign flipped, so
  // the two planes slowly shear against each other instead of reading as
  // one rigid body. A peer/sighted selection eases the colony to the same
  // inspection tempo a Cell selection gives the canopy. The axis is the
  // world Y axis the canopy turns about; App pins the colony's local node
  // onto the chain anchor at that axis, so the world-mounted icosahedron
  // never detaches from the measured belts converging on it.
  //
  // ⚠️ The SIM clock, on the canopy's own dt, because "the same knob with the
  // sign flipped" is a contract about two planes and not about one of them: on
  // the raw clock the colony went on turning against a frozen canopy under a
  // pause or any timeScale, and every world-space reader of
  // `colonyFrame.rotationY` — delivery launches, courier hops — is itself on
  // the sim clock and snapped back on resume. The colony now freezes with the
  // canopy under the Time controls, which is what the shear means.
  //
  // Ahead of the raw frame below, which publishes the angle: this component's
  // callbacks run before its children's, so the couriers and the delivery
  // layer read the turn this frame took rather than the last one.
  useSimFrame((_, dt) => {
    const rotationGroup = rotationGroupRef.current;
    if (!rotationGroup || !rotationEnabled) return;
    rotationScaleRef.current = dampCellGalaxyRotationScale(
      rotationScaleRef.current,
      networkColonyRotationScaleTarget(selectedId),
      dt,
    );
    // The counter-rotation reads the same policy as the canopy it counters
    // (D-11). Halving one of the two would be a shear nobody asked for — and
    // so it takes the canopy's clamp on a frame after a stall (T43).
    rotationGroup.rotation.y -= LIVE.galaxy.rotationRate
      * rotationScaleRef.current
      * motionScale()
      * ambientTurnSeconds(dt);
  });
  useFrame((_, deltaSeconds) => {
    // Camera navigation is input, not simulation. When the camera closes on a
    // Cell, passive P2P structure recedes while block surges/couriers retain
    // full event energy. A peer selection keeps its own link context at full
    // energy, so the inspected node's neighbourhood stays legible up close.
    const detailFocus = selectedId === null
      ? cellDetailViewFocusRef?.current ?? 0
      : 0;
    nodeContextEnergyRef.current = dampContextEnergy(
      nodeContextEnergyRef.current,
      cellDetailPeerContextEnergy(detailFocus),
      deltaSeconds,
    );
    linkContextEnergyRef.current = dampContextEnergy(
      linkContextEnergyRef.current,
      cellDetailPeerLinkContextEnergy(detailFocus),
      deltaSeconds,
    );
    // Mirror to the shared frame so the world-space sibling layers can carry
    // colony-frame positions through the live rotation. Raw and
    // unconditional, where the turn itself is neither: the group holds 0 when
    // rotation is disabled, and the singleton must not keep a stale angle from
    // a previously mounted colony — including while time is paused, when the
    // turn above does not run at all.
    const rotationGroup = rotationGroupRef.current;
    if (rotationGroup) colonyFrame.rotationY = rotationGroup.rotation.y;
  });

  // Per-block pulse: the delivery layer reads `at` (when it fired) and `entryId`
  // (the flood origin). Per-worker arrival times come from `cf.arrivals`.
  const pulseRef = useRef<BlockDeliveryPulse | null>(null);
  const lastPulseRef = useRef(blockPulseAtMs);
  useEffect(() => {
    if (blockPulseAtMs <= lastPulseRef.current) return;
    // Consume the pulse even while backfilling so the backlog can't replay as one
    // strobe when `backfill` clears (mirrors advanceLinkCursor's cursor advance),
    // then bail WITHOUT stamping pulseRef → BlockDeliveryLayer fires no carriers.
    lastPulseRef.current = blockPulseAtMs;
    if (backfillActive) return;
    pulseRef.current = {
      at: simClock.elapsedSec,
      entryId: cf.entryId,
      color: consensusBlockColor(blockPulseAtMs),
    };
    // cf.entryId + backfillActive are read from the latest closure when
    // blockPulseAtMs advances (App recomputes cf + backfill + bumps blockPulseAtMs
    // from the same cells-cache render), so [blockPulseAtMs] suffices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockPulseAtMs]);

  // ALL colony node launch points, keyed by node id. The courier hops the FULL
  // shortest-path tree (inferred nodes relay too), so it needs every node's
  // position. BlockDeliveryLayer safely SHARES this map: its planDeliveries only
  // emits a carrier for ids present in cf.arrivals (measured), and measured ⊆ all
  // nodes — the extra inferred/local keys are skipped (no arrival → no delivery,
  // and the local id is fed separately via localOrigins), so the delivery set is
  // byte-identical to the old measured-only map.
  const posById = useMemo(() => {
    const m = new Map<string, Vec3>();
    for (const n of topology.nodes) m.set(n.id, n.pos);
    return m;
  }, [topology]);
  // The single local/hero origin. inferredTopology always emits exactly one
  // 'local' node; guard defensively so a degenerate topology renders no hero
  // rather than crashing.
  const localOrigins = useMemo<Vec3[]>(() => {
    const local = topology.nodes.find((n) => n.kind === 'local');
    return local ? [local.pos] : [];
  }, [topology]);

  return (
    <group>
      {/* The colony's structural body — every drawn node and edge, plus the
          inspection anchors tethering DOM cards to nodes — counter-rotates
          as one piece. Static geometry rides the group transform for free;
          picking raycasts and the anchors' matrixWorld projections follow it
          without any per-layer math. */}
      <group ref={rotationGroupRef}>
        {/* ⚠️ THE ENERGY FIELD HAS NO LAYER OF ITS OWN, AND THAT IS MEASURED
            RATHER THAN AN OMISSION. It used to be drawn here first, as two
            large ambient sheets under the whole colony; on 2026-09-02 a live
            leg measured them at 2/255 at their own brightest pixel anywhere on
            the canvas while costing 0.90 ms of the layer's 1.06 ms at the app
            camera, so they were removed. The mist is now stated ONLY where it
            is being taken — inside the image each cohort's own mass makes of
            it, drawn LAST in this group by `ColonyCohorts`. */}
        <ColonyEdges
          topology={topology}
          cf={cf}
          blockPulseAtMs={blockPulseAtMs}
          backfillActive={backfillActive}
          contextEnergyRef={linkContextEnergyRef}
        />
        <ColonyNodes
          topology={topology}
          cf={cf}
          blockPulseAtMs={blockPulseAtMs}
          backfillActive={backfillActive}
          selectedId={selectedId}
          onSelect={onSelect}
          localVersion={localVersion}
          contextEnergyRef={nodeContextEnergyRef}
          hoverUniforms={colonyHover}
        />
        {/* ⚠️⚠️ LAST IN THE COLONY, AND THAT IS A REQUIREMENT RATHER THAN A
            COMPOSITION PREFERENCE. A POW cohort's mark is an image of light bent
            around a mass, and the black disc in the middle of it is the colony's
            ONE normally-blended draw: a shadow is a place where light is
            REMOVED, which an additive draw can only fail to add. So it OCCLUDES
            BY DRAW ORDER — it darkens the edges and the nodes above, and nothing
            that draws after it. It carries `renderOrder` 1 against their 0 for
            the same reason, because three sorts equal render orders by DEPTH and
            each of those layers is a single draw with one z for the whole
            colony. It stays BEFORE the courier and the delivery, which fly above
            the plane and must not be darkened by a hole they pass over.
            ⭐ MEASURED LIVE 2026-09-03, with a ghost, a sighted peer and ten
            link interior points standing behind one hole at 40 px/wu: the inner
            half of the shadow reads EXACTLY 0/255 on all 5,025 of its pixels,
            where the same pixels reach 142 with this layer hidden. At the app
            camera the same shadow does not occlude at all — the alpha is the
            closeness — and the mount order is what makes both true. */}
        <ColonyCohorts
          topology={topology}
          producersRef={producersRef}
          entryId={cf.entryId}
          blockPulseAtMs={blockPulseAtMs}
          backfillActive={backfillActive}
          contextEnergyRef={nodeContextEnergyRef}
          hoverUniforms={colonyHover}
        />
        {overlay}
      </group>
      {/* World space, deliberately outside the rotating group: both layers
          rebuild world-frame billboard bases from the camera every frame and
          bridge into galaxy-frame math (`galaxyFrame`), so they carry the
          colony-frame positions through the rotation themselves by reading
          `colonyFrame.rotationY` instead of inheriting a parent transform
          their math would then have to undo. */}
      <ColonyCourierLayer
        cf={cf}
        posById={posById}
        blockPulseAtMs={blockPulseAtMs}
        backfillActive={backfillActive}
      />
      <BlockDeliveryLayer
        posById={posById}
        arrivals={cf.arrivals}
        localOrigins={localOrigins}
        localReceiveDelayS={cf.localReceiveDelayS}
        pulseRef={pulseRef}
        landingFlashRef={landingFlashRef}
      />
    </group>
  );
}

// Memoized alongside the other two scene roots. This body is short, but the
// four layers it mounts are not, and reconciling them cost a render apiece for
// every App state change that never touched the colony. `topology` and `cf` are
// already memoized upstream on a peer content signature, so a poll that finds
// the same peers now stops here. The backfill flag still arrives by context.
export default memo(NetworkColony);
