import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Cell } from '@cknerv/types';
import CellDetailPanel, {
  cellScanFactAccent,
  type CellInspectionFacet,
  type CellDetailPanelProps,
} from './hud/CellDetailPanel';
import { CELL_CARD_ACCENT, HUD_COLORS, HUD_FONTS, HUD_MOTION, rgba } from './hud/hudTheme';
import { useReducedMotion } from './hud/useReducedMotion';
import { formatOutpoint } from './hud/cellFormat';
import {
  clearCellPortraitCardOrigin,
  setCellPortraitCardOrigin,
  setCellPortraitExit,
} from './hud/cellPortraitInsetChannel';
import {
  CellChipAge,
  CellConstellationLeaders,
  CellNameChip,
  CellReticle,
} from './hud/CellConstellationMarks';
import {
  advanceConstellationFrame,
  createCellConstellationHandles,
  holdConstellationReveal,
  invalidateConstellationFrame,
  resetConstellationSeats,
  setConstellationVisible,
  suspendConstellationFrame,
  withdrawConstellationPicture,
  type CellConstellationHandles,
} from './hud/cellConstellationFrame';
import {
  createCellConstellationCameraMotion,
  settleCellConstellationCameraMotion,
  type CellConstellationCameraMotion,
} from './hud/cellConstellationCameraMotion';
import {
  CONSTELLATION_UNAVAILABLE_RESOLVE_PX,
  constellationChip,
  constellationPlacement,
  resetConstellationLock,
  type ConstellationPanel,
  type ConstellationSlot,
} from '../derives/cellConstellation.derive';
import {
  INSPECTION_LAYER_STYLE,
  useInspectionStage,
  useSceneInspectionDismiss,
  writeInspectionStage,
  type InspectionStage,
  type InspectionStageReading,
} from './sceneInspection';
import type { PhoneDock } from './hud/hudLayoutClass';
import {
  CONSTELLATION_MIN_WIDTH_PX,
} from './hud/cellConstellationFrame';
import {
  PHONE_CHIP_HEIGHT_PX,
  PHONE_SLIDE_ARRIVED_PX,
  PHONE_SPECIMEN_HEAD_PX,
  choosePhoneSeatBand,
  createStageSlide,
  phoneConstellationMeasures,
  phoneReadingPlateHeight,
  phoneSeatBands,
  phoneSeatOffset,
  type PhoneConstellationMeasures,
  type PhonePlate,
  type PhoneSeatBand,
  type StageSlide,
} from './hud/phoneConstellation';
import {
  dimHudPanelsUnder,
  hudOcclusionVersion,
  HUD_DIM_SAMPLE_MS,
  useHudOcclusionRects,
  type HudOcclusionRect,
} from './hudOcclusion';

/** The dialect's channel. Named for the seam App holds it by, and nothing out
 *  there needs to know that the one card behind it became four instruments. */
export type CellInspectionHandles = CellConstellationHandles & {
  /** Kept on App's reused channel so a Cell switch during damping does not
   * reset camera history and flash the new selection's leaders for one frame. */
  cameraMotion: CellConstellationCameraMotion;
  /** Where a phone's stage has to slide for this Cell's two instruments to
   *  stand around it (D-8, T12): written by the anchor every frame it projects
   *  the Cell, read by `CameraFraming`, which alone eases and applies it. */
  slide: StageSlide;
};

export { useSceneInspectionDismiss as useCellInspectionDismiss } from './sceneInspection';

/**
 * The Cell dialect's channel between its anchor and its instruments.
 *
 * There is no `defaultSize` any more and that is the point: a card had to be
 * placed by a guess until it was measured, because the guess and the truth were
 * one box. Each instrument here is placed only once its own content has been
 * measured, and a Cell that holds no bytes simply never registers a reader.
 */
export function createCellInspectionHandles(): CellInspectionHandles {
  return {
    ...createCellConstellationHandles(),
    cameraMotion: createCellConstellationCameraMotion(),
    slide: createStageSlide(),
  };
}

/** The braid and the reading plate on a phone, or null on every page that
 *  wears rails — from the ruler's box and the dock, never from the DOM the
 *  plates are about to be measured into. */
const NO_HUD_OBSTACLES: readonly HudOcclusionRect[] = [];

