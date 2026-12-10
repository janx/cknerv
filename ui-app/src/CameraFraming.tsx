import { useLayoutEffect, useRef } from 'react';
import type { ElementRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls } from '@react-three/drei';
import { PerspectiveCamera } from 'three';
import { CELLS_Y, type HudCameraFrame, type StageSlide } from '@cknerv/ui';
import { fitCameraToHole } from './camera-hole-fit';
import { stepCameraFlight, type CameraPose } from './camera-physics';
import type { OrbitGestureState } from './orbit-gesture-state';
import {
  applyStageViewOffset,
  easeStageViewOffset,
  NO_STAGE_VIEW_OFFSET,
  type AppliedStageViewOffset,
  type StageViewOffset,
  type ViewOffsetCamera,
} from './stage-view-offset';

const CAMERA_FOV = 50;

/** The fitted pose for a frame (`fitCameraToHole`): where the stage's camera
 *  stands before any hand has taken it, and where HOME flies it back to. */
export function cameraPose(frame: HudCameraFrame): CameraPose {
  const fit = fitCameraToHole({
    hole: frame.hole,
    viewportWidth: frame.width,
    viewportHeight: frame.height,
    fov: CAMERA_FOV,
  });
  return {
    position: [fit.position[0], fit.position[1] + CELLS_Y, fit.position[2]] as const,
    target: [fit.targetX, CELLS_Y, 0] as const,
  };
}

/** Canvas and controls start from one fitted pose. Keep both identities for
 * the lifetime of the Canvas: new layout props must never overwrite a camera
 * the reader has taken over. CameraFraming owns subsequent permitted fits. */
export function useInitialStageCamera(frame: HudCameraFrame | null) {
  const initial = useRef<{
    camera: PerspectiveCamera;
    target: [number, number, number];
  } | null>(null);
  if (initial.current === null && frame !== null) {
    const pose = cameraPose(frame);
    const camera = new PerspectiveCamera(CAMERA_FOV, frame.width / frame.height, 1, 3000);
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
    camera.updateMatrixWorld();
    initial.current = { camera, target: [...pose.target] };
  }
  return initial.current;
}

