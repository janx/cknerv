import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CELL_CLICK_MAX_POINTER_DELTA_PX,
  pointerClickSlopPx,
} from '../derives/cellInteraction.derive';
import { CONSTELLATION_UNAVAILABLE_RESOLVE_PX } from '../derives/cellConstellation.derive';
import {
  HUD_COLORS,
  HUD_FONTS,
  HUD_MOTION,
  rgba,
  viewportMinusSafeArea,
} from './hud/hudTheme';
import {
  useHudLayoutClass,
  usePhoneDock,
  type HudLayoutClass,
  type PhoneDock,
} from './hud/hudLayoutClass';
import { readSafeAreaInsets, type MenuInsets } from './hud/menuPlacement';
import { MODULE_TABS_HEIGHT_PX } from './hud/ModuleTabs';
import { STATUS_STRIP_HEIGHTS } from './hud/StatusStrip';
import type { HudOcclusionRect } from './hudOcclusion';

/**
 * Chassis shared by every scene-tethered inspector. A floating card is two
 * halves in two renderers — an anchor inside the R3F tree and a card in the
 * DOM beside the Canvas — and the mechanics that bind them (projection,
 * placement, connector, measurement bookkeeping) say nothing about which
 * organism is being inspected. Dialects keep their own DOM vocabulary and
 * content; where a card sits and how its connector is drawn is decided here,
 * once, so a second inspected entity costs a card and not a chassis.
 */

/** Clear px between an entity and the card that reads it — the tether's own
 *  length. Exported because a card that decides its MEASURE by the room it has
 *  is doing this solver's arithmetic (`w + gap` of hole for a card of measure
 *  `w`), and a card carrying its own 42 would be a second tether. */
export const INSPECTOR_GAP_PX = 42;
/** Clear px the solver keeps between a card and the viewport's own edge, on
 *  every side and in every family. Exported for the same reason the gap is: a
 *  card that takes a COMPACT measure when the stage is short for it is
 *  subtracting this solver's two edges from the room it has
 *  (`CellDetailPanel`'s `CARD_EDGE_RESERVE_PX`), and a card that typed its own
 *  14 would be a second edge. */
export const INSPECTOR_EDGE_PX = 14;
/** Clear px the solver keeps under the HUD's status strip, the other number a
 *  card is clamped between. Exported for the same reason the edge is: a docked
 *  card caps its own height AT this band (`CellDetailPanel`'s
 *  `CARD_DOCK_RESERVE_PX`), and the cap and the band being the same arithmetic
 *  is what makes that family a fixpoint instead of a flicker. */
export const INSPECTOR_SAFE_TOP_PX = 104;
/** Clear px a PHONE keeps between a plate or a card and the bar above it, the
 *  module tabs below it and the screen's two sides (the plan's T11). A phone's
 *  chrome is two known rows and nothing else, so its stage is not a guess
 *  against rails that might stand there: it is exactly the band between them,
 *  less this. */
export const PHONE_INSPECTOR_EDGE_PX = 8;

/**
 * Fraction of the card's own measure the opposite side must win by before an
 * already-placed card is worth teleporting across its anchor.
 *
 * A bare `roomRight >= roomLeft` has no answer at all for an entity sitting on
 * the screen's midline, and one entity sits there permanently: the local
 * node's chain anchor stands at (0, CHAIN_Y, 0) while the controls target sits
 * at (0, CELLS_Y, 0), so it is ON the camera's orbit axis and projects to the
 * exact centre for EVERY azimuth and elevation. There the two rooms are equal
 * to the last bit, the winner is whatever sign the projection's float noise
 * carries (~1e-13 px, rebuilt with the camera matrix on every frame damping is
 * alive), and the card strobes between two homes `panelWidth + 2 * gap` apart.
 * A quarter of the card is far past any such noise while still well inside the
 * jump it gates — the entity has to travel an eighth of a card past the
 * midline before the reader pays for the move.
 */
const INSPECTOR_SIDE_HYSTERESIS = 0.25;

/**
 * Sub-pixel the frame writer refuses to chase. The galaxy autorotates, so a
 * tethered card drifts a fraction of a pixel every frame forever; a gate finer
 * than the eye can read turns that drift into a DOM write per frame for as
 * long as the card is open. What it writes lands on the device's own pixels
 * (`snapToDevicePixel`) — the compositor does NOT round a `will-change`
 * layer's offset at every ratio.
 */
const INSPECTOR_FRAME_QUANTUM_PX = 0.5;

/**
 * A screen position on the device's pixel grid (M-6, T38): `round(v · dpr) /
 * dpr`. A card is its own composited layer (`will-change: transform`) and its
 * text is rastered once; placed at a fraction of a DEVICE pixel the compositor
 * resamples it bilinearly — measured at DPR 1, the masthead's sharpest step fell
 * from 58 to 49 L* at x.5 and every stem smeared across two pixels, while at
 * DPR 1.5 Chromium landed every offset tried on the grid itself (and at DPR 2 a
 * half CSS pixel IS a device pixel). So the writer lands the card, and the
 * tether's offsets inside it, on the grid: at most half a device pixel from
 * the solved position, the same number of writes. Pure: a value and the ratio
 * in (a ratio that is not a positive number counts as 1).
 */
export function snapToDevicePixel(value: number, dpr: number): number {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.round(value * ratio) / ratio;
}

/** Half-pixel bucket a screen coordinate falls in — an integer, so the frame
 * signature can be built without a `toFixed` allocation per axis per frame. */
function inspectorFrameBucket(value: number): number {
  return Math.round(value / INSPECTOR_FRAME_QUANTUM_PX);
}

/**
 * A box the card may not land on, in the same viewport coordinates the anchor
 * projects into. The HUD's panels are the whole population of these today; the
 * solver asks nothing of them but their edges, so it is the reader's job to
 * decide what counts as in the way (see `useHudOcclusionRects`).
 */
export type SceneInspectorObstacle = HudOcclusionRect;

/** Shared empty reading, so a solve with no obstacles allocates nothing and
 *  every call site that has none passes the same array. */
const NO_OBSTACLES: readonly SceneInspectorObstacle[] = [];

/** Does a card box and an obstacle share any area? Touching edges do not: a
 *  card whose right edge is exactly the rail's left edge is beside it, not on
 *  it, and that is the position the clamp below aims for. */
function overlapsObstacle(
  left: number,
  right: number,
  top: number,
  bottom: number,
  obstacle: SceneInspectorObstacle,
): boolean {
  return left < obstacle.right
    && right > obstacle.left
    && top < obstacle.bottom
    && bottom > obstacle.top;
}

/**
 * Smallest x at or right of `from` where a `width`-wide card spanning
 * `[top, bottom]` clears every obstacle — the obstacle's own right edge, when
 * one is in the way.
 *
 * Monotone by construction: a round only ever moves x to an obstacle's right
 * edge that is further right than x already is, and there are at most as many
 * distinct right edges as obstacles, so the fixpoint settles in at most that
 * many rounds. Index loops and scalars only: this runs inside the frame loop,
 * where nothing may allocate.
 */