export function phoneMeasuresOf(
  reading: InspectionStageReading,
): PhoneConstellationMeasures | null {
  if (reading.layoutClass !== 'phone' || !reading.layer) return null;
  return phoneConstellationMeasures(reading.layer, reading.dock);
}

const sameMeasures = (
  a: PhoneConstellationMeasures | null,
  b: PhoneConstellationMeasures | null,
): boolean => a === b || (a !== null && b !== null
  && a.specimenWidth === b.specimenWidth && a.readingWidth === b.readingWidth
  && a.chipMaxWidth === b.chipMaxWidth);

/** What the seat bands were last built from, so a frame whose stage, plates
 *  and chip are unchanged builds nothing (the frame loop may not allocate). */
export interface PhoneSeatMemo {
  stageWidth: number; stageHeight: number; safeTop: number; edge: number;
  dock: PhoneDock | '';
  braidWidth: number; braidHeight: number;
  readingWidth: number; readingHeight: number;
  chipWidth: number; chipHeight: number;
  bands: PhoneSeatBand[];
  /**
   * Where this selection is in its one decision.
   *
   *  - `asking`: the plates are not measured yet, so nothing has been asked.
   *  - `standing`: the solver seats both instruments, at the heights they
   *    asked, where the Cell stands — nothing slides, and the Cell drifts with
   *    the colony as it does on a desktop.
   *  - `sliding`: it does not (no seat, or only a squeezed one), so the stage
   *    slides the Cell to the nearest seat and holds it there for the rest of
   *    the selection.
   *
   * The solver is the judge of which: this never decides a seat.
   */
  mode: 'asking' | 'standing' | 'sliding';
  /** The arrangement a sliding selection took, held while it is on offer. */
  arrangement: PhoneSeatBand['arrangement'] | null;
  /** Whether the slide was still on its way last frame: its arrival is when
   *  the walk is asked again, at the seat. */
  inFlight: boolean;
  /** The next arrival composes afresh: the selection has just begun to slide,
   *  and whatever the walk seated where the Cell was tapped (a squeezed
   *  plate) is not to be carried to the seat. */
  recompose: boolean;
}

export function createPhoneSeatMemo(): PhoneSeatMemo {
  return {
    stageWidth: -1, stageHeight: -1, safeTop: -1, edge: -1, dock: '',
    braidWidth: -1, braidHeight: -1, readingWidth: -1, readingHeight: -1,
    chipWidth: -1, chipHeight: -1, bands: [], mode: 'asking', arrangement: null,
    inFlight: false, recompose: false,
  };
}

/**
 * Would the solver seat every open plate, at the height it asked, with the
 * Cell at `(x, y)`? Asked of the solver itself — the walk's own question
 * (`constellationPlacement`: the same panels, chip claim, rails and stage the
 * frame writer hands it, geometry only) — once, when a selection is first
 * measured, and before the walk has painted anything a slide would then
 * move.
 */
function phoneSeatsHere(
  handles: CellInspectionHandles,
  stage: InspectionStage,
  obstacles: readonly HudOcclusionRect[],
  x: number,
  y: number,
  braid: PhonePlate | null,
  reading: PhonePlate | null,
): boolean {
  const panels: ConstellationPanel[] = [];
  if (reading) {
    const leader = handles.leaders.analysis;
    panels.push({ slot: 'analysis', ...reading, labelWidth: leader.labelWidth, labelHeight: leader.labelHeight });
  }
  if (braid) {
    const leader = handles.leaders.specimen;
    panels.push({ slot: 'specimen', ...braid, labelWidth: leader.labelWidth, labelHeight: leader.labelHeight });
  }
  const chip = constellationChip({
    anchorX: x, anchorY: y, stageWidth: stage.width, stageHeight: stage.height, edge: stage.edge,
    chipWidth: handles.chipWidth, chipHeight: handles.chipHeight,
  }, []);
  const placements = constellationPlacement({
    anchorX: x, anchorY: y, stageWidth: stage.width, stageHeight: stage.height,
    panels, obstacles, safeTop: stage.safeTop, edge: stage.edge,
    reserved: [{ left: chip.left, top: chip.top, right: chip.right, bottom: chip.bottom }],
  });
  return placements.length === panels.length && placements.every((plate) => !plate.capped);
}

