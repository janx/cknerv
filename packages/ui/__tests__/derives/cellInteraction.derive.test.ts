import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AMBIENT_TURN_MAX_STEP_SECONDS,
  ambientTurnSeconds,
  CELL_HOVER_FOCUS,
  CELL_EXPANDED_DETAIL_THRESHOLD,
  CELL_EXPANDED_PICK_MIN_RADIUS_PX,
  CELL_EXPANDED_PICK_PADDING_PX,
  CELL_INSPECTION_GALAXY_ROTATION_SCALE,
  CELL_NUCLEUS_LOD_REFRESH_INTERVAL_S,
  CELL_SELECTED_FOCUS,
  CELL_CLICK_MAX_POINTER_DELTA_PX,
  CELL_TOUCH_CLICK_MAX_POINTER_DELTA_PX,
  CELL_TOUCH_PICK_MIN_RADIUS_PX,
  CELL_PICK_FOCUS_PAD_CEILING_PX,
  CONSENSUS_BRAID_BASE_SCALE,
  cellGalaxyRotationScaleTarget,
  cellCanvasCursor,
  cellFocusTarget,
  cellPickRadiusPx,
  cellPickRebuildDecision,
  cellNucleusLodRefreshDue,
  consensusBraidRenderScale,
  NETWORK_PEER_PICK_FLAG,
  networkColonyRotationScaleTarget,
  cellPickFloorPx,
  eventPointerType,
  pointerClickSlopPx,
  pointerRayOwnedByNetworkPeer,
  dampCellGalaxyRotationScale,
  type CellPickStaleReasons,
  dampCellFocus,
  focusedBraidScale,
  selectedCellNumericId,
} from '../../src/derives/cellInteraction.derive';