function settleCardRight(
  from: number,
  width: number,
  top: number,
  bottom: number,
  obstacles: readonly SceneInspectorObstacle[],
): number {
  let x = from;
  for (let round = 0; round <= obstacles.length; round += 1) {
    let moved = false;
    for (let index = 0; index < obstacles.length; index += 1) {
      const obstacle = obstacles[index];
      if (obstacle.right > x && overlapsObstacle(x, x + width, top, bottom, obstacle)) {
        x = obstacle.right;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return x;
}

/** The mirror of {@link settleCardRight}: largest x at or left of `from` where
 *  the card clears every obstacle, landing on an obstacle's left edge. */
function settleCardLeft(
  from: number,
  width: number,
  top: number,
  bottom: number,
  obstacles: readonly SceneInspectorObstacle[],
): number {
  let x = from;
  for (let round = 0; round <= obstacles.length; round += 1) {
    let moved = false;
    for (let index = 0; index < obstacles.length; index += 1) {
      const obstacle = obstacles[index];
      const landing = obstacle.left - width;
      if (landing < x && overlapsObstacle(x, x + width, top, bottom, obstacle)) {
        x = landing;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return x;
}

export type SceneInspectorPlacementSide = 'left' | 'right' | 'above' | 'below';

export interface SceneInspectorPlacement {
  /** Which composition the card is in. Not derivable from `side` any more —
   *  the docked family names the same two sides the beside family does. */
  family: SceneInspectorPlacementFamily;
  side: SceneInspectorPlacementSide;
  x: number;
  y: number;
  /** The tether's length this placement was solved at, when it is not
   *  `INSPECTOR_GAP_PX` (a phone's: `PHONE_INSPECTOR_GAP_PX`). */
  gap?: number;
}

/**
 * The solver's three vocabularies.
 *
 * 'beside' places left/right of the anchor (x is width-derived, y is the free
 * axis); 'stacked' places above/below (y is side-derived, x is the free axis);
 * 'docked' has no free axis at all — the card is taller than the band between
 * the safe top and the bottom edge, so it hangs from the safe top and takes
 * the viewport edge away from the entity (settled off the panels standing
 * there, where the stage is wide enough for that), and what makes it readable
 * is that the card scrolls inside itself rather than that the solver found it
 * a home.
 *
 * The third one exists because the second one was lying. A card taller than
 * the band used to be pinned to `safeTop` and left there — the clamp's own
 * `minY > maxY` branch — which is the same y this family returns, so nothing
 * MOVES. What was missing is that nobody was told: the card ran off the bottom
 * of the screen with its provenance footer below the fold and no way to reach
 * it, at 1280 and at 1000, on the commonest cell there is. A family is how the
 * card finds out.
 */
export type SceneInspectorPlacementFamily = 'beside' | 'stacked' | 'docked';

/**
 * Sticky per-selection placement offsets. A card keeps the offset it opened
 * with — content growth extends it downward instead of re-centring on every
 * height change — so the first visible solve is remembered here and replayed
 * as the pre-clamp preference until the selection changes. Offsets are
 * anchor-relative, so a locked card still tracks its entity across the
 * screen; the lock freezes the preference, never the absolute position.
 *
 * The side is held for a different reason than the offsets. An offset is a
 * continuous preference the solver re-clamps; a side is a discrete choice
 * between two rooms, and it is the choice that has no honest answer when the
 * entity sits between them. Remembering it is what gives that comparison the
 * hysteresis it needs — see INSPECTOR_SIDE_HYSTERESIS.
 */
export interface SceneInspectorPlacementLock {
  /** Family the offsets were captured in. The two families measure
   * different free axes, so a flip between them recaptures; a flip within
   * the beside family (left↔right) keeps the same y offset. Null between
   * selections. */
  family: SceneInspectorPlacementFamily | null;
  /** Sticky vertical offset (beside family's free axis). */
  y: number | null;
  /** Sticky horizontal offset (stacked family's free axis). */
  x: number | null;
  /** Side the card is currently placed on, kept so the next solve can hold it
   * against a rival that is barely — or not at all — roomier. Null between
   * selections, and never carried across a family change: the two families
   * name different sides. */
  side: SceneInspectorPlacementSide | null;
}

export interface InspectionCardSize {
  width: number;
  height: number;
}

/**
 * Mutable bridge between the two halves of an inspector. The anchor lives in
 * the R3F tree (it must inherit its parent group's transform to project the
 * entity), while the card is DOM outside the Canvas container. They run in
 * different renderers, so the anchor writes styles through this channel
 * instead of React state — nothing here may allocate per frame.
 */
export interface SceneInspectionHandles {
  card: HTMLDivElement | null;
  leader: HTMLSpanElement | null;
  leaderDot: HTMLSpanElement | null;
  /** Focus accent, written by the card render, read by the anchor frame. */
  accent: string;
  /** Card size from ResizeObserver; never read layout in the frame loop. */
  measured: InspectionCardSize;
  /** Size to place by until the card is measured, and the floor for a
   * zero-sized measurement — dialect cards differ by hundreds of pixels. */
  defaultSize: InspectionCardSize;
  /** Last committed frame signature — clearing forces a re-write. */
  frameKey: string;
  /** Last committed connector *appearance* signature. The frame signature
   * moves with the card; this one only moves when what the connector looks
   * like changes, and clearing it forces the next frame to repaint the
   * connector whole (a fresh card element inherits none of it). */
  restyleKey: string;
  /** Sticky per-selection offsets, mutated in place — never reallocated in
   * the frame loop. See SceneInspectorPlacementLock. */
  placementLock: SceneInspectorPlacementLock;
  visible: boolean;
  /** The dialect is unmounting this card and the exit owns its opacity. The
   *  frame writer stops at this flag rather than re-showing a card mid-fade —
   *  see `useSceneInspectionExit`. */
  leaving: boolean;
  layoutSide: SceneInspectorPlacementSide;
  /** Which composition the solver last put the card in. The card renders in
   *  React and the family is decided in the frame loop, so this shares the
   *  side's channel: one store, one notify, whichever of the two flips. */
  layoutFamily: SceneInspectorPlacementFamily;
  layoutListeners: Set<() => void>;
  /** dataset keys the frame writer stamps the placement side into. Each
   * dialect owns its DOM vocabulary, so the chassis is told the words. */
  placementDataKey: string;
  connectorDataKey: string;
  /** A phone's held seat (`phoneCardSeat`): decided in the frame loop, kept
   *  while the entity stays inside the hold, null between selections and on
   *  every page that wears rails. Frame-loop state, never read by React. */
  phoneSeat: PhoneCardSeat | null;
  /** …and the two numbers of it the card is laid out by, on the same store as
   *  the side: replaced (never mutated) when either changes, so a React reader
   *  re-renders on a re-seat and on nothing else. */
  phoneMeasure: PhoneCardMeasure | null;
}

export function createSceneInspectionHandles({
  defaultSize,
  accent,
  placementDataKey,
  connectorDataKey,
}: {
  defaultSize: InspectionCardSize;
  /** The dialect's resting tint — what the tether is drawn in before any fact
   *  is selected, and the colour the connector is born with. Told to the
   *  chassis rather than assumed here for the same reason the dataset keys are:
   *  the chassis does not know which organism it is tethering, and a shared
   *  default is how the cell card ended up wearing the peer plane's cyan. */
  accent: string;
  placementDataKey: string;
  connectorDataKey: string;
}): SceneInspectionHandles {
  return {
    card: null,
    leader: null,
    leaderDot: null,
    accent,
    measured: { width: defaultSize.width, height: defaultSize.height },
    defaultSize,
    frameKey: '',
    restyleKey: '',
    placementLock: { family: null, y: null, x: null, side: null },
    visible: false,
    leaving: false,
    layoutSide: 'left',
    layoutFamily: 'beside',
    layoutListeners: new Set(),
    placementDataKey,
    connectorDataKey,
    phoneSeat: null,
    phoneMeasure: null,
  };
}

/** Cache the card box for the frame loop; a card that measures as zero (never
 * laid out yet) keeps placing by the dialect default rather than collapsing. */
export function commitInspectionCardSize(
  handles: SceneInspectionHandles,
  width: number,
  height: number,
): void {
  handles.measured = {
    width: width || handles.defaultSize.width,
    height: height || handles.defaultSize.height,
  };
  handles.frameKey = '';
  handles.restyleKey = '';
}

/** Forget the sticky offsets and the held side. Called when the inspected
 * entity changes and when the card detaches, so the next selection centres
 * itself afresh instead of inheriting where the previous card happened to
 * sit. */
export function resetInspectionPlacementLock(
  handles: SceneInspectionHandles,
): void {
  const lock = handles.placementLock;
  lock.family = null;
  lock.y = null;
  lock.x = null;
  lock.side = null;
  // A phone's seat is a decision about one selection too. The measure the
  // card is laid out by stays until the next seat replaces it: dropping it
  // here would re-render the card at no size for the frame between.
  handles.phoneSeat = null;
}

/** Release a card the dialect is unmounting, so no frame can write into it. */
export function detachInspectionCard(
  handles: SceneInspectionHandles,
  card: HTMLDivElement,
): void {
  if (handles.card === card) handles.card = null;
  handles.frameKey = '';
  handles.restyleKey = '';
  handles.visible = false;
  handles.leaving = false;
  resetInspectionPlacementLock(handles);
}

function setInspectionLayout(
  handles: SceneInspectionHandles,
  placement: SceneInspectorPlacement,
): void {
  if (
    handles.layoutSide === placement.side
    && handles.layoutFamily === placement.family
  ) return;
  handles.layoutSide = placement.side;
  handles.layoutFamily = placement.family;
  handles.layoutListeners.forEach((listener) => listener());
}

function useInspectionLayoutStore<T>(
  handles: SceneInspectionHandles,
  select: (handles: SceneInspectionHandles) => T,
): T {
  const subscribe = useCallback((listener: () => void) => {
    handles.layoutListeners.add(listener);
    return () => handles.layoutListeners.delete(listener);
  }, [handles]);
  const read = useCallback(() => select(handles), [handles, select]);
  return useSyncExternalStore(subscribe, read, read);
}

const readLayoutSide = (handles: SceneInspectionHandles) => handles.layoutSide;
const readLayoutFamily = (handles: SceneInspectionHandles) => handles.layoutFamily;
const readPhoneMeasure = (handles: SceneInspectionHandles) => handles.phoneMeasure;

/** The measure a phone's seat lays the card out by — its width and the most
 *  height it may take — or null until the first phone frame has seated it.
 *  Re-renders on a re-seat only (the seat is held against drift). */
export function useSceneInspectionPhoneMeasure(
  handles: SceneInspectionHandles,
): PhoneCardMeasure | null {
  return useInspectionLayoutStore(handles, readPhoneMeasure);
}

/** The frame loop chooses the side, the card renders in React: the mutable
 * channel is the store both halves share, and it notifies only on a flip. */
export function useSceneInspectionLayoutSide(
  handles: SceneInspectionHandles,
): SceneInspectorPlacementSide {
  return useInspectionLayoutStore(handles, readLayoutSide);
}

/** …and which composition it is in, which the side alone cannot say: 'docked'
 *  and 'beside' both answer 'left' or 'right'. A docked card is taller than
 *  the room it has, so it is the one that has to scroll inside itself. */
export function useSceneInspectionLayoutFamily(
  handles: SceneInspectionHandles,
): SceneInspectorPlacementFamily {
  return useInspectionLayoutStore(handles, readLayoutFamily);
}

/**
 * Movement a dismissing gesture is allowed and still counted as a click. The
 * same tolerance the galaxy grants a cell click, because it is the same
 * question: the camera lies under every pixel outside the card, so a press
 * that travels is the reader reframing the view, not closing the window they
 * are reframing it to read.
 */
export const SCENE_INSPECTION_DISMISS_MAX_TRAVEL_PX =
  CELL_CLICK_MAX_POINTER_DELTA_PX;

/**
 * The same tolerance for the pointer that actually pressed, which for a
 * finger is `pointerClickSlopPx`'s wider one.
 *
 * It matters more here than anywhere: this gesture starts OUTSIDE the card,
 * which is to say on the galaxy, which is to say on the camera. A reader who
 * taps the scene to put a card away and slips 5 px got neither — the card
 * stayed, and the camera did not move either, because the dead zone holds
 * rotate at zero until the same tolerance is crossed. The press has to be
 * measured with the instrument that made it.
 */
export function sceneInspectionDismissMaxTravelPx(
  pointerType?: string | null,
): number {
  return pointerClickSlopPx(pointerType);
}

/** Screen coordinate of a pointer event, or 0 where the environment gives
 * none — a gesture with no coordinates at all has travelled nowhere. */
function pointerCoordinate(value: number | undefined): number {
  return Number.isFinite(value) ? (value as number) : 0;
}

/**
 * Treat only the rendered detail satellites as the active inspection region.
 * Gaps between them remain part of the scene and dismiss the inspection.
 *
 * Dismissal is a CLICK outside, not a press outside: the press is remembered,
 * and only a release that is also outside the card and has stayed within
 * `SCENE_INSPECTION_DISMISS_MAX_TRAVEL_PX` of where it started closes the
 * card. That is what the close button has always promised, and it is what
 * lets a reader orbit the galaxy — a drag begins outside the card by
 * definition — while a ~96s instrument fills in front of them. Escape is
 * unconditional as before.
 */
export function useSceneInspectionDismiss(
  boundaryRef: RefObject<HTMLElement>,
  onDismiss: () => void,
): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    // The press that may still become a dismissal. `pressed` is the whole
    // arming state; the rest is only meaningful while it is true.
    let pressed = false;
    let pressId = 0;
    let pressX = 0;
    let pressY = 0;
    let travelled = 0;
    // Fixed at the press, not read at the release: one gesture is measured
    // with one instrument, and a stylus that touches down beside a finger
    // must not retune the tolerance of a press already in flight.
    let slopPx = SCENE_INSPECTION_DISMISS_MAX_TRAVEL_PX;
    const outside = (target: EventTarget | null): boolean => {
      const boundary = boundaryRef.current;
      return !(boundary && target instanceof Node && boundary.contains(target));
    };
    const travelFrom = (event: PointerEvent): number => Math.hypot(
      pointerCoordinate(event.clientX) - pressX,
      pointerCoordinate(event.clientY) - pressY,
    );
    const forget = () => { pressed = false; };
    const press = (event: PointerEvent) => {
      pressed = false;
      if (event.button !== 0) return;
      if (!outside(event.target)) return;
      pressed = true;
      pressId = pointerCoordinate(event.pointerId);
      pressX = pointerCoordinate(event.clientX);
      pressY = pointerCoordinate(event.clientY);
      travelled = 0;
      slopPx = sceneInspectionDismissMaxTravelPx(event.pointerType);
    };
    const travel = (event: PointerEvent) => {
      if (!pressed || pointerCoordinate(event.pointerId) !== pressId) return;
      // The furthest the gesture ever got, not where it happened to end: a
      // drag that wanders back to its origin was still a drag.
      travelled = Math.max(travelled, travelFrom(event));
    };
    const release = (event: PointerEvent) => {
      if (!pressed || pointerCoordinate(event.pointerId) !== pressId) return;
      pressed = false;
      if (!outside(event.target)) return;
      const reach = Math.max(travelled, travelFrom(event));
      if (reach > slopPx) return;
      onDismiss();
    };
    // ESCAPE CLOSES THE INNERMOST THING, AND THE CARD IS THE OUTERMOST ONE.
    //
    // This listened in the CAPTURE phase and called `stopPropagation`, so while
    // any card was open Escape never reached React's root listeners at all —
    // and three surfaces INSIDE the card have their own Escape: the route
    // ledger unlocks a hop and collapses expanded evidence, the PANELS menu
    // closes, the Jukebox dialog closes. Every one of them was dead in the app,
    // and a keyboard user who had tabbed into the ledger and pressed Escape to
    // unlock a hop lost the whole card instead (report E, E-14).
    //
    // Bubble phase, and only when nothing nearer to the key has already
    // answered it. `defaultPrevented` is the standing convention for exactly
    // this — the inner handler calls `preventDefault`, and the outer one reads
    // it — so the dismissal is the LAST resort rather than the first, which is
    // what "close the innermost thing" means in a document with one key and
    // four claimants.
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onDismiss();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointermove', travel, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', forget, true);
    window.addEventListener('blur', forget);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointermove', travel, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', forget, true);
      window.removeEventListener('blur', forget);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [boundaryRef, onDismiss]);
}

/**
 * One side decision under the hysteresis a held side buys. `preferred` is the
 * side the geometry alone picks; a card already living on `alternate` stays
 * there while that side is still an option and `preferred` has not pulled
 * ahead by more than `margin`. Scalars only: the frame loop calls this on
 * every frame a card is open, and nothing on that path may allocate.
 */
function settleInspectorSide(
  preferred: SceneInspectorPlacementSide,
  alternate: SceneInspectorPlacementSide,
  lead: number,
  alternateAvailable: boolean,
  held: SceneInspectorPlacementSide | null | undefined,
  margin: number,
): SceneInspectorPlacementSide {
  if (held !== alternate || !alternateAvailable) return preferred;
  return lead > margin ? preferred : alternate;
}

export function sceneInspectorPlacement({
  anchorX,
  anchorY,
  panelWidth,
  panelHeight,
  viewportWidth,
  viewportHeight,
  gap = INSPECTOR_GAP_PX,
  edge = INSPECTOR_EDGE_PX,
  safeTop = INSPECTOR_SAFE_TOP_PX,
  preferredY,
  preferredX,
  heldSide,
  obstacles = NO_OBSTACLES,
}: {
  anchorX: number;
  anchorY: number;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gap?: number;
  edge?: number;
  safeTop?: number;
  /** Sticky vertical offset for the beside family: replaces the centring
   * preference (still clamped to the viewport band, still overruled by minY
   * when the band is inverted). The stacked family ignores it — its y is
   * side-derived and already grows away from the anchor. */
  preferredY?: number;
  /** Sticky horizontal offset for the stacked family: replaces the centring
   * preference, still clamped. The beside family ignores it — its x is
   * width-derived. */
  preferredX?: number;
  /** Side the card is already placed on. It keeps the card while it remains
   * an option and the roomier side has not pulled ahead by the hysteresis
   * margin; a held side from the other family never applies. */
  heldSide?: SceneInspectorPlacementSide | null;
  /**
   * Boxes the card may not land on, in viewport coordinates — the HUD's own
   * panels. They are not a second viewport edge: an obstacle only counts on
   * the rows the card actually occupies, so the DAO panel low on the left rail
   * is in the way of a card hanging low and irrelevant to one placed high.
   * Empty is the honest default — a caller with no reading of the HUD gets
   * exactly the geometry this solver had before it could see one.
   */
  obstacles?: readonly SceneInspectorObstacle[];
}): SceneInspectorPlacement {
  const minY = safeTop - anchorY;
  const maxY = viewportHeight - edge - panelHeight - anchorY;

  // The card is at least as tall as the band it would be clamped into —
  // `minY >= maxY`, a statement about the card and the viewport and not about
  // the anchor at all. Neither of the other two families has an honest answer
  // here: both would clamp to `minY` and hang the card's bottom off the
  // screen. So it docks — under the strip, against the viewport edge FURTHER
  // from the entity, so what the card covers is the half of the stage the
  // entity is not in — and the card is told, so its own plate can scroll.
  //
  // ⚠️ The comparison is `>=`, not `>`, and the equality is the whole reason:
  // a docked card caps its own height AT the band, so the next frame measures
  // a card exactly the band's height. Under `>` that card would leave the
  // family, drop its cap, grow past the band, dock again — a card that
  // flickers between two compositions forever. Equality is the fixpoint.
  if (minY >= maxY) {
    const roomRight = viewportWidth - edge - anchorX;
    const roomLeft = anchorX - edge;
    const away = roomLeft >= roomRight ? 'left' : 'right';
    const side = settleInspectorSide(
      away,
      away === 'left' ? 'right' : 'left',
      Math.abs(roomRight - roomLeft),
      // Both edges always exist; only the margin retires a held one. A side
      // held from the beside family carries in, and should: it is the same
      // question — which side of the entity the reader is already looking at.
      true,
      heldSide,
      panelWidth * INSPECTOR_SIDE_HYSTERESIS,
    );
    // …and it stands against that edge only as far as the HUD lets it. A
    // docked card is the answer to a stage too SHORT for the card, which says
    // nothing about how wide the stage is: at 1920 a tall card docked to the
    // right edge covered the whole of CELL·03 and PEER·02 with 331 px of clear
    // stage sitting beside it. So the edge is where the card starts and the
    // panels push it inward, exactly as they do in the beside family — unless
    // pushing it inward would take it off the other end of the screen, which
    // is what happens when the card is wider than the hole itself (728 of card
    // against a 710 px hole at 1440). There the card keeps the edge and covers
    // a rail: the stage has no answer, and a card half off the screen is a
    // worse one than a covered panel.
    const dockedTop = anchorY + minY;
    const dockedBottom = dockedTop + panelHeight;
    const dockedEdgeX = side === 'left'
      ? edge
      : viewportWidth - edge - panelWidth;
    const settledX = side === 'left'
      ? settleCardRight(dockedEdgeX, panelWidth, dockedTop, dockedBottom, obstacles)
      : settleCardLeft(dockedEdgeX, panelWidth, dockedTop, dockedBottom, obstacles);
    const onScreen = settledX >= edge
      && settledX + panelWidth <= viewportWidth - edge;
    return {
      family: 'docked',
      side,
      x: (onScreen ? settledX : dockedEdgeX) - anchorX,
      y: minY,
    };
  }
  const besideY = typeof preferredY === 'number'
    ? preferredY
    : -panelHeight / 2;
  // The band is well-formed past the docked branch — that branch IS the
  // inverted case — so this is a plain clamp and no longer a clamp with a
  // silent fallback inside it.
  const y = Math.max(minY, Math.min(maxY, besideY));

  // The beside family in obstacle terms. Each side's card is pushed off every
  // panel it would land on, then judged by the SLACK it has left over against
  // the viewport edge it grows toward. With no obstacles a settled card sits
  // exactly where `gap` puts it and the slack is `room − panelWidth − gap` on
  // both sides, so `slack ≥ 0` is the old `room ≥ panelWidth + gap` and the
  // difference of the two slacks is the old `roomRight − roomLeft` to the
  // pixel: an unobstructed screen chooses, ties and hysteretically holds
  // exactly as it always did. What is new is that a rail eats the room it
  // covers, and the card that still fits lands ON the rail's edge rather than
  // `gap` from an anchor the rail sits between.
  const besideTop = anchorY + y;
  const besideBottom = besideTop + panelHeight;
  const rightX = settleCardRight(
    anchorX + gap,
    panelWidth,
    besideTop,
    besideBottom,
    obstacles,
  );
  const leftX = settleCardLeft(
    anchorX - gap - panelWidth,
    panelWidth,
    besideTop,
    besideBottom,
    obstacles,
  );
  const slackRight = viewportWidth - edge - (rightX + panelWidth);
  const slackLeft = leftX - edge;
  const canRight = slackRight >= 0;
  const canLeft = slackLeft >= 0;

  if (canRight || canLeft) {
    const roomier = canRight && (!canLeft || slackRight >= slackLeft)
      ? 'right'
      : 'left';
    const side = settleInspectorSide(
      roomier,
      roomier === 'right' ? 'left' : 'right',
      Math.abs(slackRight - slackLeft),
      // A side the card no longer fits on is not a side it may be held on.
      roomier === 'right' ? canLeft : canRight,
      heldSide,
      panelWidth * INSPECTOR_SIDE_HYSTERESIS,
    );
    return {
      family: 'beside',
      side,
      x: (side === 'right' ? rightX : leftX) - anchorX,
      y,
    };
  }

  // Phone / narrow-canvas fallback: keep the entity itself unobscured and let
  // the inspector open above or below it, still tethered to its screen point.
  const roomBelow = viewportHeight - edge - anchorY;
  const roomAbove = anchorY - safeTop;
  const stackedRoomier = roomBelow >= roomAbove ? 'below' : 'above';
  // Both stacked sides stay available whatever the room: the card is clamped
  // into the band either way, so only the margin retires a held one.
  const side = settleInspectorSide(
    stackedRoomier,
    stackedRoomier === 'below' ? 'above' : 'below',
    Math.abs(roomBelow - roomAbove),
    true,
    heldSide,
    panelHeight * INSPECTOR_SIDE_HYSTERESIS,
  );
  const minX = edge - anchorX;
  const maxX = viewportWidth - edge - panelWidth - anchorX;
  const stackedX = typeof preferredX === 'number'
    ? preferredX
    : -panelWidth / 2;
  const preferredStackedX = Math.max(minX, Math.min(maxX, stackedX));
  const stackedY = side === 'below' ? gap : -panelHeight - gap;
  const placedY = Math.max(minY, Math.min(maxY, stackedY));
  // x is this family's free axis, so an obstacle is answered by sliding along
  // it rather than by changing sides. Both directions are tried from the
  // preference and the shorter honest move wins; a direction that runs out of
  // viewport is not a move at all. When neither direction clears — a card as
  // wide as the hole between two rails — the preference stands and the card
  // knowingly overlaps, which is the case A3's dim exists for. Without
  // obstacles both settles are no-ops and this is the clamp it always was.
  const stackedTop = anchorY + placedY;
  const stackedBottom = stackedTop + panelHeight;
  const pushedRight = settleCardRight(
    anchorX + preferredStackedX,
    panelWidth,
    stackedTop,
    stackedBottom,
    obstacles,
  );
  const pushedLeft = settleCardLeft(
    anchorX + preferredStackedX,
    panelWidth,
    stackedTop,
    stackedBottom,
    obstacles,
  );
  const rightFits = pushedRight + panelWidth <= viewportWidth - edge;
  const leftFits = pushedLeft >= edge;
  const rightMove = pushedRight - anchorX - preferredStackedX;
  const leftMove = anchorX + preferredStackedX - pushedLeft;
  let x = preferredStackedX;
  if (rightFits && (!leftFits || rightMove <= leftMove)) {
    x = pushedRight - anchorX;
  } else if (leftFits) {
    x = pushedLeft - anchorX;
  }
  return { family: 'stacked', side, x, y: placedY };
}

/**
 * Placement under the sticky lock: solve with the remembered per-selection
 * offsets as the preference, and on the first visible solve of a family —
 * a fresh selection, or a flip between families whose offsets measure
 * different axes — commit the solved offsets as that selection's own. A
 * left↔right flip stays inside the beside family, so the y offset survives
 * it. The side solved on is committed every frame, which is what the next
 * frame holds the card to: the offsets are sticky per selection, the side is
 * sticky per frame. DOM-free and mutation-only over the handles (no per-frame
 * allocation beyond the solve itself), so the frame loop calls it directly and
 * jsdom can exercise the contract without R3F.
 */
/** The solver takes its ten arguments as one object and destructures them at
 *  the signature, so it neither keeps nor mutates what it is handed — and this
 *  call is in a frame loop. One object, refilled. (Every card's frame loop
 *  fills and reads it inside one synchronous block, so sharing it across
 *  dialects is sharing a register, not state.) */
const STICKY_PLACEMENT_INPUT = {
  anchorX: 0,
  anchorY: 0,
  panelWidth: 0,
  panelHeight: 0,
  viewportWidth: 0,
  viewportHeight: 0,
  safeTop: INSPECTOR_SAFE_TOP_PX,
  edge: INSPECTOR_EDGE_PX,
  preferredY: undefined as number | undefined,
  preferredX: undefined as number | undefined,
  heldSide: null as SceneInspectorPlacementSide | null,
  obstacles: NO_OBSTACLES as readonly SceneInspectorObstacle[],
};

export function resolveStickyInspectorPlacement(
  handles: SceneInspectionHandles,
  anchorX: number,
  anchorY: number,
  viewportWidth: number,
  viewportHeight: number,
  obstacles: readonly SceneInspectorObstacle[] = NO_OBSTACLES,
  /** The stage's top and edge (`writeInspectionStage`): the rails' constants
   *  on every page that wears rails, the bar and the tabs on a phone. */
  safeTop: number = INSPECTOR_SAFE_TOP_PX,
  edge: number = INSPECTOR_EDGE_PX,
): SceneInspectorPlacement {
  const lock = handles.placementLock;
  const input = STICKY_PLACEMENT_INPUT;
  input.anchorX = anchorX;
  input.anchorY = anchorY;
  input.panelWidth = handles.measured.width;
  input.panelHeight = handles.measured.height;
  input.viewportWidth = viewportWidth;
  input.viewportHeight = viewportHeight;
  input.safeTop = safeTop;
  input.edge = edge;
  input.preferredY = lock.y ?? undefined;
  input.preferredX = lock.x ?? undefined;
  input.heldSide = lock.side;
  input.obstacles = obstacles;
  const placement = sceneInspectorPlacement(input);
  const { family } = placement;
  if (lock.family !== family) {
    lock.family = family;
    lock.y = family === 'beside' ? placement.y : null;
    lock.x = family === 'stacked' ? placement.x : null;
  }
  lock.side = placement.side;
  return placement;
}

// ——— A phone's entity card (the plan's T15) ————————————————————————————————
//
// On a phone the docked family is never the answer. A card taller than the
// band is not hung under the bar against an edge with its foot off the screen
// (measured before this: 340 × 782 at y 104 on a 659 px page, the tether's dot
// at x −7); it stands BESIDE its entity when a side leaves it a readable
// measure, STACKED above or below it otherwise, and it is as tall as the room
// on that side — its page body scrolls, never the card and never the page.
//
// ⭐ THE SEAT IS HELD, AND THE CARD STILL FOLLOWS. A selected peer turns with
// its colony (damped, not stopped) and the local node stands on the orbit
// target, the screen's centre line, where an unheld choice once strobed on
// last-bit float noise (`INSPECTOR_SIDE_HYSTERESIS`). So the decisions — the
// family, the side, the card's measure and its height — are taken once at an
// anchor point and held while the entity stays within
// `PHONE_CARD_SEAT_HOLD_PX` of it, and each is taken with that hold to spare.
// Inside the hold the card moves with its entity at exactly the tether's
// length, so the connector always ends on the entity, and it cannot leave the
// stage, because the room it was given is the room less the hold. Past the
// hold the seat is taken afresh where the entity now is: a step every 24 px
// of travel, never a card that breathes with every frame of it.

/** A phone's tether: the length of the connector between a card and its
 *  entity. The desktop's 42 px is a twelfth of a phone's stage spent twice
 *  over (once on the tether, once on the room it leaves the card); the mock
 *  draws a 15 px line out of an 11 px ring round the entity, and 24 is that
 *  reach with the dot ON the entity. */
export const PHONE_INSPECTOR_GAP_PX = 24;

/** The drift a phone's card seat holds through: the constellation solver's own
 *  hold (a walk keeps its verdict for this much travel of the anchor), so a
 *  tapped Cell and a tapped peer give way to motion by one measure. */
export const PHONE_CARD_SEAT_HOLD_PX = CONSTELLATION_UNAVAILABLE_RESOLVE_PX;

/** The narrowest a card may stand beside its entity. The four dialects are
 *  340 px columns; their phone pages are two facts to a row, and at 280 a
 *  column still holds a 16-character value at 13 px. On a phone on its side
 *  every anchor clears it on one side or the other (the stage is 718 px wide,
 *  and a card on the centre line has 359 − 24 − 24 = 311); in portrait only an
 *  entity at the stage's very edge does. */
export const PHONE_CARD_MIN_MEASURE_PX = 280;

/** The shortest a card may be made: its two edges, a 44 px head, the 45 px tag
 *  row and one 44 px row of facts. An entity standing off the stage (under
 *  the bar, past a side) has no room on either side, and a card of no height
 *  is no answer. */
export const PHONE_CARD_MIN_HEIGHT_PX = 2 + 44 + 45 + 44;

export interface PhoneCardMeasure {
  /** The card's measure in its seat: the dialect's own column, or what the
   *  side it stands on leaves when that is less. */
  width: number;
  /** The most height the card may take: the room on the side it stands on
   *  (beside: the stage's whole height), less the hold. */
  maxHeight: number;
}

export interface PhoneCardSeat extends PhoneCardMeasure {
  family: 'beside' | 'stacked';
  side: SceneInspectorPlacementSide;
  /** Where the entity stood when the seat was taken. */
  anchorX: number;
  anchorY: number;
  /** The stage and the natural measure it was taken in: either changing is a
   *  new question, not drift. */
  box: InspectionStageBox;
  naturalWidth: number;
}

/**
 * Where a phone's entity card stands, decided at one anchor point. Pure.
 *
 * Beside when either side leaves `PHONE_CARD_MIN_MEASURE_PX` after the tether
 * and the hold (the roomier side; a held side keeps the card under the same
 * quarter-card hysteresis the desktop solver applies); stacked otherwise,
 * above or below by the same rule. The measure is the dialect's column or the
 * side's room, whichever is less; the height is the stage's (beside) or the
 * room on the chosen side (stacked), less the hold, never under
 * `PHONE_CARD_MIN_HEIGHT_PX`.
 */
export function phoneCardSeat({
  anchorX,
  anchorY,
  naturalWidth,
  box,
  heldFamily = null,
  heldSide = null,
  gap = PHONE_INSPECTOR_GAP_PX,
  hold = PHONE_CARD_SEAT_HOLD_PX,
}: {
  anchorX: number;
  anchorY: number;
  naturalWidth: number;
  box: InspectionStageBox;
  heldFamily?: PhoneCardSeat['family'] | null;
  heldSide?: SceneInspectorPlacementSide | null;
  gap?: number;
  hold?: number;
}): PhoneCardSeat {
  const stageWidth = box.right - box.left;
  const stageHeight = box.bottom - box.top;
  const measure = Math.max(0, Math.min(naturalWidth, stageWidth));
  const roomRight = box.right - anchorX - gap - hold;
  const roomLeft = anchorX - box.left - gap - hold;
  const floor = Math.min(measure, PHONE_CARD_MIN_MEASURE_PX);
  const canRight = roomRight >= floor;
  const canLeft = roomLeft >= floor;
  const seated = { anchorX, anchorY, box: { ...box }, naturalWidth };
  if (canRight || canLeft) {
    const roomier = canRight && (!canLeft || roomRight >= roomLeft) ? 'right' : 'left';
    const side = settleInspectorSide(
      roomier,
      roomier === 'right' ? 'left' : 'right',
      Math.abs(roomRight - roomLeft),
      roomier === 'right' ? canLeft : canRight,
      heldFamily === 'beside' ? heldSide : null,
      measure * INSPECTOR_SIDE_HYSTERESIS,
    );
    const room = side === 'right' ? roomRight : roomLeft;
    return {
      family: 'beside',
      side,
      width: Math.floor(Math.min(measure, room)),
      maxHeight: Math.max(PHONE_CARD_MIN_HEIGHT_PX, Math.floor(stageHeight)),
      ...seated,
    };
  }
  const roomAbove = anchorY - box.top - gap - hold;
  const roomBelow = box.bottom - anchorY - gap - hold;
  const roomier = roomBelow >= roomAbove ? 'below' : 'above';
  const side = settleInspectorSide(
    roomier,
    roomier === 'below' ? 'above' : 'below',
    Math.abs(roomBelow - roomAbove),
    true,
    heldFamily === 'stacked' ? heldSide : null,
    (stageHeight / 2) * INSPECTOR_SIDE_HYSTERESIS,
  );
  const room = side === 'below' ? roomBelow : roomAbove;
  return {
    family: 'stacked',
    side,
    width: Math.floor(measure),
    maxHeight: Math.max(PHONE_CARD_MIN_HEIGHT_PX, Math.floor(room)),
    ...seated,
  };
}

/** Does a held seat still stand for an entity at (anchorX, anchorY) in this
 *  stage? Within the hold on both axes, the same stage, the same column. */
export function phoneCardSeatHolds(
  seat: PhoneCardSeat,
  anchorX: number,
  anchorY: number,
  box: InspectionStageBox,
  naturalWidth: number,
  hold: number = PHONE_CARD_SEAT_HOLD_PX,
): boolean {
  return Math.abs(anchorX - seat.anchorX) <= hold
    && Math.abs(anchorY - seat.anchorY) <= hold
    && seat.box.left === box.left
    && seat.box.top === box.top
    && seat.box.right === box.right
    && seat.box.bottom === box.bottom
    && seat.naturalWidth === naturalWidth;
}

/**
 * The card's offset from its entity in a held seat, for a card of the
 * measured size. Pure.
 *
 * Beside: the tether's length to the side, the free axis (y) at the sticky
 * offset or centred, clamped into the stage. Stacked: the tether's length
 * above or below, the free axis (x) the same way. The stacked y is clamped
 * into the stage as well, which is a no-op for a card no taller than its seat
 * inside the hold and keeps a card whose new measure has not reached the DOM
 * yet on the stage for the frame it takes.
 */
export function phoneCardPlacement({
  seat,
  anchorX,
  anchorY,
  panelWidth,
  panelHeight,
  box,
  preferredX,
  preferredY,
  gap = PHONE_INSPECTOR_GAP_PX,
}: {
  seat: PhoneCardSeat;
  anchorX: number;
  anchorY: number;
  panelWidth: number;
  panelHeight: number;
  box: InspectionStageBox;
  preferredX?: number;
  preferredY?: number;
  gap?: number;
}): SceneInspectorPlacement {
  const minY = box.top - anchorY;
  const maxY = Math.max(minY, box.bottom - panelHeight - anchorY);
  if (seat.family === 'beside') {
    const besideY = typeof preferredY === 'number' ? preferredY : -panelHeight / 2;
    return {
      family: 'beside',
      side: seat.side,
      x: seat.side === 'right' ? gap : -gap - panelWidth,
      y: Math.max(minY, Math.min(maxY, besideY)),
      gap,
    };
  }
  const minX = box.left - anchorX;
  const maxX = Math.max(minX, box.right - panelWidth - anchorX);
  const stackedX = typeof preferredX === 'number' ? preferredX : -panelWidth / 2;
  const stackedY = seat.side === 'below' ? gap : -panelHeight - gap;
  return {
    family: 'stacked',
    side: seat.side,
    x: Math.max(minX, Math.min(maxX, stackedX)),
    y: Math.max(minY, Math.min(maxY, stackedY)),
    gap,
  };
}

const PHONE_SEAT_BOX_SCRATCH: InspectionStageBox = { left: 0, top: 0, right: 0, bottom: 0 };

/** Tell the card a new measure, only when it is one: the store notifies, and
 *  the card re-renders at most once per re-seat. */
function publishPhoneMeasure(handles: SceneInspectionHandles, seat: PhoneCardSeat): void {
  const current = handles.phoneMeasure;
  if (current && current.width === seat.width && current.maxHeight === seat.maxHeight) return;
  handles.phoneMeasure = { width: seat.width, maxHeight: seat.maxHeight };
  handles.layoutListeners.forEach((listener) => listener());
}

/**
 * The phone's answer to `resolveStickyInspectorPlacement`: hold the seat while
 * the entity stays inside the hold, take it afresh when it leaves, and place
 * the card in it under the same per-selection sticky offsets. Mutation-only
 * over the handles; allocates only on a re-seat.
 */
export function resolvePhoneInspectorPlacement(
  handles: SceneInspectionHandles,
  anchorX: number,
  anchorY: number,
  stage: InspectionStage,
): SceneInspectorPlacement {
  const box = PHONE_SEAT_BOX_SCRATCH;
  box.left = stage.edge;
  box.top = stage.safeTop;
  box.right = stage.width - stage.edge;
  box.bottom = stage.height - stage.edge;
  // The dialect's own column, not the measured box: on a phone the measured
  // box IS the last seat's measure, and a seat decided from it would only
  // ever shrink.
  const naturalWidth = handles.defaultSize.width;
  let seat = handles.phoneSeat;
  if (!seat || !phoneCardSeatHolds(seat, anchorX, anchorY, box, naturalWidth)) {
    seat = phoneCardSeat({
      anchorX,
      anchorY,
      naturalWidth,
      box,
      heldFamily: seat?.family ?? null,
      heldSide: seat?.side ?? null,
    });
    handles.phoneSeat = seat;
    publishPhoneMeasure(handles, seat);
  }
  const lock = handles.placementLock;
  const placement = phoneCardPlacement({
    seat,
    anchorX,
    anchorY,
    panelWidth: handles.measured.width,
    panelHeight: handles.measured.height,
    box,
    preferredX: lock.family === 'stacked' ? lock.x ?? undefined : undefined,
    preferredY: lock.family === 'beside' ? lock.y ?? undefined : undefined,
  });
  if (lock.family !== placement.family) {
    lock.family = placement.family;
    lock.y = placement.family === 'beside' ? placement.y : null;
    lock.x = placement.family === 'stacked' ? placement.x : null;
  }
  lock.side = placement.side;
  return placement;
}

/**
 * What the frame writer commits when the card has merely moved: the card's own
 * translation and the connector's one free coordinate. Two properties, both
 * genuinely different every time the gate opens.
 */
export function inspectionFrameKey(
  side: SceneInspectorPlacementSide,
  cardX: number,
  cardY: number,
  width: number,
  height: number,
  accent: string,
): string {
  return `${side}:${inspectorFrameBucket(cardX)}:${inspectorFrameBucket(cardY)}`
    + `:${Math.round(width)}:${Math.round(height)}:${accent}`;
}

/**
 * What the frame writer commits when the connector has changed *character*:
 * the side it leaves the card from decides its axis, its gradient direction
 * and which four edges are cleared; the accent decides every colour it paints;
 * the card box decides the measure its free coordinate is clamped into. A card
 * that is only drifting shares all three with the frame before it, so the
 * gradients, shadows and dataset it already carries are already correct.
 */
export function inspectionConnectorRestyleKey(
  side: SceneInspectorPlacementSide,
  accent: string,
  width: number,
  height: number,
): string {
  return `${side}:${accent}:${Math.round(width)}x${Math.round(height)}`;
}

/** Everything about the connector that does not depend on where the card
 * currently sits: axis, cleared edges, gradient, glow, accent, direction. */
/** Connector dots this writer has painted at least once. A dot it has never
 *  painted is not changing colour, it is being drawn — and the restyle key
 *  cannot say which, because a re-measure empties it too. */
const PAINTED_CONNECTOR_DOTS = new WeakSet<HTMLElement>();

function restyleLeader(
  line: HTMLSpanElement,
  anchor: HTMLSpanElement,
  side: SceneInspectorPlacementSide,
  gap: number,
  accent: string,
  directionDataKey: string,
): void {
  const horizontal = side === 'left' || side === 'right';
  const firstPaint = !PAINTED_CONNECTOR_DOTS.has(anchor);
  PAINTED_CONNECTOR_DOTS.add(anchor);
  // A RE-TINT IS A STATE CHANGE, and rides `flip` like the fact that caused
  // it: selecting a LINE FACT re-coloured the dot and both glows in the frame
  // of the press while the row beside it eased (report C, 2). The first paint
  // is not a change — React mounts the dot in chrome orange and this pass
  // gives it the dialect's colour on the next frame — so it lands as drawn.
  // Colour and glow only: the offsets below move with the side, and a side
  // change is a jump the card makes, not a tint.
  //
  // ⚠️ The line's own gradient still steps: an image does not interpolate,
  // and this pass writes it whole. Its glow eases with the dot's.
  anchor.style.transition = firstPaint
    ? 'none'
    : `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
  line.style.transition = firstPaint
    ? 'none'
    : `box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
  line.style.width = horizontal ? `${gap}px` : '2px';
  line.style.height = horizontal ? '2px' : `${gap}px`;
  line.style.left = '';
  line.style.right = '';
  line.style.top = '';
  line.style.bottom = '';
  anchor.style.left = '';
  anchor.style.right = '';
  anchor.style.top = '';
  anchor.style.bottom = '';
  anchor.style.borderColor = accent;
  anchor.style.boxShadow = `0 0 9px ${accent}99`;
  line.style.boxShadow = `0 0 7px ${accent}55`;
  line.dataset[directionDataKey] = side;

  // Both stops are the accent: near-opaque at the entity end, `38` as it
  // reaches the card. The faint end used to be a hardcoded `cyanWire`, which
  // was invisible on the cell dialect only because the cell dialect was cyan
  // too — every other card drew a tether that changed hue halfway across for
  // no reason anyone could state. A tether belongs to one thing, so it is one
  // colour fading out, and it follows whichever dialect is doing the pointing.
  // Each span is pinned to ONE corner of the card here, on the axis the side
  // fixes, and the free axis is pinned at zero — {@link positionLeader} moves
  // it from there. Both offsets on this pass are layout properties, which is
  // exactly why the free one may not be: this runs when the connector changes
  // character, and that one runs on every frame the card drifts.
  if (side === 'right') {
    line.style.background = `linear-gradient(90deg,${accent}dd,${accent}38)`;
    line.style.left = `${-gap}px`;
    line.style.top = '0px';
    anchor.style.left = `${-gap - 4}px`;
    anchor.style.top = '0px';
  } else if (side === 'left') {
    line.style.background = `linear-gradient(90deg,${accent}38,${accent}dd)`;
    line.style.right = `${-gap}px`;
    line.style.top = '0px';
    anchor.style.right = `${-gap - 4}px`;
    anchor.style.top = '0px';
  } else if (side === 'below') {
    line.style.background = `linear-gradient(180deg,${accent}dd,${accent}38)`;
    line.style.top = `${-gap}px`;
    line.style.left = '0px';
    anchor.style.top = `${-gap - 4}px`;
    anchor.style.left = '0px';
  } else {
    line.style.background = `linear-gradient(180deg,${accent}38,${accent}dd)`;
    line.style.bottom = `${-gap}px`;
    line.style.left = '0px';
    anchor.style.bottom = `${-gap - 4}px`;
    anchor.style.left = '0px';
  }
}

/**
 * The connector's one free coordinate: where along the card's near edge the
 * line meets it. The beside family slides it vertically, the stacked family
 * horizontally, and both keep it 15px clear of the card's corners.
 *
 * ⚠️ This is the only thing the frame loop writes to the connector, so it may
 * not write a layout property: the card beside it moves by `translate3d` for
 * that reason, and an `top` / `left` here put a positioned layout back on the
 * per-frame path for the whole time a card is open under an orbiting camera.
 * The pin is {@link restyleLeader}'s job; this is a displacement from it.
 *
 * ⚠️ `translate` rather than `transform`, and the two are not interchangeable
 * here: the dot enters on a keyframe that animates `transform` with a forwards
 * fill, so an inline `transform` on it would be overridden for the element's
 * whole life. The independent property applies BEFORE `transform`, so the
 * entry still scales the dot about its own centre, in place.
 */
function positionLeader(
  line: HTMLSpanElement,
  anchor: HTMLSpanElement,
  placement: SceneInspectorPlacement,
  panelWidth: number,
  panelHeight: number,
  dpr: number,
): void {
  if (placement.side === 'left' || placement.side === 'right') {
    const top = snapToDevicePixel(Math.max(15, Math.min(panelHeight - 15, -placement.y)), dpr);
    line.style.translate = `0px ${top}px`;
    anchor.style.translate = `0px ${top - 4}px`;
    return;
  }
  const left = snapToDevicePixel(Math.max(15, Math.min(panelWidth - 15, -placement.x)), dpr);
  line.style.translate = `${left}px 0px`;
  anchor.style.translate = `${left - 4}px 0px`;
}

/**
 * The whole DOM side of one frame, behind two gates. The outer gate asks
 * whether the card has moved far enough to be worth a write at all; the inner
 * one asks whether the connector would come out looking any different. A card
 * that is merely drifting under the galaxy's spin passes the first and fails
 * the second, so it costs three property writes instead of twenty-one.
 *
 * DOM-only and mutation-only over the handles, so the frame loop calls it
 * directly and jsdom can exercise the contract without R3F.
 */
export function commitInspectionFrame(
  handles: SceneInspectionHandles,
  placement: SceneInspectorPlacement,
  cardX: number,
  cardY: number,
): void {
  const card = handles.card;
  const leader = handles.leader;
  const leaderDot = handles.leaderDot;
  if (!card || !leader || !leaderDot) return;
  const { width, height } = handles.measured;
  const frameKey = inspectionFrameKey(
    placement.side,
    cardX,
    cardY,
    width,
    height,
    handles.accent,
  );
  if (frameKey === handles.frameKey) return;
  handles.frameKey = frameKey;
  // Repaint the connector only when it would come out different. A drifting
  // card keeps its gradient, its two glows, its cleared edges and both dataset
  // words; all that has actually changed is where it is.
  // A phone's tether is shorter; the key says so only where it is, so every
  // key a desktop has ever written is the key it writes.
  const gap = placement.gap ?? INSPECTOR_GAP_PX;
  const restyleKey = inspectionConnectorRestyleKey(
    placement.side,
    handles.accent,
    width,
    height,
  ) + (gap === INSPECTOR_GAP_PX ? '' : `:${gap}`);
  if (restyleKey !== handles.restyleKey) {
    handles.restyleKey = restyleKey;
    card.dataset[handles.placementDataKey] = placement.side;
    restyleLeader(
      leader,
      leaderDot,
      placement.side,
      gap,
      handles.accent,
      handles.connectorDataKey,
    );
  }
  // On the device's own pixels: a card's text is rastered once and a fraction
  // of a device pixel resamples all of it (M-6). A property read, not layout.
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
  card.style.transform = `translate3d(${snapToDevicePixel(cardX, dpr)}px, ${snapToDevicePixel(cardY, dpr)}px, 0)`;
  positionLeader(leader, leaderDot, placement, width, height, dpr);
}

/**
 * Scene half of an inspector: an empty group at the entity's position,
 * rendered inside a scene overlay so it inherits that scene's transform.
 * Each frame it projects that point and writes the card / connector styles
 * through the handles channel. It renders no geometry of its own.
 */
/**
 * The box the card is PLACED INTO, which is not always the box the scene is
 * PROJECTED FROM — and the solver must be given the first.
 *
 * R3F's `size` is the Canvas CSS box. The card layer is
 * {@link INSPECTION_LAYER_STYLE}: `position: fixed`, inset 0, so its box is
 * the layout viewport. Those two agreed on every screen this instrument had
 * ever been read on, and the frame loop said so in a comment — until an 11"
 * iPad in landscape Safari, where the browser's toolbar takes 75px of window
 * that `env()` does not report: the canvas was laid out `100vh` = 763px tall
 * inside a 688px window (fixed in `ui-app/index.html`, which is why this is
 * belt AND braces).
 *
 * ⭐⭐⭐ MIXING THE TWO IS NOT AN OFFSET ERROR, IT IS A FAMILY FLIP. The
 * solver docks when `minY >= maxY`, and with the card capped at the band
 * (570px) the two heights land on either side of that comparison:
 *
 *     688 → maxY = 688 − 14 − 570 − anchorY = 104 − anchorY == minY → DOCKED
 *     763 → maxY = 763 − 14 − 570 − anchorY = 179 − anchorY  > minY → BESIDE
 *
 * So the card resolved to the docked composition at y=104 on one frame and
 * the beside composition at y=179 on the next, forever: measured on the real
 * device, 213 moves in 214 frames, 256px apart, and the frame rate halved to
 * 27fps carrying the relayout. That is exactly the ghost the `>=` above is
 * written against — "a card that flickers between two compositions forever" —
 * arriving through a door that comparison does not guard.
 *
 * Both boxes share an origin (the Canvas is full-bleed from the window's
 * top-left and the layer is inset 0), so the ANCHOR is honest in either and
 * keeps being read from `size`, which is where the projection happens. It is
 * only the EXTENT the solver reasons about that has to come from the layer.
 */
export function inspectionStageViewport(
  canvasWidth: number,
  canvasHeight: number,
  layer: InspectionCardSize | null,
): InspectionCardSize {
  return writeInspectionStageViewport(
    { width: canvasWidth, height: canvasHeight },
    canvasWidth,
    canvasHeight,
    layer,
  );
}

/** The same answer, into a box the caller owns. The frame loop asks this
 *  question sixty times a second for as long as a card is open, and a literal
 *  per frame is a literal per frame. */
export function writeInspectionStageViewport(
  target: InspectionCardSize,
  canvasWidth: number,
  canvasHeight: number,
  layer: InspectionCardSize | null,
): InspectionCardSize {
  target.width = layer && layer.width > 0 ? layer.width : canvasWidth;
  target.height = layer && layer.height > 0 ? layer.height : canvasHeight;
  return target;
}

/**
 * ⭐⭐⭐ AND IT IS MEASURED WITH THE CARD'S OWN EXPRESSION, NOT A VIEWPORT READ.
 *
 * The docked family is a fixpoint only because the card caps its height AT the
 * band the solver clamps into — `CARD_DOCK_RESERVE_PX` is 118 because the band
 * is `safeTop + edge` = 104 + 14. That cap is CSS, and since the safe-area
 * work it has been spelled `viewportMinusSafeArea('height', 118)`: the
 * viewport LESS THE INSETS. The solver went on being handed the whole
 * viewport, and on every screen that has ever run this, every inset was `0px`
 * and the two agreed.
 *
 * An iPad reports a 25px home indicator. So the card capped itself to 545 and
 * the solver's band was 570, and a capped card is no longer as tall as the
 * band it was capped to:
 *
 *     docks → caps to 545 → 545 < 570, so it is not docked any more →
 *     drops the cap → grows past the band → docks → caps to 545 → …
 *
 * — which is precisely the flicker `sceneInspectorPlacement`'s `>=` is written
 * against, arriving through the one door that comparison cannot watch: not the
 * comparison being wrong, but the two sides of it being measured against
 * different heights. Live on the device: 300 moves in 300 frames.
 *
 * So the ruler is a box carrying the identical `calc`, and the two cannot
 * drift again without drifting together. (With a nonzero TOP inset this is
 * conservative by that inset — `safeTop` already clears the top and this
 * subtracts it a second time — which loses a notch's worth of band on a phone
 * and can never reintroduce a flicker. A tight band is a composition; two
 * heights are a strobe.)
 */
let stageRuler: HTMLDivElement | null = null;

function readInspectionStageBox(): InspectionCardSize | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!stageRuler || !stageRuler.isConnected) {
    const ruler = document.createElement('div');
    ruler.setAttribute('data-scene-inspection-stage-ruler', 'true');
    ruler.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none';
    ruler.style.width = viewportMinusSafeArea('width');
    ruler.style.height = viewportMinusSafeArea('height');
    document.body.appendChild(ruler);
    stageRuler = ruler;
  }
  const box = stageRuler.getBoundingClientRect();
  return box.width > 0 && box.height > 0
    ? { width: box.width, height: box.height }
    : null;
}