/**
 * A phone's half of one frame (the plan's T12): the reading plate's height,
 * and — when the solver has no full-height seat for both instruments where the
 * Cell stands — the seat the Cell needs and the slide that carries it there.
 * A Cell that already seats where it was tapped is not moved at all (O-15: the
 * least slide that seats both, and none is least).
 *
 * Returns true while a slide is still on its way, which the frame treats as
 * the camera moving: the walk is not asked anything until the Cell stands
 * where its answer can be yes. On the frame the slide arrives the walk is
 * asked afresh — a stage that had no room is otherwise not asked again until
 * the Cell has travelled 24 px (`CONSTELLATION_UNAVAILABLE_RESOLVE_PX`), and
 * a Cell the slide has just put down never does.
 *
 * Nothing here seats a plate. The heights and widths it settles are the ones
 * the walk is then handed, and `hardValid` stays the only judge of what stands.
 */
export function seatPhoneConstellation(
  handles: CellInspectionHandles,
  stage: InspectionStage,
  dock: PhoneDock,
  anchorX: number,
  anchorY: number,
  camera: THREE.Camera,
  memo: PhoneSeatMemo,
  obstacles: readonly HudOcclusionRect[] = NO_HUD_OBSTACLES,
): boolean {
  const slide = handles.slide;
  const braid = handles.panels.specimen;
  const reading = handles.panels.analysis;
  const braidOn = braid.present && braid.height > 0;
  const chipHeight = handles.chipHeight > 0 ? handles.chipHeight : PHONE_CHIP_HEIGHT_PX;
  if (reading.present) {
    const height = phoneReadingPlateHeight(
      stage,
      dock,
      braidOn ? braid.height : braid.width + PHONE_SPECIMEN_HEAD_PX,
      chipHeight,
    );
    if (Math.abs(reading.height - height) >= 0.5) {
      reading.height = height;
      invalidateConstellationFrame(handles);
    }
  }
  const readingOn = reading.present && reading.height > 0;
  if (!(handles.chipWidth > 0 && handles.chipHeight > 0) || (!braidOn && !readingOn)) {
    slide.active = false;
    return false;
  }
  // The widths the walk will take them at (`collectPanels`).
  const room = Math.max(CONSTELLATION_MIN_WIDTH_PX, stage.width - stage.edge * 2);
  const braidWidth = braidOn ? Math.min(braid.width, room) : 0;
  const braidHeight = braidOn ? braid.height : 0;
  const readingWidth = readingOn ? Math.min(reading.width, room) : 0;
  const readingHeight = readingOn ? reading.height : 0;
  if (memo.stageWidth !== stage.width || memo.stageHeight !== stage.height
    || memo.safeTop !== stage.safeTop || memo.edge !== stage.edge || memo.dock !== dock
    || memo.braidWidth !== braidWidth || memo.braidHeight !== braidHeight
    || memo.readingWidth !== readingWidth || memo.readingHeight !== readingHeight
    || memo.chipWidth !== handles.chipWidth || memo.chipHeight !== handles.chipHeight) {
    memo.stageWidth = stage.width; memo.stageHeight = stage.height;
    memo.safeTop = stage.safeTop; memo.edge = stage.edge; memo.dock = dock;
    memo.braidWidth = braidWidth; memo.braidHeight = braidHeight;
    memo.readingWidth = readingWidth; memo.readingHeight = readingHeight;
    memo.chipWidth = handles.chipWidth; memo.chipHeight = handles.chipHeight;
    memo.bands = phoneSeatBands(
      stage,
      dock,
      braidOn ? { width: braidWidth, height: braidHeight } : null,
      readingOn ? { width: readingWidth, height: readingHeight } : null,
      { width: handles.chipWidth, height: handles.chipHeight },
    );
  }
  // Where the Cell would stand with no slide: the projection carries the
  // offset now on the camera, so the projected point plus that offset.
  const view = (camera as THREE.PerspectiveCamera).view;
  const offsetX = view?.enabled ? view.offsetX : 0;
  const offsetY = view?.enabled ? view.offsetY : 0;
  const unslidX = anchorX + offsetX;
  const unslidY = anchorY + offsetY;
  const wasSliding = memo.mode === 'sliding';
  if (memo.mode === 'asking') {
    // The one question, asked before the walk paints anything: does the Cell
    // already have both instruments' seats, at full height, where it stands?
    memo.mode = phoneSeatsHere(
      handles, stage, obstacles, unslidX, unslidY,
      braidOn ? { width: braidWidth, height: braidHeight } : null,
      readingOn ? { width: readingWidth, height: readingHeight } : null,
    ) ? 'standing' : 'sliding';
  } else if (memo.mode === 'standing' && handles.layoutKey !== '' && handles.lastLayout
    && handles.lastLayout.status !== 'normal'
    && Math.hypot(handles.appliedAnchorX - anchorX, handles.appliedAnchorY - anchorY)
      < CONSTELLATION_UNAVAILABLE_RESOLVE_PX) {
    // A standing Cell the colony (or the reader) has since carried out of its
    // seats: the walk now finds no full-height room for it here.
    memo.mode = 'sliding';
  }
  if (memo.mode === 'standing') {
    slide.active = false;
    return false;
  }
  if (!wasSliding) {
    // Just began to slide: whatever stands where the Cell was is not carried
    // to the seat, and the arrival asks afresh even for a slide too short to
    // be in flight at all.
    memo.recompose = true;
    memo.inFlight = true;
  }
  const band = choosePhoneSeatBand(unslidX, unslidY, memo.bands, memo.arrangement);
  if (!band) {
    slide.active = false;
    return false;
  }
  memo.arrangement = band.arrangement;
  phoneSeatOffset(unslidX, unslidY, band, slide);
  slide.active = true;
  const inFlight = Math.abs(slide.x - offsetX) > PHONE_SLIDE_ARRIVED_PX
    || Math.abs(slide.y - offsetY) > PHONE_SLIDE_ARRIVED_PX;
  // Arrived: ask the walk again, here — whatever it last said about the
  // place the Cell was tapped is not an answer about the seat — and, the
  // first time, compose afresh rather than carry a squeezed seat over.
  if (memo.inFlight && !inFlight) {
    if (memo.recompose) resetConstellationLock(handles.lock);
    memo.recompose = false;
    invalidateConstellationFrame(handles);
  }
  memo.inFlight = inFlight;
  return inFlight;
}