export default function CameraFraming({
  frame, controlsRef, gestureRef, automationActiveRef, manualRevision,
  homeRevision = 0, flightActiveRef,
  viewOffset = NO_STAGE_VIEW_OFFSET, follow = null, reducedMotion = false,
}: {
  frame: HudCameraFrame;
  controlsRef: { readonly current: ElementRef<typeof OrbitControls> | null };
  gestureRef: { readonly current: OrbitGestureState };
  automationActiveRef: { readonly current: boolean };
  manualRevision: number;
  /** One more for each HOME the reader asks for (T42): the camera flies to
   *  the fitted pose and is the frame's again. */
  homeRevision?: number;
  /** Written once a frame: true while a fit or HOME flight moves the camera.
   *  The motion sentinel reads it beside the route camera's flag, so a flight
   *  suspends picking and the sampler as one does — but it is never an
   *  OWNERSHIP signal, which the route camera's flag also is here. */
  flightActiveRef?: { current: boolean };
  /** Where the stage's picture should stand (`stage-view-offset.ts`): the
   *  target the projection's view offset is eased toward. The app decides it;
   *  this owns the eased value and the camera it is written to. */
  viewOffset?: StageViewOffset;
  /** A target that moves every frame — a phone's selection, whose Cell the
   *  colony keeps turning (D-8, T12) — read here once a frame, and taken over
   *  `viewOffset` while it is `active`. The app hands it only while no sheet
   *  is open (the sheet's branch is first). */
  follow?: StageSlide | null;
  reducedMotion?: boolean;
}) {
  const camera = useThree((state) => state.camera);
  const owned = useRef(false);
  // The manual revisions a HOME has answered (T42): the reader's gestures up
  // to that one no longer own the camera. 0 until the first HOME, which is
  // the old rule — any gesture, ever, owns it.
  const releasedRevision = useRef(0);
  // HOME WINS OVER THE ROUTE FLIGHT IT ENDS (I-a2). HOME ends the route
  // camera's session too (its manual revision), but that camera hears it in a
  // passive effect and lowers its flag only in its next frame — and `H` is a
  // keydown, rendered at default priority, so a frame can fall between the
  // commit and that effect and still read the flag up. A route flight already
  // in the air when HOME was asked is no claim on the camera HOME just gave
  // back, whatever the order its effects run in: its flag becomes a claim
  // again only once it has been seen down. A route flight that starts after
  // HOME raises it from down, and takes the camera as any route flight does.
  const routeFlightAnswered = useRef(false);
  const takeOwnership = () => {
    const routeFlying = automationActiveRef.current;
    if (!routeFlying) routeFlightAnswered.current = false;
    if (
      gestureRef.current.active
      || (routeFlying && !routeFlightAnswered.current)
      || manualRevision > releasedRevision.current
    ) {
      owned.current = true;
    }
    return owned.current;
  };
  // ——— A fit that flies, and a way home (T42) ———————————————————————————
  //
  // The un-owned camera used to be SET to a new frame's fit in the layout
  // effect below — a cut, the one left on the stage when a rail changes
  // (C-5). It now flies there, on the wheel's law (`stepCameraFlight`),
  // stepped once a frame in the loop below; HOME flies to the same fitted
  // pose and hands the camera back to the frame. A flight is the frame's,
  // never the reader's: anything that takes ownership — a hand, a route
  // flight that starts after it (not one HOME ended, above) — ends it where
  // it stands. Under reduced motion it lands at once.
  const flight = useRef<CameraPose | null>(null);
  const placeAt = (pose: CameraPose) => {
    camera.position.set(...pose.position);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.set(...pose.target);
      controls.update();
    } else {
      camera.lookAt(...pose.target);
    }
    camera.updateMatrixWorld();
  };
  const flyTo = (pose: CameraPose) => {
    if (reducedMotion) {
      flight.current = null;
      placeAt(pose);
      return;
    }
    flight.current = pose;
  };
  // ——— The stage follows a phone's sheet (T9): a view offset, not a pose ———
  //
  // Eased here, once a frame, toward whatever the app asks for, and written to
  // the projection as a pure shift (O-11). The pose, the orbit target and the
  // ownership latch above are not touched by it, and nothing below reads it:
  // a fit, a refit for a turned frame and a reader's own orbit all go on in
  // the picture's coordinates exactly as before, and the picture is then slid.
  const offsetTarget = useRef(viewOffset);
  offsetTarget.current = viewOffset;
  const offsetReduced = useRef(reducedMotion);
  offsetReduced.current = reducedMotion;
  const offsetNow = useRef<StageViewOffset>(NO_STAGE_VIEW_OFFSET);
  const offsetApplied = useRef<AppliedStageViewOffset | null>(null);
  const followRef = useRef(follow);
  followRef.current = follow;
  // The follow channel is written in place by its anchor; the ease may keep
  // the target it is handed as the picture's own position (it returns it on
  // arrival), so it is handed a copy that is replaced, never mutated.
  const followTarget = useRef<StageViewOffset | null>(null);
  // Route flights live in the frame loop. Latch their ownership even if a
  // whole flight finishes before the next window or panel-layout change.
  useFrame((state, delta) => {
    // …and a fit or HOME flight is spent here, one frame of it, unless
    // something has just taken the camera — then it ends where it stands.
    if (takeOwnership()) flight.current = null;
    const goal = flight.current;
    const controls = controlsRef.current;
    if (goal !== null && controls) {
      const step = stepCameraFlight(
        {
          position: [camera.position.x, camera.position.y, camera.position.z],
          target: [controls.target.x, controls.target.y, controls.target.z],
        },
        goal,
        delta ?? 0,
        offsetReduced.current,
      );
      placeAt(step.pose);
      if (step.arrived) flight.current = null;
    }
    // Published after the step, as the route camera publishes its own, so the
    // frame a flight lands on is the first one read at rest.
    if (flightActiveRef) flightActiveRef.current = flight.current !== null;
    const size = state?.size;
    if (!size) return;
    const following = followRef.current;
    let target = offsetTarget.current;
    if (following?.active) {
      const held = followTarget.current;
      if (!held || held.x !== following.x || held.y !== following.y) {
        followTarget.current = { x: following.x, y: following.y };
      }
      target = followTarget.current as StageViewOffset;
    }
    offsetNow.current = easeStageViewOffset(
      offsetNow.current,
      target,
      (delta ?? 0) * 1000,
      offsetReduced.current,
    );
    offsetApplied.current = applyStageViewOffset(
      state.camera as unknown as ViewOffsetCamera,
      offsetNow.current,
      size.width,
      size.height,
      offsetApplied.current,
    );
  });
  const framedAspect = useRef<number | null>(null);
  // The first fit is the mount's: the camera already stands there
  // (`useInitialStageCamera`) and the first painted frame has its final pose.
  // Every later fit of an un-owned camera is a change of frame, and flies.
  const fitted = useRef(false);
  useLayoutEffect(() => {
    const aspect = frame.height > 0 ? frame.width / frame.height : Number.NaN;
    const previousAspect = framedAspect.current;
    framedAspect.current = Number.isFinite(aspect) ? aspect : previousAspect;

    if (!takeOwnership()) {
      const pose = cameraPose(frame);
      if (fitted.current) {
        flyTo(pose);
      } else {
        fitted.current = true;
        placeAt(pose);
      }
      return;
    }
    fitted.current = true;
    reframeOwnedCameraForAspect(
      camera,
      controlsRef.current,
      frame,
      previousAspect,
      aspect,
    );
    // `flyTo` and `placeAt` read only refs and this render's props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, camera, controlsRef, gestureRef, automationActiveRef, manualRevision]);
  // HOME (T42, D-3): the reader asks for the fitted view back. The camera flies
  // to `cameraPose(frame)` and is the frame's again — every gesture up to now
  // is answered, so the next panel or window change re-fits it — until a hand
  // or a route flight takes it once more. The app ends the route camera's
  // session with the same request (its manual revision), and catches the
  // glides before asking; a route flight still flagged as HOME arrives is the
  // one HOME ends, and is no claim (`routeFlightAnswered`).
  const homeSeen = useRef(homeRevision);
  useLayoutEffect(() => {
    if (homeRevision === homeSeen.current) return;
    homeSeen.current = homeRevision;
    owned.current = false;
    releasedRevision.current = manualRevision;
    routeFlightAnswered.current = automationActiveRef.current;
    fitted.current = true;
    flyTo(cameraPose(frame));
    // HOME is the event; the frame and revision are read as they stand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeRevision]);
  return null;
}

/**
 * Has the frame TURNED — gone from wider-than-tall to taller-than-wide, or
 * back.
 *
 * This is the whole test, and a magnitude would have been the wrong one. A
 * rail collapsing, a banner arriving, a window dragged from 16:9 to 16:10:
 * all of those publish a new frame and some of them move the aspect by more
 * than a tenth, and not one of them is an event that entitles this module to
 * touch a camera the reader has taken. Crossing 1 is different in kind, not
 * in degree — a composition solved against the hole's WIDTH cannot survive
 * the width becoming the short side — and on a tablet it is exactly what
 * turning the device does, every time, and the only thing that does it.
 *
 * A desktop reader who drags a window from landscape to portrait crosses it
 * too, and gets the same re-frame. That is the right answer for the same
 * reason: their frame turned.
 */
export function frameShapeTurned(
  previousAspect: number | null,
  aspect: number,
): boolean {
  if (previousAspect === null) return false;
  if (!Number.isFinite(aspect) || !Number.isFinite(previousAspect)) return false;
  return (previousAspect >= 1) !== (aspect >= 1);
}

/** How far the fitted distance must move before it is worth spending on a
 *  reader who has taken the camera: under this the subject would not visibly
 *  change size and the move would only read as the view twitching. */
const REFRAME_MIN_DISTANCE_DELTA = 1;

/**
 * ROTATION RE-FRAMES THE DISTANCE, AND NEVER THE READER'S ANGLE.
 *
 * `camera-hole-fit` stops fitting the moment a reader orbits, and that is
 * right for everything it was written against: a panel toggling, a banner
 * arriving, data landing. None of those are the reader changing their mind,
 * but none of them change the SHAPE of the frame either — and on a tablet one
 * event does. Turning the device is not a preference being overridden; it is
 * the picture's own aperture changing from 1180x763 to 763x1180, and a
 * composition fitted to the first is not a composition at all in the second.
 * Before this, a reader who had orbited once kept their pose for the session
 * and every rotation after it was uncomposed.
 *
 * So the aspect gets the one thing it is entitled to and nothing else: the
 * LENGTH of the view ray. Azimuth and elevation are the reader's — they chose
 * where to stand — and the target is what they chose to look AT, so sliding
 * it would move the subject out from under them. Both are preserved exactly;
 * only how far back the camera stands is re-solved, against the hole the new
 * frame leaves.
 */
export function reframeOwnedCameraForAspect(
  camera: { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void }; updateMatrixWorld(): void },
  controls: { target: { x: number; y: number; z: number }; update(): void } | null,
  frame: HudCameraFrame,
  previousAspect: number | null,
  aspect: number,
): boolean {
  if (!frameShapeTurned(previousAspect, aspect)) return false;

  const fit = fitCameraToHole({
    hole: frame.hole,
    viewportWidth: frame.width,
    viewportHeight: frame.height,
    fov: CAMERA_FOV,
  });
  // The reader's own target, not the fitted one: they chose what to look at.
  const targetX = controls ? controls.target.x : 0;
  const targetY = controls ? controls.target.y : CELLS_Y;
  const targetZ = controls ? controls.target.z : 0;
  const rayX = camera.position.x - targetX;
  const rayY = camera.position.y - targetY;
  const rayZ = camera.position.z - targetZ;
  const held = Math.sqrt(rayX * rayX + rayY * rayY + rayZ * rayZ);
  if (!(held > 0) || Math.abs(fit.distance - held) < REFRAME_MIN_DISTANCE_DELTA) {
    return false;
  }
  const scale = fit.distance / held;
  camera.position.set(
    targetX + rayX * scale,
    targetY + rayY * scale,
    targetZ + rayZ * scale,
  );
  controls?.update();
  camera.updateMatrixWorld();
  return true;
}