/**
 * THE STAGE, AS BOTH SOLVERS TAKE IT: the box every plate and every card is
 * kept inside, in the inspection layer's coordinates — which are the canvas's,
 * since the layer is fixed at inset 0 and the canvas is full-bleed.
 *
 * Both solvers state that box the same way, and this is their spelling of it:
 * a plate or a card stands in `[edge, width − edge] × [safeTop, height − edge]`.
 * On a page that wears rails that is what it always was — the ruler's box (the
 * viewport less the safe area), 104 px under the top, 14 px from every other
 * side. On a phone it is the band between the bar and the module tabs and
 * between the safe area's two sides, less {@link PHONE_INSPECTOR_EDGE_PX} — a
 * box whose four sides need not be the same distance from the screen's, which
 * the spelling holds by stating `width` and `height` as the far sides plus the
 * edge (`inspectionStageOfBox`).
 */
export interface InspectionStage {
  width: number;
  height: number;
  safeTop: number;
  edge: number;
}

/** A phone's stage as four sides, in the layer's coordinates. */
export interface InspectionStageBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What the stage is decided from, kept off the frame loop: the ruler's box,
 *  the safe-area insets, the layout class and where a phone's sheet docks. */
export interface InspectionStageReading {
  layer: InspectionCardSize | null;
  insets: MenuInsets;
  layoutClass: HudLayoutClass;
  dock: PhoneDock;
}