/** The stage is black and the tether is two pixels of line drawn on it, which
 *  is a floor the register's text does not have: an unplaced script's band is
 *  a near-black swatch — readable as a filled chip on a plate, invisible as a
 *  hairline over the galaxy. 3:1 against the stage is the line; every colour a
 *  facet can answer with clears 4.4:1 except that one, which sits at 2.0. */
const TETHER_STAGE_CONTRAST_FLOOR = 3;

/** WCAG relative luminance, which is the only reading that says whether a thin
 *  line survives on black — `CONTENT_BANDS.unlisted` is a fifth of the way up
 *  in raw channel values and a twentieth of the way up in light. */
function stageContrast(hex: string): number {
  const h = hex.replace('#', '');
  const channel = (offset: number): number => {
    const value = parseInt(h.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return (luminance + 0.05) / 0.05;
}

/**
 * The colour the identity chain takes while one fact is open — the reticle on
 * the cell, the leaders running from it, and the register's own frame.
 *
 * The rule is the one `CELL_CARD_ACCENT` is documented with. Nothing selected →
 * the mark says what the thing IS, in the organism's own rose. A fact IS
 * selected → that fact's colour wins, and it is the SAME colour the fact's own
 * button wears, because this asks `cellScanFactAccent` rather than keeping a
 * second copy of that table.
 *
 * `born → orange` is the declared exception and it stays: an anchor is a house
 * fact, and chrome on chrome is the instrument's own colour rather than a
 * borrow from anywhere.
 */
export function selectedCellScanAccent(
  props: Pick<CellDetailPanelProps, 'cell' | 'semanticRecord'>,
  field: CellInspectionFacet | null,
): string {
  if (field === null) return CELL_CARD_ACCENT;
  const accent = cellScanFactAccent(props.cell, field, props.semanticRecord);
  return stageContrast(accent) >= TETHER_STAGE_CONTRAST_FLOOR
    ? accent
    : CELL_CARD_ACCENT;
}

/**
 * Scene half of the inspector: one anchor at the Cell's seed position, inside
 * the Galaxy overlay so it inherits the Galaxy's transform.
 *
 * One projection drives four boxes. The alternative — an anchor per instrument
 * — would project the same point four times a frame and could disagree with
 * itself about where the cell is; and the placement is a WALK, in which each
 * instrument is seated against the ones already standing, so it cannot be split
 * across four independent solvers anyway.
 */
export function CellInspectionAnchor({
  cell,
  handles,
}: {
  cell: Cell;
  handles: CellInspectionHandles;
}) {
  const anchorRef = useRef<THREE.Group>(null);
  const anchorWorld = useRef(new THREE.Vector3());
  const projected = useRef(new THREE.Vector3());
  const stageReading = useInspectionStage();
  const stageScratch = useRef<InspectionStage>({ width: 0, height: 0, safeTop: 0, edge: 0 });
  // One per selection: the anchor is keyed by the Cell, so a new Cell starts
  // with no arrangement held.
  const phoneSeat = useRef<PhoneSeatMemo | null>(null);
  if (phoneSeat.current === null) phoneSeat.current = createPhoneSeatMemo();
  const obstacles = useHudOcclusionRects();

  // The braid inset must not draw into a hidden or unmounted panel.
  useEffect(() => () => clearCellPortraitCardOrigin(), []);
  // …and a stage slid for this Cell goes home when the Cell is let go.
  useEffect(() => () => { handles.slide.active = false; }, [handles]);
  useEffect(() => {
    resetConstellationLock(handles.lock);
    resetConstellationSeats(handles);
    invalidateConstellationFrame(handles);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') invalidateConstellationFrame(handles);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      invalidateConstellationFrame(handles);
    };
  }, [cell.id, handles]);

  useFrame(({ camera, size, clock }) => {
    const anchor = anchorRef.current;
    if (!anchor || !handles.root) return;
    anchor.updateWorldMatrix(true, false);
    anchorWorld.current.setFromMatrixPosition(anchor.matrixWorld);
    projected.current.copy(anchorWorld.current).project(camera);
    // A constellation on its way out is not repositioned and not re-shown: its
    // opacity belongs to the exit for as long as the exit lasts — and the
    // stage it slid goes home while it fades (D-8).
    if (handles.leaving) {
      handles.slide.active = false;
      return;
    }
    const visible = projected.current.z >= -1
      && projected.current.z <= 1
      && Math.abs(projected.current.x) <= 1.08
      && Math.abs(projected.current.y) <= 1.08;
    setConstellationVisible(handles, visible);
    if (!visible) {
      handles.slide.active = false;
      invalidateConstellationFrame(handles);
      clearCellPortraitCardOrigin();
      return;
    }
    // The anchor is projected in the Canvas's box, which is where the
    // projection happens and where the two boxes share an origin. The STAGE the
    // walk reasons about is the layer's, which is not always the same box — see
    // `inspectionStageViewport` — and on a phone it is the band between the
    // bar and the tabs: the same answer the entity cards are given
    // (`writeInspectionStage`).
    const anchorX = (projected.current.x * 0.5 + 0.5) * size.width;
    const anchorY = (-projected.current.y * 0.5 + 0.5) * size.height;
    const stage = writeInspectionStage(
      stageScratch.current, size.width, size.height, stageReading.current,
    );
    // A phone seats two instruments, and slides the stage until the Cell
    // stands where both can (T12). Until the slide arrives the walk is held
    // exactly as it is for a moving camera.
    let sliding = false;
    if (stageReading.current.layoutClass === 'phone') {
      sliding = seatPhoneConstellation(
        handles, stage, stageReading.current.dock, anchorX, anchorY, camera,
        phoneSeat.current as PhoneSeatMemo, obstacles,
      );
    } else handles.slide.active = false;
    const cameraMoving = settleCellConstellationCameraMotion(
      handles.cameraMotion,
      camera,
      anchorWorld.current,
      size.height,
      clock.elapsedTime * 1_000,
    );
    if (cameraMoving || sliding) {
      const specimen = suspendConstellationFrame(
        handles,
        anchorX,
        anchorY,
        stage.width,
        stage.height,
        stage.edge,
      );
      if (specimen) setCellPortraitCardOrigin(specimen.x, specimen.y);
      else clearCellPortraitCardOrigin();
      return;
    }
    const specimen = advanceConstellationFrame(
      handles,
      anchorX,
      anchorY,
      stage.width,
      stage.height,
      stage.safeTop,
      stage.edge,
      obstacles,
      hudOcclusionVersion(),
      clock.elapsedTime,
    );
    // The braid is scissored into the specimen's window, and the window's own
    // offset is measured inside that panel — so the origin the scene needs is
    // the panel's, every frame it moves.
    if (specimen) setCellPortraitCardOrigin(specimen.x, specimen.y);
    else clearCellPortraitCardOrigin();
  });

  return <group ref={anchorRef} position={cell.pos_seed} />;
}

/** The chassis's one entrance on the constellation's root: it appears in place,
 *  over `reveal`, on `enterEase` — the same two rungs the network cards wear. */
export const CELL_INSPECTION_ENTRANCE = `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`;

/**
 * ⟨C-1, D-8⟩ A SWITCH PLAYS THE ONE ENTRANCE.
 *
 * A cell → cell switch re-dresses this overlay in place, and the root it
 * re-dresses is already written `opacity: 1` — the frame writer only writes
 * an answer that CHANGED, so the new Cell's constellation used to stand up at
 * full opacity on the switch's first frame, its plates on the last Cell's
 * seats, with no entrance at all. The root is put back where a mount puts it:
 * dark, with the entrance's transition, so the writer's next `1` fades it in.
 *
 * ⚠️ THE STYLE READ IS THE MECHANISM. Written in one go, `none` → `0` →
 * entrance would reach the browser as "opacity 0, with a transition", and the
 * last Cell's card would FADE OUT over a reveal under the new Cell's content.
 * Resolving the style at `none` makes the drop to 0 a step, and only the rise
 * that follows travels. The transition restored is the entrance's, whatever
 * the exit may have left on this element.
 */
export function rearmCellInspectionEntrance(root: HTMLElement): void {
  root.style.transition = 'none';
  root.style.opacity = '0';
  void getComputedStyle(root).opacity;
  root.style.transition = CELL_INSPECTION_ENTRANCE;
}

export type CellInspectionOverlayProps = CellDetailPanelProps & {
  handles: CellInspectionHandles;
  /** The selection has been cleared and the chassis owes the instruments their
   *  exit; the dialect holds the subject for `HUD_MOTION.flip` so there is
   *  something to fade. */
  leaving?: boolean;
};

/**
 * Cell-centred detail constellation — the DOM half.
 *
 * CELL SCAN, SCAN·01 and SCAN·02 stand APART, at three corners around the
 * selected Cell (the user's direction of 2026-09-10). The Cell wears a reticle
 * and its own name, and a labelled leader runs from it to each instrument, so
 * what used to be implied by adjacency inside one grid is now drawn.
 *
 * The layout consequences are the whole reason for it. Nothing shares a height
 * with anything, so the remainders that made every void measured on the welded
 * card — 21 % of the bare card's box as enclosed galaxy, 58 % of the reader
 * plate as bordered emptiness, a 35.5 px collision between the specimen square
 * and the reader on an 11" iPad — have no mechanism left. And the cell is never
 * covered by the instruments describing it, which is a promise a card placed
 * beside a cell it is wider than could not make.
 *
 * Rendered as a sibling of the Canvas: pointer events inside an instrument can
 * never reach the R3F root, so no stopPropagation shims are needed and
 * onPointerMissed only ever sees genuine scene clicks.
 */
function CellInspectionOverlay(props: CellInspectionOverlayProps) {
  const { handles, leaving = false, ...panelProps } = props;
  const {
    cell,
    onClose,
    onInspectionFieldChange,
    onScanInteractionChange,
  } = panelProps;
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  // A phone's two plates, measured for the stage they will stand on (T12):
  // React state, because the plates render at these measures, but it changes
  // only when the measures do — a resize that leaves them equal renders nothing.
  const takePhoneMeasures = useRef<(reading: InspectionStageReading) => void>(() => {});
  const stageReading = useInspectionStage(
    useCallback((reading: InspectionStageReading) => takePhoneMeasures.current(reading), []),
  );
  const [phone, setPhone] = useState<PhoneConstellationMeasures | null>(
    () => phoneMeasuresOf(stageReading.current),
  );
  takePhoneMeasures.current = (reading) => {
    const next = phoneMeasuresOf(reading);
    setPhone((previous) => (sameMeasures(previous, next) ? previous : next));
  };
  const [focusField, setFocusField] = useState<CellInspectionFacet | null>(null);
  const [openSlots, setOpenSlots] = useState<readonly ConstellationSlot[]>([]);
  const accent = selectedCellScanAccent(panelProps, focusField);

  const handleInspectionFieldChange = useCallback((field: CellInspectionFacet | null) => {
    setFocusField(field);
    onInspectionFieldChange?.(field);
  }, [onInspectionFieldChange]);
  useSceneInspectionDismiss(rootRef, onClose);

  // A seat change is a motion a visitor can ask not to see. The frame writer
  // runs inside `useFrame`, which is not a component and cannot hold a hook, so
  // the answer is carried on the channel and kept current here.
  useEffect(() => {
    handles.reducedMotion = reduced;
  }, [handles, reduced]);

  // The exit. Written imperatively for the reason the dim is: the frame writer
  // owns `opacity` on this element, so React's idea of the style is already
  // stale and re-rendering it would not move anything.
  //
  // …and an exit that is CALLED OFF takes back what it wrote (the trap T20
  // closed for the network cards): the root gets the entrance's transition
  // again, and the writer is told the root is dark, so its next frame brings
  // the constellation back through `reveal` instead of leaving it where the
  // fade stopped. A switch mid-exit re-arms the root in the layout effect
  // below as well; this is the same statement for an exit with no switch.
  const exitWroteRef = useRef(false);
  useEffect(() => {
    handles.leaving = leaving;
    const root = rootRef.current;
    if (!root) return;
    if (!leaving) {
      if (!exitWroteRef.current) return;
      exitWroteRef.current = false;
      root.style.transition = CELL_INSPECTION_ENTRANCE;
      handles.visible = false;
      setCellPortraitExit(null);
      return;
    }
    exitWroteRef.current = true;
    root.style.transition = reduced
      ? 'none'
      : `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
    root.style.opacity = '0';
    // The braid is canvas and cannot take this fade: it is told when the exit
    // began, and leaves at its middle (`cellPortraitBraidStands`, C-10).
    setCellPortraitExit(performance.now(), reduced ? 0 : HUD_MOTION.flip / 2);
  }, [handles, leaving, reduced]);

  // A LAYOUT effect: the new subject's content is in the DOM from this commit,
  // and the frame it is first painted on must already be the dark one.
  useLayoutEffect(() => {
    const root = rootRef.current;
    handles.root = root;
    // ⟨C-1⟩ A new subject arrives through the one entrance: its root dark
    // (`rearmCellInspectionEntrance`), and nothing of the last Cell's picture
    // left standing for it to be drawn on (`withdrawConstellationPicture`).
    if (root) rearmCellInspectionEntrance(root);
    withdrawConstellationPicture(handles);
    // ⚠️ AND THE VISIBILITY IS FORGOTTEN WITH IT.
    //
    // App creates the channel ONCE and re-uses it for every Cell, so
    // `handles.visible` outlives the element it was true of. React mounts each
    // selection's root at `opacity: 0` — the chassis's one entrance — and the
    // frame writer only writes opacity when the answer CHANGES, so the second
    // Cell a reader opens got a constellation that was placed correctly, sized
    // correctly, tracking its cell correctly, and completely invisible. Caught
    // live on the seventh selection, with the braid still drawing into a
    // scissored box the DOM around it never showed.
    handles.visible = false;
    // …and the new subject's root waits for its picture (C-2): it is held
    // dark until every plate it seats is standing, or a flip has passed.
    holdConstellationReveal(handles);
    invalidateConstellationFrame(handles);
    return () => { handles.root = null; };
  }, [handles, cell.id]);

  // A different Cell opens somewhere else on screen and owes nobody the rooms
  // the last one chose — nor the places the last one's plates stood. Without
  // the second line the new dossier would travel across the stage from the old
  // Cell's seats, over `HUD_MOTION.seat`, instead of arriving with the
  // chassis's one entrance. Nothing travels between two Cells.
  useEffect(() => {
    resetConstellationLock(handles.lock);
    resetConstellationSeats(handles);
    invalidateConstellationFrame(handles);
    setFocusField(null);
  }, [cell.id, handles]);

  // LAW 1's fallback, and only a fallback. The walk keeps every instrument off
  // the HUD's rails wherever the stage has the room, and scores a rail it must
  // stand on. Where it does stand on one, the rail gives way rather than being
  // read through: the specimen's window is a hole in its panel — the braid is
  // painted in the SCENE, beneath the whole DOM HUD — so any panel between the
  // canvas and it prints across the specimen.
  //
  // Each instrument claims its own box. A union rectangle would dim rails that
  // nothing covers, which is a panel standing aside for no one.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const claims: HudOcclusionRect[] = [];
    const sample = () => {
      claims.length = 0;
      const panels = root.querySelectorAll<HTMLElement>('[data-cell-constellation-panel]');
      for (let index = 0; index < panels.length; index += 1) {
        const box = panels[index].getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) continue;
        claims.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
      }
      dimHudPanelsUnder(claims.length > 0 ? claims : null);
    };
    sample();
    const id = setInterval(sample, HUD_DIM_SAMPLE_MS);
    return () => {
      clearInterval(id);
      dimHudPanelsUnder(null);
    };
  }, [cell.id]);

  // The portrait owns a second pointer boundary. Reset the parent interaction
  // lock at the overlay boundary as well as inside the portrait, so a close
  // during pointer capture cannot leave Galaxy controls disabled.
  useEffect(() => () => {
    onInspectionFieldChange?.(null);
    onScanInteractionChange?.(false);
  }, [onInspectionFieldChange, onScanInteractionChange]);

  // How long it has stood, which nothing in the register says — the reading the
  // register's masthead used to carry, on the chip that carries the identity
  // now. It ticks, in a leaf on the HUD clock (`CellChipAge`), so the second
  // turning renders that span and nothing else of the card. Composition
  // backfill emits `born_at_ms` 0 for Cells born before the retained window;
  // an epoch-relative age would read as decades, so those carry the lamp alone.
  // A spent Cell's age is the span it stood, and stops at its death (U-19).
  const lifetime = useMemo(
    () => (cell.born_at_ms > 0
      ? <CellChipAge bornAtMs={cell.born_at_ms} deathAtMs={cell.death_at_ms} />
      : null),
    [cell.born_at_ms, cell.death_at_ms],
  );
  const live = !(cell.death_at_ms && cell.death_at_ms > 0);

  return (
    <div
      data-cell-inspection-layer
      data-scene-inspection-layer="true"
      style={INSPECTION_LAYER_STYLE}
    >
      <div
        ref={rootRef}
        data-cell-inspection-overlay
        data-cell-inspection-dismiss-boundary="true"
        data-cell-id={cell.id}
        data-cell-inspection-accent={accent}
        role="region"
        aria-label={`Cell ${cell.id} details`}
        style={{
          position: 'absolute',
          inset: 0,
          // The instruments arrive once, together, where the walk put them —
          // the chassis's one entrance, kept, on an open and on a switch.
          // Nothing travels.
          opacity: 0,
          transition: CELL_INSPECTION_ENTRANCE,
          pointerEvents: 'none',
          color: HUD_COLORS.ink,
          fontFamily: HUD_FONTS.mono,
          // The identity chain's colour, in one place: the reticle, the
          // analysis leader with its dot and tag, and the register's frame read
          // it (D-7, M-5), so a focused fact re-tints all of them from a single
          // write, crossing on `flip`. The other leaders stay rose: they tie
          // other instruments to the Cell, not the selected fact.
          ['--cell-accent' as string]: accent,
          ['--cell-accent-line' as string]: rgba(accent, 0.72),
          ['--cell-accent-chip' as string]: rgba(accent, 0.4),
          ['--cell-accent-glow' as string]: rgba(accent, 0.35),
        }}
      >
        <CellConstellationLeaders handles={handles} slots={openSlots} phone={phone !== null} />
        <CellDetailPanel
          {...panelProps}
          handles={handles}
          accent={accent}
          phone={phone}
          onSlotsChange={setOpenSlots}
          onInspectionFieldChange={handleInspectionFieldChange}
        />
        <CellReticle handles={handles} />
        <CellNameChip
          handles={handles}
          id={cell.id}
          outpoint={formatOutpoint(cell.out_point.tx_hash, cell.out_point.index)}
          outpointWhole={`${cell.out_point.tx_hash}#${cell.out_point.index}`}
          live={live}
          lifetime={lifetime}
          onClose={onClose}
          maxWidth={phone?.chipMaxWidth}
        />
      </div>
    </div>
  );
}

// Memoized: App renders several times a second for things no instrument reads —
// a mempool tick, a peer poll, a hover the scene answered — and this is the
// dossier on the far side of every one of them.
export default memo(CellInspectionOverlay);