describe('cell interaction derivation', () => {
  it('decodes only valid cell selection ids', () => {
    expect(selectedCellNumericId('cell:42')).toBe(42);
    expect(selectedCellNumericId('ckb:local')).toBeNull();
    expect(selectedCellNumericId('cell:')).toBeNull();
    expect(selectedCellNumericId('cell:-1')).toBeNull();
    expect(selectedCellNumericId('cell:nope')).toBeNull();
    expect(selectedCellNumericId(null)).toBeNull();
  });

  it('gives selection precedence over hover', () => {
    expect(cellFocusTarget(7, null, 7)).toBe(CELL_HOVER_FOCUS);
    expect(cellFocusTarget(7, 7, 7)).toBe(CELL_SELECTED_FOCUS);
    expect(cellFocusTarget(7, 8, 9)).toBe(0);
  });

  it('does not clear a nearer causal endpoint cursor', () => {
    expect(cellCanvasCursor(false, false, false, false)).toBe('');
    expect(cellCanvasCursor(true, false, false, false)).toBe('pointer');
    expect(cellCanvasCursor(false, true, false, false)).toBe('pointer');
    expect(cellCanvasCursor(true, true, false, false)).toBe('pointer');
  });

  it('keeps the hand while a measured peer owns the hover', () => {
    expect(cellCanvasCursor(false, false, true, false)).toBe('pointer');
    expect(cellCanvasCursor(true, false, true, false)).toBe('pointer');
  });

  it('says a held stage is held, over every hover, and leaves rest the arrow', () => {
    // D-2: the arrow at rest, `grabbing` from the drag's first move to its
    // release, whatever the pointer passes over meanwhile.
    for (const picker of [false, true]) {
      for (const causal of [false, true]) {
        for (const peer of [false, true]) {
          expect(cellCanvasCursor(picker, causal, peer, true), `${picker}/${causal}/${peer}`).toBe('grabbing');
        }
      }
    }
    expect(cellCanvasCursor(false, false, false, false)).toBe('');
  });

  it('yields the pointer ray only to flagged peer hit meshes', () => {
    const cell = { object: { userData: {} } };
    const peer = { object: { userData: { [NETWORK_PEER_PICK_FLAG]: true } } };
    const impostor = { object: { userData: { [NETWORK_PEER_PICK_FLAG]: 1 } } };
    const bare = { object: {} };
    expect(pointerRayOwnedByNetworkPeer([])).toBe(false);
    expect(pointerRayOwnedByNetworkPeer([cell, bare])).toBe(false);
    expect(pointerRayOwnedByNetworkPeer([cell, peer])).toBe(true);
    expect(pointerRayOwnedByNetworkPeer([peer])).toBe(true);
    // Non-boolean truthy values do not count: the flag is a contract, not a bag.
    expect(pointerRayOwnedByNetworkPeer([impostor])).toBe(false);
  });

  it('yields the ray to the labeled chain anchor on that same one flag', () => {
    // The labeled local anchor IS the local network node, so it stamps the
    // peers' flag rather than opening a second arbitration path — and the
    // yield must not depend on where the node lands in the distance sort.
    const nearCell = { object: { userData: {} } };
    const farCell = { object: { userData: { someOtherLayer: true } } };
    const anchor = { object: { userData: { [NETWORK_PEER_PICK_FLAG]: true } } };
    expect(pointerRayOwnedByNetworkPeer([nearCell, anchor, farCell])).toBe(true);
    expect(pointerRayOwnedByNetworkPeer([anchor, nearCell])).toBe(true);
    expect(pointerRayOwnedByNetworkPeer([nearCell, farCell])).toBe(false);
  });

  it('adds bounded acquisition room only after the real braid expands', () => {
    expect(cellPickRadiusPx(4, 6, 0)).toBe(6);
    expect(cellPickRadiusPx(4, 6, CELL_EXPANDED_DETAIL_THRESHOLD)).toBe(6);
    expect(cellPickRadiusPx(
      4,
      6,
      CELL_EXPANDED_DETAIL_THRESHOLD + 0.001,
    )).toBe(
      CELL_EXPANDED_PICK_MIN_RADIUS_PX,
    );
    expect(cellPickRadiusPx(4, 18, 1)).toBe(
      18 + CELL_EXPANDED_PICK_PADDING_PX,
    );
    expect(cellPickRadiusPx(Number.NaN, -4, 1)).toBe(
      CELL_EXPANDED_PICK_MIN_RADIUS_PX,
    );
  });

  it('reads detail as one line, never as a magnitude', () => {
    // The whole licence for the picker's crossing epoch: an easing envelope
    // moves a slot's detail on every frame of its 0.3–0.7 s run, and NONE of
    // that motion is a new pick answer — only the frame that changes sides is.
    // If a continuous term ever enters this function, the epoch under-rebuilds
    // and this test is the thing that says so.
    const eased = [0.03, 0.08, 0.1755, 0.24, 0.3128, 0.46, 0.72, 1];
    const wide = new Set(eased.map((detail) => cellPickRadiusPx(4, 6, detail)));
    expect(wide.size).toBe(1);
    expect([...wide]).toEqual([CELL_EXPANDED_PICK_MIN_RADIUS_PX]);

    const collapsing = [0.0199, 0.011, 0.004, 0.0009, 0];
    const narrow = new Set(
      collapsing.map((detail) => cellPickRadiusPx(4, 6, detail)),
    );
    expect(narrow.size).toBe(1);
    expect([...narrow]).toEqual([6]);

    // Teeth on the line itself, in the float32 the attribute actually stores:
    // at the line the disc is the exact visible footprint, a hair over it the
    // padded target — and `Math.fround` of the constant lands just UNDER the
    // double it is compared against, which the crossing test must agree with
    // because both read the same stored value.
    const stored = Math.fround(CELL_EXPANDED_DETAIL_THRESHOLD);
    expect(stored > CELL_EXPANDED_DETAIL_THRESHOLD).toBe(false);
    expect(cellPickRadiusPx(4, 18, stored)).toBe(18);
    expect(cellPickRadiusPx(4, 18, Math.fround(0.0201))).toBe(
      18 + CELL_EXPANDED_PICK_PADDING_PX,
    );
  });

  it('eases the galaxy into a slower inspection tempo and back out', () => {
    expect(cellGalaxyRotationScaleTarget(null)).toBe(1);
    expect(cellGalaxyRotationScaleTarget(7))
      .toBe(CELL_INSPECTION_GALAXY_ROTATION_SCALE);

    const entering = dampCellGalaxyRotationScale(
      1,
      cellGalaxyRotationScaleTarget(7),
      1 / 60,
    );
    const leaving = dampCellGalaxyRotationScale(
      CELL_INSPECTION_GALAXY_ROTATION_SCALE,
      cellGalaxyRotationScaleTarget(null),
      1 / 60,
    );
    expect(entering).toBeLessThan(1);
    expect(entering).toBeGreaterThan(CELL_INSPECTION_GALAXY_ROTATION_SCALE);
    expect(leaving).toBeGreaterThan(CELL_INSPECTION_GALAXY_ROTATION_SCALE);
    expect(dampCellGalaxyRotationScale(Number.NaN, 3, -1)).toBe(1);
  });

  it('turns a frame after a stall by a tenth of a second\'s worth, never the stall (T43)', () => {
    // Measured on a thaw after a 300 s freeze: the colony swung 21.5° and the
    // canopy 2.6° (inspection tempo) in one frame. The sim clock keeps its
    // leap; the ambient turn is not charged for it.
    expect(AMBIENT_TURN_MAX_STEP_SECONDS).toBe(0.1);
    // An ordinary frame is its own length, at every refresh rate.
    for (const hz of [30, 60, 120, 144]) expect(ambientTurnSeconds(1 / hz)).toBe(1 / hz);
    for (const stall of [0.1, 3, 300, Number.POSITIVE_INFINITY]) {
      expect(ambientTurnSeconds(stall), `dt ${stall}`).toBe(0.1);
    }
    // 300 s at the canopy's rate: a tenth of a second's turn, not 21.5°.
    const rate = 0.00125;
    expect(rate * ambientTurnSeconds(300)).toBeCloseTo(0.000125, 15);
    for (const nothing of [0, -1, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(ambientTurnSeconds(nothing), `dt ${nothing}`).toBe(0);
    }
  });

  it('is the time both ambient turns are charged, the canopy\'s and the colony\'s (T43)', () => {
    const strip = (path: string) => readFileSync(resolve(__dirname, path), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const canopy = strip('../../src/components/CellGalaxy.tsx');
    const colony = strip('../../src/components/NetworkColony.tsx');
    expect(canopy).toMatch(/group\.rotation\.y \+= LIVE\.galaxy\.rotationRate\s*\*\s*galaxyRotationScaleRef\.current\s*\*\s*motionScale\(\)\s*\*\s*ambientTurnSeconds\(dt\);/);
    expect(colony).toMatch(/rotationGroup\.rotation\.y -= LIVE\.galaxy\.rotationRate\s*\*\s*rotationScaleRef\.current\s*\*\s*motionScale\(\)\s*\*\s*ambientTurnSeconds\(dt\);/);
    // No turn is left multiplying by the raw delta.
    for (const source of [canopy, colony]) {
      expect(source).not.toMatch(/rotationRate[^;]*\*\s*dt;/);
    }
  });

  it('slows the colony only for selections anchored inside its rotating group', () => {
    // peer:/sighted:/miner: cards tether to colony-frame nodes — inspection
    // tempo. A producer stands in the same rotating group the other two do, so
    // the counter-rotation carries it out from under the pointer at the same
    // rate; the reticle alone is reason enough, card or no card.
    expect(networkColonyRotationScaleTarget('peer:QmAbc'))
      .toBe(CELL_INSPECTION_GALAXY_ROTATION_SCALE);
    expect(networkColonyRotationScaleTarget('sighted:QmDef'))
      .toBe(CELL_INSPECTION_GALAXY_ROTATION_SCALE);
    expect(networkColonyRotationScaleTarget(`miner:0x${'ab'.repeat(32)}`))
      .toBe(CELL_INSPECTION_GALAXY_ROTATION_SCALE);
    // The chain anchor's card tethers to a world-mounted icosahedron the
    // rotation never moves; no selection at all is full speed too.
    expect(networkColonyRotationScaleTarget('ckb:local')).toBe(1);
    expect(networkColonyRotationScaleTarget(null)).toBe(1);
  });

  it('eases focus in faster than it releases', () => {
    const attack = dampCellFocus(0, 1, 1 / 60);
    const release = 1 - dampCellFocus(1, 0, 1 / 60);

    expect(attack).toBeGreaterThan(release);
    expect(attack).toBeGreaterThan(0);
    expect(dampCellFocus(0.9999, 1, 1 / 60)).toBe(1);
  });

  it('retains physical scale nearby and screen-compensates distant focus', () => {
    expect(focusedBraidScale(3, 1000, 2.1, 1)).toBe(CONSENSUS_BRAID_BASE_SCALE);
    expect(focusedBraidScale(150, 1000, 2.1, 0)).toBe(CONSENSUS_BRAID_BASE_SCALE);
    expect(focusedBraidScale(150, 1000, 2.1, 1)).toBeGreaterThan(3);
    expect(focusedBraidScale(10_000, 100, 0.1, 1)).toBeLessThanOrEqual(6);
  });

  it('applies the same capacity presence multiplier to render and hit scale', () => {
    const base = focusedBraidScale(3, 1000, 2.1, 1);

    expect(consensusBraidRenderScale(3, 1000, 2.1, 1, 1.12)).toBeCloseTo(
      base * 1.12,
    );
    expect(consensusBraidRenderScale(3, 1000, 2.1, 1, -1)).toBe(0);
  });

  it('samples passive nucleus LOD at 12 Hz but refreshes semantic changes immediately', () => {
    expect(cellNucleusLodRefreshDue(
      CELL_NUCLEUS_LOD_REFRESH_INTERVAL_S * 0.99,
      false,
      false,
    )).toBe(false);
    expect(cellNucleusLodRefreshDue(
      CELL_NUCLEUS_LOD_REFRESH_INTERVAL_S,
      false,
      false,
    )).toBe(true);
    expect(cellNucleusLodRefreshDue(0, true, false)).toBe(true);
    expect(cellNucleusLodRefreshDue(0, false, true)).toBe(true);
  });
});

describe('cellPickRebuildDecision', () => {
  const REASONS = [
    'pointerdown', 'fieldVersion', 'sizeEpoch', 'count', 'detailEpoch',
    'viewport', 'spin', 'camera', 'projection',
  ] as const;

  const open = (
    ...names: ReadonlyArray<(typeof REASONS)[number]>
  ): CellPickStaleReasons => {
    const reasons = Object.fromEntries(
      REASONS.map((name) => [name, false]),
    ) as unknown as CellPickStaleReasons;
    for (const name of names) reasons[name] = true;
    return reasons;
  };

  it('reuses an index nothing has invalidated, in a window or out of one', () => {
    expect(cellPickRebuildDecision(open(), false)).toBe('reuse');
    expect(cellPickRebuildDecision(open(), true)).toBe('reuse');
  });

  it('patches a detail-line crossing and never rebuilds for one alone', () => {
    // The measured tail: 27 of 28 rebuilds in three seconds of hover carried
    // this reason and nothing else. It is a handful of discs changing width
    // in a field that did not move, and re-projecting twelve thousand cells
    // is not what that costs.
    expect(cellPickRebuildDecision(open('detailEpoch'), false)).toBe('patch');
    expect(cellPickRebuildDecision(open('detailEpoch'), true)).toBe('patch');
  });

  it('rebuilds a changed MEMBERSHIP immediately, window or no window', () => {
    // A stale index over a changed field answers with ids that no longer mean
    // what they meant — the one error a deferral must never buy.
    for (const reason of ['fieldVersion', 'sizeEpoch', 'count'] as const) {
      expect(cellPickRebuildDecision(open(reason), true)).toBe('rebuild');
      expect(cellPickRebuildDecision(open(reason), false)).toBe('rebuild');
      // ...and it outranks every reason that would otherwise defer or patch.
      expect(cellPickRebuildDecision(
        open(reason, 'camera', 'spin', 'detailEpoch'),
        true,
      )).toBe('rebuild');
    }
  });

  it('rebuilds a changed COORDINATE SYSTEM immediately, window or no window', () => {
    // `find` is asked in the live CSS-pixel frame. An index built in another
    // viewport or another projection is not the previous frame's truth, it is
    // a different space — which is why these two are the picker's only exact
    // compares.
    for (const reason of ['viewport', 'projection'] as const) {
      expect(cellPickRebuildDecision(open(reason), true)).toBe('rebuild');
      expect(cellPickRebuildDecision(open(reason), false)).toBe('rebuild');
      expect(cellPickRebuildDecision(open(reason, 'camera'), true))
        .toBe('rebuild');
    }
  });

  it('rebuilds for a press inside the window — the press exemption exists for that', () => {
    // A suspended picker still raycasts pointerdown/click precisely so a click
    // during camera motion lands on the cell under it. Deferring the press
    // would hand that back, and it buys nothing at the gesture start it was
    // aimed at: the motion sentinel settles once a frame, so the press that
    // OPENS a drag is seen at rest anyway.
    expect(cellPickRebuildDecision(open('pointerdown'), true)).toBe('rebuild');
    expect(cellPickRebuildDecision(open('pointerdown'), false)).toBe('rebuild');
    expect(cellPickRebuildDecision(open('pointerdown', 'camera'), true))
      .toBe('rebuild');
    expect(cellPickRebuildDecision(open('pointerdown', 'detailEpoch'), true))
      .toBe('rebuild');
  });

  it('defers a moving camera pose, and only inside the window', () => {
    // Spin and camera drift are the pose the index was projected through, and
    // the drift envelope already bounds their error in pixels.
    for (const reason of ['camera', 'spin'] as const) {
      expect(cellPickRebuildDecision(open(reason), true)).toBe('defer');
      expect(cellPickRebuildDecision(open(reason), false)).toBe('rebuild');
    }
    expect(cellPickRebuildDecision(open('camera', 'spin'), true)).toBe('defer');
    // A detail crossing under a deferred pose defers with it: the epoch stays
    // behind, and the rebuild at the settle covers both.
    expect(cellPickRebuildDecision(open('camera', 'detailEpoch'), true))
      .toBe('defer');
    expect(cellPickRebuildDecision(open('camera', 'detailEpoch'), false))
      .toBe('rebuild');
  });
});

describe('pointerClickSlopPx', () => {
  it('measures a finger with the finger\'s tolerance and everything else with the mouse\'s', () => {
    expect(pointerClickSlopPx('touch')).toBe(CELL_TOUCH_CLICK_MAX_POINTER_DELTA_PX);
    // A stylus lands where it is pointed, so precision is what it asked for.
    expect(pointerClickSlopPx('pen')).toBe(CELL_CLICK_MAX_POINTER_DELTA_PX);
    expect(pointerClickSlopPx('mouse')).toBe(CELL_CLICK_MAX_POINTER_DELTA_PX);
    // An unknown or absent type is a mouse: the tight tolerance is the
    // conservative answer for a picker whose job is not to select the wrong
    // thing, and it is what R3F's own synthetic events carry.
    expect(pointerClickSlopPx(undefined)).toBe(CELL_CLICK_MAX_POINTER_DELTA_PX);
    expect(pointerClickSlopPx(null)).toBe(CELL_CLICK_MAX_POINTER_DELTA_PX);
    expect(pointerClickSlopPx('')).toBe(CELL_CLICK_MAX_POINTER_DELTA_PX);
  });

  it('keeps the finger wide enough for a real tap and narrow enough to be a click', () => {
    // Measured refusals on the shipped build at 1180x763 @dpr2: 5 px and
    // 8.6 px slips were both thrown away as drags.
    expect(CELL_TOUCH_CLICK_MAX_POINTER_DELTA_PX).toBeGreaterThanOrEqual(9);
    // Past about a finger's own width the gesture is a drag by any reading,
    // and the camera under it deserves the pixel.
    expect(CELL_TOUCH_CLICK_MAX_POINTER_DELTA_PX).toBeLessThanOrEqual(12);
  });
});

describe('eventPointerType', () => {
  it('reads the type R3F carries but does not declare', () => {
    // What a finger's click actually arrives as: R3F copies every
    // non-function property off the `pointerup` it synthesised the click
    // from, so the field is present even though `ThreeEvent<MouseEvent>`
    // does not mention it.
    expect(eventPointerType({ delta: 4, pointerType: 'touch' })).toBe('touch');
    expect(eventPointerType({ pointerType: 'pen' })).toBe('pen');
    // A genuine MouseEvent never had one, and neither did a synthetic event
    // built in a test — both are the mouse, which is the tight tolerance.
    expect(eventPointerType({ delta: 0 })).toBeUndefined();
    expect(eventPointerType(null)).toBeUndefined();
    expect(eventPointerType(undefined)).toBeUndefined();
    // Anything that is not a string is not an answer.
    expect(eventPointerType({ pointerType: 3 })).toBeUndefined();
  });
});

describe('cellPickFloorPx', () => {
  it('widens the disc for a finger and for nothing else', () => {
    expect(cellPickFloorPx('touch')).toBe(CELL_TOUCH_PICK_MIN_RADIUS_PX);
    // A mouse reports the pixel it is on. Widening its disc would answer
    // with a Cell the reader was not pointing at, which is worse than the
    // small target it aimed for.
    expect(cellPickFloorPx('mouse')).toBe(0);
    expect(cellPickFloorPx('pen')).toBe(0);
    expect(cellPickFloorPx(undefined)).toBe(0);
    expect(cellPickFloorPx(null)).toBe(0);
  });

  it('stays under the focus pad ceiling, which two invariants rest on', () => {
    // The index admits entries within the pad ceiling of the viewport, so an
    // entry a floored query can reach was admitted; and the drift envelope
    // is budgeted against `maxRadiusPx +` that ceiling, which bounds a
    // floored disc for the same reason. A floor above it would make both
    // statements false and neither would fail loudly.
    expect(CELL_TOUCH_PICK_MIN_RADIUS_PX)
      .toBeLessThanOrEqual(CELL_PICK_FOCUS_PAD_CEILING_PX);
  });

  it('is at least a fingertip wide, measured as a diameter', () => {
    // Apple's 44 pt minimum, as a radius. Measured against the disc it
    // replaces: 1 px in x and 0 px in y in the default overview pose.
    expect(CELL_TOUCH_PICK_MIN_RADIUS_PX * 2).toBeGreaterThanOrEqual(44);
  });
});