const NO_INSETS: MenuInsets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/**
 * A phone's stage (the plan's T11): under the 44 px bar, over the module tabs
 * (60 px under the stage in portrait, 44 beside it on its side), inside the
 * safe area on every side, and {@link PHONE_INSPECTOR_EDGE_PX} clear of all
 * four. `layer` is the ruler's box — the viewport LESS the insets, which is
 * the HUD root's own box — so the bar's top is the top inset and the tabs'
 * floor is the root's.
 */
export function phoneInspectionStageBox(
  layer: InspectionCardSize,
  insets: MenuInsets,
  dock: PhoneDock,
): InspectionStageBox {
  return {
    left: insets.left + PHONE_INSPECTOR_EDGE_PX,
    top: insets.top + STATUS_STRIP_HEIGHTS.phone + PHONE_INSPECTOR_EDGE_PX,
    right: insets.left + layer.width - PHONE_INSPECTOR_EDGE_PX,
    bottom: insets.top + layer.height - MODULE_TABS_HEIGHT_PX[dock] - PHONE_INSPECTOR_EDGE_PX,
  };
}

/** Four sides into the solvers' spelling, into a box the caller owns. */
export function inspectionStageOfBox(
  target: InspectionStage,
  box: InspectionStageBox,
): InspectionStage {
  target.edge = box.left;
  target.safeTop = box.top;
  target.width = box.right + box.left;
  target.height = box.bottom + box.left;
  return target;
}

/** …and back, for anything that reasons about the box rather than solving in
 *  it (the phone's seat band). */
export function inspectionStageBox(stage: InspectionStage): InspectionStageBox {
  return {
    left: stage.edge,
    top: stage.safeTop,
    right: stage.width - stage.edge,
    bottom: stage.height - stage.edge,
  };
}

const PHONE_LAYER_SCRATCH: InspectionCardSize = { width: 0, height: 0 };
const PHONE_BOX_SCRATCH: InspectionStageBox = { left: 0, top: 0, right: 0, bottom: 0 };

/**
 * The stage this frame, into a box the frame loop owns: ONE answer for the
 * constellation and the four entity cards, so a phone cannot seat a plate in
 * one box and a card in another.
 *
 * Off a phone — and with no reading at all — it is exactly the stage the two
 * solvers always had: `writeInspectionStageViewport`'s extent, the 104 px top
 * and the 14 px edge, as literals, so nothing a desktop solves can move.
 */
export function writeInspectionStage(
  target: InspectionStage,
  canvasWidth: number,
  canvasHeight: number,
  reading: InspectionStageReading | null,
): InspectionStage {
  if (!reading || reading.layoutClass !== 'phone') {
    writeInspectionStageViewport(target, canvasWidth, canvasHeight, reading?.layer ?? null);
    target.safeTop = INSPECTOR_SAFE_TOP_PX;
    target.edge = INSPECTOR_EDGE_PX;
    return target;
  }
  const { insets, layer } = reading;
  PHONE_LAYER_SCRATCH.width = layer && layer.width > 0
    ? layer.width
    : canvasWidth - insets.left - insets.right;
  PHONE_LAYER_SCRATCH.height = layer && layer.height > 0
    ? layer.height
    : canvasHeight - insets.top - insets.bottom;
  const box = phoneInspectionStageBox(PHONE_LAYER_SCRATCH, insets, reading.dock);
  PHONE_BOX_SCRATCH.left = box.left;
  PHONE_BOX_SCRATCH.top = box.top;
  PHONE_BOX_SCRATCH.right = box.right;
  PHONE_BOX_SCRATCH.bottom = box.bottom;
  return inspectionStageOfBox(target, PHONE_BOX_SCRATCH);
}

/**
 * The reading the stage is decided from, kept OFF the frame loop:
 * `handles.measured` is read from a ResizeObserver for the same reason —
 * nothing here may read layout sixty times a second. The ruler's box is the
 * layout viewport less the safe area by construction, so it is read when the
 * viewport itself changes; `visualViewport` as well as `resize`, because on a
 * tablet the browser's chrome is what moves, and it does not always fire the
 * window's own event. The insets are read only on a phone — a page that wears
 * rails reads none, so no probe is ever appended there — and the class and
 * the dock are the HUD's own answers (`useHudLayoutClass`, `usePhoneDock`).
 * The cell dialect's constellation solves against the same stage and holds
 * the same rule: no layout read in its own frame loop either.
 */
export function useInspectionStage(
  /** Told after every re-reading, for a caller that keeps something of it as
   *  React state (the phone's plate measures). Never called in a frame. */
  onMeasure?: (reading: InspectionStageReading) => void,
): { readonly current: InspectionStageReading } {
  const layoutClass = useHudLayoutClass();
  const dock = usePhoneDock();
  const reading = useRef<InspectionStageReading>({
    layer: readInspectionStageBox(),
    insets: NO_INSETS,
    layoutClass,
    dock,
  });
  const listener = useRef(onMeasure);
  listener.current = onMeasure;
  useEffect(() => {
    const measure = () => {
      reading.current = {
        layer: readInspectionStageBox(),
        insets: layoutClass === 'phone' && typeof document !== 'undefined'
          ? readSafeAreaInsets(document)
          : NO_INSETS,
        layoutClass,
        dock,
      };
      listener.current?.(reading.current);
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    const visual = window.visualViewport;
    visual?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      visual?.removeEventListener('resize', measure);
    };
  }, [layoutClass, dock]);
  return reading;
}

export function SceneInspectionAnchor({
  position,
  handles,
  obstacles,
  onCardFrame,
  onCardHidden,
}: {
  position: [number, number, number];
  handles: SceneInspectionHandles;
  /**
   * The HUD boxes this card must compose around, from
   * `useHudOcclusionRects()`. Read in the frame loop, so the reading has to be
   * one array kept current in place — a fresh array per measurement would be
   * a new prop, a re-render of the dialect, and nothing gained.
   */
  obstacles?: readonly SceneInspectorObstacle[];
  /**
   * Dialect hook for screen-space channels of its own, handed the projected
   * anchor point and the chosen placement while the entity is on screen. It
   * runs inside the frame loop and must not allocate.
   */
  onCardFrame?: (
    anchorX: number,
    anchorY: number,
    placement: SceneInspectorPlacement,
  ) => void;
  onCardHidden?: () => void;
}) {
  const anchorRef = useRef<THREE.Group>(null);
  const projected = useRef(new THREE.Vector3());
  const stageReading = useInspectionStage();
  const stageScratch = useRef<InspectionStage>({ width: 0, height: 0, safeTop: 0, edge: 0 });

  useFrame(({ camera, size }) => {
    const anchor = anchorRef.current;
    const card = handles.card;
    const leader = handles.leader;
    const leaderDot = handles.leaderDot;
    if (!anchor || !card || !leader || !leaderDot) return;

    anchor.updateWorldMatrix(true, false);
    projected.current
      .setFromMatrixPosition(anchor.matrixWorld)
      .project(camera);
    // A card on its way out is not repositioned and not re-shown: its opacity
    // belongs to the exit for as long as the exit lasts.
    if (handles.leaving) return;
    const visible = projected.current.z >= -1
      && projected.current.z <= 1
      && Math.abs(projected.current.x) <= 1.08
      && Math.abs(projected.current.y) <= 1.08;
    if (visible !== handles.visible) {
      handles.visible = visible;
      card.style.opacity = visible ? '1' : '0';
    }
    if (!visible) {
      onCardHidden?.();
      return;
    }

    // The anchor is projected in the Canvas's box, which is where the
    // projection happens and where the two boxes share an origin. The STAGE
    // the solver reasons about is the layer's, which is not always the same
    // box — see `inspectionStageViewport`.
    const anchorX = (projected.current.x * 0.5 + 0.5) * size.width;
    const anchorY = (-projected.current.y * 0.5 + 0.5) * size.height;
    const stage = writeInspectionStage(
      stageScratch.current,
      size.width,
      size.height,
      stageReading.current,
    );
    // A phone seats its card by its own rule (never docked; beside or stacked
    // in a held seat, as tall as the room). Every page that wears rails takes
    // the solver it always had, with the arguments it always had.
    const placement = stageReading.current.layoutClass === 'phone'
      ? resolvePhoneInspectorPlacement(handles, anchorX, anchorY, stage)
      : resolveStickyInspectorPlacement(
        handles,
        anchorX,
        anchorY,
        stage.width,
        stage.height,
        obstacles,
        stage.safeTop,
        stage.edge,
      );
    setInspectionLayout(handles, placement);
    // Ahead of the write gate on purpose: the dialect's own screen-space
    // channels are mutation-only and must see every frame the entity is on
    // screen for, gate or no gate.
    onCardFrame?.(anchorX, anchorY, placement);
    commitInspectionFrame(
      handles,
      placement,
      anchorX + placement.x,
      anchorY + placement.y,
    );
  });

  return <group ref={anchorRef} position={position} />;
}

/** Full-viewport layer the card is translated inside: it must not capture
 * pointers, so scene clicks outside the card still reach the Canvas. */
export const INSPECTION_LAYER_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 40,
  overflow: 'hidden',
  pointerEvents: 'none',
  userSelect: 'none',
  // The cards' own root, and it declares a voice for the same reason
  // `HudOverlay`'s does: this layer is mounted OUTSIDE the overlay, so a card
  // leaf that names no face would inherit the body's `ui-monospace` rather
  // than the HUD's (report F, F-3). Five dialects hang under it.
  fontFamily: HUD_FONTS.mono,
};

/** The card starts invisible: it has no honest screen position until the
 * anchor has projected the entity once — and the fade from that zero is the
 * chassis's ONE entrance, for all five dialects.
 *
 * It is the REVEAL rung, not the enter one, and that is E1's ruling rather
 * than a leftover: a card does not travel. It appears where the solver put
 * it, at the size it will keep, and the only thing that changes is whether
 * you can see it — which is the same event as a fact arriving under the probe
 * or a panel giving way under the card, and they are one number now.
 * `HUD_MOTION.enter` is 360 and belongs to things with a distance in them: a
 * bar growing to its measure, a hop locking on the route.
 *
 * It is a fade and nothing else. The cell card used to slide its body 12 px in
 * over 280 ms while this frame faded over 120 and the tether dot popped over
 * 360 — three enters on two elements, none of them the same length — and the
 * four network dialects had only the pop. A card is one object; it arrives
 * once. The transform is spoken for by the frame writer, which sets it every
 * frame the entity is on screen, so a chassis that also animated position
 * would be two authors on one property. */
export const INSPECTION_CARD_STYLE: CSSProperties = {
  position: 'absolute',
  opacity: 0,
  pointerEvents: 'none',
  userSelect: 'text',
  willChange: 'transform',
  transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`,
};

/**
 * …and the one exit, which no dialect had at all.
 *
 * A card, its leader and its dot were unmounted in a single frame: the only
 * transition in the app that is a CUT (report E, E-5). The dialect holds its
 * subject for `HUD_MOTION.flip` after the close and hands the card `leaving`;
 * this writes the fade and tells the frame writer to keep its hands off a card
 * on its way out — a card that was repositioned mid-exit would slide as it
 * faded, which is a second gesture nobody asked for.
 *
 * Written imperatively for the reason A3's dim is: the frame writer owns
 * `opacity` on this element, so React's own idea of the style is already stale
 * and re-rendering it would not move anything.
 *
 * ⭐ AND AN EXIT THAT IS CALLED OFF HANDS THE CARD BACK TO THE ENTRANCE (C-3).
 * A click on another entity starts the open card's exit on its pointer-up and
 * selects the next one on its click, so the next card MOUNTS while `leaving`
 * is still true and this wrote the exit's 120 ms `ease` onto a card that had
 * never been shown; the app then cancels the hold, React never rewrites an
 * inline style it believes unchanged, and the card arrived on the exit's
 * timing instead of the chassis's one entrance. So when `leaving` goes false
 * on an element the exit has written, the entrance's transition is put back
 * and the frame writer is told the card is not shown (`handles.visible`), so
 * its next frame shows it through `reveal` — the same way a card re-selected
 * mid-fade comes back instead of standing at whatever opacity the fade left.
 */
export function useSceneInspectionExit(
  handles: SceneInspectionHandles,
  card: RefObject<HTMLDivElement | null>,
  leaving: boolean,
  reduced = false,
): void {
  // The element the exit last wrote its fade onto, so a cancelled exit is
  // undone on exactly that card and never on one it did not touch.
  const exitedRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    handles.leaving = leaving;
    const element = card.current;
    if (!element) return;
    if (!leaving) {
      if (exitedRef.current !== element) return;
      exitedRef.current = null;
      element.style.transition = String(INSPECTION_CARD_STYLE.transition);
      handles.visible = false;
      return;
    }
    element.style.transition = reduced
      ? 'none'
      : `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
    element.style.opacity = '0';
    exitedRef.current = element;
  }, [handles, card, leaving, reduced]);
}

/** The tether's appearance for the one frame before the anchor has projected
 *  the entity and `restyleLeader` has taken the element over. It is still the
 *  dialect's own accent: the chassis has no colour of its own, and a first
 *  frame painted in somebody else's cyan is a flash of the wrong organism. */
function inspectionLeaderStyle(accent: string): CSSProperties {
  return {
    position: 'absolute',
    zIndex: 2,
    background: `linear-gradient(90deg,${accent}24,${HUD_COLORS.orange}bb)`,
    boxShadow: `0 0 7px ${accent}55`,
    pointerEvents: 'none',
  };
}

/** The dot has no entrance of its own any more: it is part of the card and it
 *  arrives with the card (`INSPECTION_CARD_STYLE`). Its 360 ms overshoot pop
 *  was the third simultaneous enter on a surface that has one. */
const INSPECTION_LEADER_DOT_STYLE: CSSProperties = {
  position: 'absolute',
  zIndex: 2,
  width: 9,
  height: 9,
  boxSizing: 'border-box',
  borderRadius: '50%',
  border: `1px solid ${HUD_COLORS.orange}`,
  background: rgba(HUD_COLORS.stageGround, 0.78),
  boxShadow: `0 0 9px ${HUD_COLORS.orange}`,
  pointerEvents: 'none',
};

/**
 * The one screen-space tie between card and entity: a line to the card edge
 * and a dot on the entity side of it. Both are pure targets for the anchor's
 * frame writer, so the dialect only supplies their DOM identity.
 */
export function SceneInspectionConnector({
  handles,
  leaderAttributes,
  dotAttributes,
}: {
  handles: SceneInspectionHandles;
  leaderAttributes?: Record<string, string | boolean>;
  dotAttributes?: Record<string, string | boolean>;
}) {
  return (
    <>
      <span
        ref={(node) => {
          handles.leader = node;
          // A connector element the frame writer has never painted carries
          // none of the appearance the restyle gate assumes it kept, so the
          // next frame owes it both passes.
          handles.frameKey = '';
          handles.restyleKey = '';
        }}
        aria-hidden="true"
        {...leaderAttributes}
        style={inspectionLeaderStyle(handles.accent)}
      />
      <span
        ref={(node) => {
          handles.leaderDot = node;
          handles.frameKey = '';
          handles.restyleKey = '';
        }}
        aria-hidden="true"
        {...dotAttributes}
        style={INSPECTION_LEADER_DOT_STYLE}
      />
    </>
  );
}
