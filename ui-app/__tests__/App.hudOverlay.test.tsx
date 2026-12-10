import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HUD_FONTS, HUD_TYPE, HudOverlay } from '@cknerv/ui';

const APP_SOURCE = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

describe('HudOverlay wiring', () => {
  it('is importable from @cknerv/ui', () => {
    // Accept a plain function component or a React.memo wrapper (an exotic
    // component object whose `type` is the inner render function).
    const renderFn = typeof HudOverlay === 'function'
      ? HudOverlay
      : (HudOverlay as unknown as { type?: unknown }).type;
    expect(typeof renderFn).toBe('function');
  });

  it('hydrates the initial Cell cache once and shares it with the stream', () => {
    expect(APP_SOURCE.match(/fromCellsSnapshot\(/g)).toHaveLength(1);
    expect(APP_SOURCE).toContain('initialCellsCacheRef.current = initialCellsCache');
    expect(APP_SOURCE).toContain("'/api/projections/cells/stream',\n      initialCellsCache,");
  });

  /** `antialias` above the Canvas is a REQUEST; the context decides. Every
   *  GPU-timer reading in a review depends on knowing what it decided, and
   *  `onCreated` is the only place a live context exists to be asked. */
  it('publishes the drawing buffer sample count from the Canvas onCreated', () => {
    expect(APP_SOURCE).toContain("onCreated={({ gl }) => {");
    expect(APP_SOURCE).toContain(
      'setGpuSampleCount(readDrawingBufferSampleCount(gl.getContext()));',
    );
    // The boot record's GL line still closes in the same callback.
    expect(APP_SOURCE).toContain("completeBootPhase('gl');");
  });

  it('owns the SoundCloud Jukebox as a floating app control the registry lists', () => {
    expect(APP_SOURCE).toContain("import Jukebox from './Jukebox'");
    // SND·06 is in the HUD's module registry (D-14), so the chip mounts on
    // that switch rather than unconditionally — and it UNMOUNTS, because a
    // player switched off should not still be playing.
    expect(APP_SOURCE).toContain(
      '{soundVisible ? (\n        <Jukebox',
    );
    expect(APP_SOURCE).toContain('onSoundVisibleChange={setSoundVisible}');
    expect(APP_SOURCE).not.toContain('topBarActions={<Jukebox');
  });

  it('owns a phone\'s sheet slot: a sheet opening clears a selection, a stage tap with one open closes it and selects nothing', () => {
    const hudWiring = APP_SOURCE.match(/<HudOverlay[\s\S]*?\/>/)?.[0] ?? '';
    expect(hudWiring).toContain('phoneSheet={phoneSheet}');
    expect(hudWiring).toContain('onPhoneSheetChange={changePhoneSheet}');
    const change = APP_SOURCE.slice(
      APP_SOURCE.indexOf('const changePhoneSheet = useCallback('),
      APP_SOURCE.indexOf('const handleSelect = useCallback('),
    );
    expect(change).toContain('if (selectionRef.current.cell !== null) clearCellSelection();');
    expect(change).toContain('if (selectionRef.current.net !== null) setSelectedNetId(null);');
    // A tap that would select a cell or a peer closes the sheet instead — after
    // the orbit gate, so a drag that ends over a cell still orbits and nothing
    // more — and so does a tap that lands on nothing.
    const select = APP_SOURCE.slice(
      APP_SOURCE.indexOf('const handleSelect = useCallback('),
      APP_SOURCE.indexOf('const navigateCausalCell = useCallback('),
    );
    const gate = select.indexOf('orbitGestureSuppressesPointerAction(');
    const close = select.indexOf('if (phoneSheetRef.current !== null) {\n      setPhoneSheet(null);\n      return;\n    }');
    const chooses = select.indexOf('if (id.startsWith(CELL_SELECTION_PREFIX)) {');
    expect(gate).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(gate);
    expect(chooses).toBeGreaterThan(close);
    const missed = APP_SOURCE.slice(APP_SOURCE.indexOf('onPointerMissed={(event) => {'));
    expect(missed.indexOf('if (phoneSheetRef.current !== null) {')).toBeLessThan(missed.indexOf('clearCellSelection();'));
  });

  it('lets a network card leave the way a Cell card does when the stage is clicked away (C-3)', () => {
    // The commonest way out of a card is a click on the empty stage. Its
    // pointer-up starts the hold; the R3F miss that follows used to write the
    // network selection directly and unmount the card inside the first frame
    // of its own fade. Both now go through the hold, which is idempotent.
    const missed = APP_SOURCE.slice(
      APP_SOURCE.indexOf('onPointerMissed={(event) => {'),
      APP_SOURCE.indexOf('</Canvas>'),
    );
    const handler = missed.slice(0, missed.indexOf('\n          }}') + 1);
    expect(handler).toContain('clearCellSelection();');
    expect(handler).toContain('if (selectionRef.current.net !== null) clearNetSelection();');
    expect(handler).not.toContain('setSelectedNetId(null)');
    // …and the hold it goes through is the one the ×, Escape and the peer's
    // retention expiry already use.
    expect(APP_SOURCE).toContain('netExit.close(() => setSelectedNetId(null));');
  });

  it('closes a phone\'s open sheet when the GL context is lost, and only then (O-34)', () => {
    const created = APP_SOURCE.slice(
      APP_SOURCE.indexOf("onCreated={({ gl }) => {"),
      APP_SOURCE.indexOf('onPointerMissed={(event) => {'),
    );
    const lost = created.slice(created.indexOf('const onLost = () => {'), created.indexOf('const onRestored = () => {'));
    // The loss closes the slot in the same handler that raises the notice: the
    // notice is the page's one message, its RELOAD whole.
    expect(lost).toContain('setGlContextLost(true);');
    expect(lost).toContain('setPhoneSheet(null);');
    expect(created).toContain("canvas.addEventListener('webglcontextlost', onLost);");
    // …and only the loss: the restore does not touch the slot, and nothing
    // keeps a sheet shut while the stage is lost (the reader may open one
    // again; the notice then stands in the band the sheet leaves).
    const restored = created.slice(created.indexOf('const onRestored = () => {'), created.indexOf("canvas.addEventListener('webglcontextlost'"));
    expect(restored).not.toContain('setPhoneSheet');
    expect(APP_SOURCE.match(/setPhoneSheet\(null\)/g)).toHaveLength(3);
    const change = APP_SOURCE.slice(
      APP_SOURCE.indexOf('const changePhoneSheet = useCallback('),
      APP_SOURCE.indexOf('const handleSelect = useCallback('),
    );
    expect(change).not.toContain('glContextLost');
  });

  it('docks SND·06 in a phone\'s sheet: the HUD hands the slot, the Jukebox renders into it', () => {
    const hudWiring = APP_SOURCE.match(/<HudOverlay[\s\S]*?\/>/)?.[0] ?? '';
    expect(hudWiring).toContain('onSoundSheetSlot={setSoundSheetSlot}');
    expect(APP_SOURCE).toContain("const soundDocked = useHudLayoutClass() === 'phone';");
    const jukebox = APP_SOURCE.slice(APP_SOURCE.indexOf('<Jukebox'), APP_SOURCE.indexOf('/>', APP_SOURCE.indexOf('<Jukebox')));
    expect(jukebox).toContain('docked={soundDocked}');
    expect(jukebox).toContain('slot={soundSheetSlot}');
  });

  it('mounts the site link in the top bar independently of the sound module', () => {
    const hudWiring = APP_SOURCE.slice(APP_SOURCE.indexOf('<HudOverlay'), APP_SOURCE.indexOf('{soundVisible ?'));
    expect(hudWiring).toContain('topBarActions={TOP_BAR_ACTIONS}');
    expect(APP_SOURCE).toContain('const TOP_BAR_ACTIONS = <TopBarSiteLink />;');
    expect(APP_SOURCE.match(/<TopBarSiteLink/g)).toHaveLength(1);
    expect(APP_SOURCE).not.toContain('CanvasSiteLink');
    expect(APP_SOURCE).not.toContain('closedActions=');
  });

  it('routes each resolved identity proof from the scene inspector to the matching galaxy Cell', () => {
    expect(APP_SOURCE).toContain('onIdentityProofRead={confirmCellIdentityProof}');
    expect(APP_SOURCE).toContain('identityProof={cellIdentityProof}');
    expect(APP_SOURCE).toContain('kind,');
    expect(APP_SOURCE).toContain('const emittedAtMs = performance.now()');
    expect(APP_SOURCE).toContain('emittedAtMs,');
  });

  it('binds complete identity to the exact causal recall lifecycle', () => {
    expect(APP_SOURCE).toContain('cellIdentityJourneyReducer');
    expect(APP_SOURCE).toContain("type: 'resolve'");
    expect(APP_SOURCE).toContain('cellIdentityProofBindingComplete(');
    expect(APP_SOURCE).toContain("type: 'recall-start'");
    expect(APP_SOURCE).toContain("type: 'recall-retained'");
    expect(APP_SOURCE.match(
      /identityProofBinding=\{cellIdentityProofBinding\}/g,
    )).toHaveLength(2);
    expect(APP_SOURCE).toContain('onStart={beginOrbitInteraction}');
    expect(APP_SOURCE).toContain('onChange={changeOrbitInteraction}');
    expect(APP_SOURCE).toContain('onEnd={endOrbitInteraction}');
    expect(APP_SOURCE.match(
      /orbitGestureSuppressesPointerAction\(/g,
    )).toHaveLength(3);
  });

  it('threads no inspection field — the galaxy never dims for an open card', () => {
    expect(APP_SOURCE).not.toContain('CellInspectionField');
    expect(APP_SOURCE).not.toContain('inspectionFieldRef');
    expect(APP_SOURCE).not.toContain('inspectionCellId');
  });

  it('shares one camera-distance focus between Cell fabric, peers and the halo', () => {
    expect(APP_SOURCE).toContain(
      'const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, CELLS_Y, 0]',
    );
    expect(APP_SOURCE).toContain('function CellDetailViewTracker(');
    expect(APP_SOURCE).toContain('cellDetailViewFocus(Math.hypot(');
    // THREE readers now, and the rule is the one it always was: ONE tracker,
    // one ref, no second measurement of the same camera. `CellGalaxy` joined
    // them on 2026-09-05 (⟨D-10 · knob b⟩) — it passes the ref straight through
    // to the halo, whose thread level is capped at the overview.
    expect(APP_SOURCE.match(
      /cellDetailViewFocusRef=\{cellDetailViewFocusRef\}/g,
    )).toHaveLength(3);
    expect(APP_SOURCE.match(/cellDetailViewFocus\(/g)).toHaveLength(1);
  });

  it('shares one real causal-lens model between the Cell-tethered inspector and scene', () => {
    expect(APP_SOURCE).toContain('deriveCellCausalLens(');
    expect(APP_SOURCE).toContain(
      'causalLens={selectedCausalLens}',
    );
    expect(APP_SOURCE).toContain('<CellCausalLensLayer');
    expect(APP_SOURCE).toContain('lens={selectedCausalLens}');
    expect(APP_SOURCE).toContain(
      'onNavigateCell={navigateCausalCell}',
    );
    expect(APP_SOURCE).toContain(
      "type: 'navigate',",
    );
    expect(APP_SOURCE).toContain('cellCausalNavigationReducer');
    expect(APP_SOURCE).toContain(
      'causalNavigation={selectedCausalNavigation}',
    );
    expect(APP_SOURCE).toContain('onBack: navigateCausalBack');
    expect(APP_SOURCE).toContain('onForward: navigateCausalForward');
  });

  it('keeps Cell detail out of the fixed HUD, tethered by an in-Galaxy anchor', () => {
    const hudWiring = APP_SOURCE.match(/<HudOverlay[\s\S]*?\/>/)?.[0];
    const anchorWiring = APP_SOURCE.match(
      /<CellInspectionAnchor[\s\S]*?\/>/,
    )?.[0];
    const inspectorWiring = APP_SOURCE.match(
      /<CellInspectionOverlay[\s\S]*?\/>/,
    )?.[0];

    expect(hudWiring).toBeDefined();
    expect(hudWiring).not.toContain('selectedCell=');
    expect(hudWiring).not.toContain('onClearCell=');
    // A Cell selection never reaches the HUD, not even as a dimmer flag.
    expect(hudWiring).not.toContain('cellInspectionActive');
    // The scene half projects from inside the Galaxy overlay. That overlay is
    // now hoisted into a memo — a fragment rebuilt at the call site would hand
    // the memoized CellGalaxy a fresh prop every App render — so the anchor
    // lives in `galaxyOverlay`, and `galaxyOverlay` is what the galaxy's
    // `overlay` slot receives, still inside the Canvas.
    expect(anchorWiring).toBeDefined();
    expect(anchorWiring).toContain('cell={selectedCell}');
    expect(anchorWiring).toContain('handles={cellInspectionHandles}');
    expect(APP_SOURCE.indexOf('<CellInspectionAnchor')).toBeGreaterThan(
      APP_SOURCE.indexOf('const galaxyOverlay = useMemo('),
    );
    expect(APP_SOURCE).toContain('overlay={galaxyOverlay}');
    expect(APP_SOURCE.indexOf('<CellInspectionAnchor')).toBeLessThan(
      APP_SOURCE.indexOf('</Canvas>'),
    );
    // …while the card DOM is a Canvas sibling, so its clicks can never fire
    // the R3F root's onPointerMissed.
    expect(inspectorWiring).toBeDefined();
    expect(inspectorWiring).toContain('cell={selectedCell}');
    expect(inspectorWiring).toContain('handles={cellInspectionHandles}');
    expect(inspectorWiring).toContain('onClose={clearCellSelection}');
    expect(inspectorWiring).toContain(
      'onScanInteractionChange={setCellScanInteractionActive}',
    );
    expect(APP_SOURCE.indexOf('<CellInspectionOverlay')).toBeGreaterThan(
      APP_SOURCE.indexOf('</Canvas>'),
    );
    expect(APP_SOURCE).not.toContain(
      "closest('[data-cell-inspection-overlay]')",
    );
    expect(APP_SOURCE).toContain('setCellScanInteractionActive(false);');
    expect(APP_SOURCE).toContain('enabled={!cellScanInteractionActive}');
    expect(APP_SOURCE).toContain('ref={cellGalaxyCanvasRef}');
    expect(APP_SOURCE).toContain(
      'restoreCellGalaxyFocus(cellGalaxyCanvasRef.current);',
    );
  });

  it('keeps one primary scene inspection target at a time', () => {
    expect(APP_SOURCE).toContain('setSelectedNetId(null);');
    expect(APP_SOURCE).toContain('clearCellSelection();\n      setSelectedNetId(id);');
  });

  it('adds validated optional semantics as one selected-Cell scene orbit', () => {
    expect(APP_SOURCE).toContain('<CellSemanticOrbit');
    expect(APP_SOURCE).toContain('record={selectedCellSemantics}');
    // The marker is handed the three fields its validation reads, not the
    // source RECORD: that record is replaced on every probe round, and this
    // element sits inside `galaxyOverlay`, so keying it on the record turned
    // the whole canopy over once a minute (report L6-2). The projection and
    // its dep list are pinned in App.sceneRoots.test.tsx.
    expect(APP_SOURCE).toContain('source={semanticOrbitSource}');
    expect(APP_SOURCE).toContain('selectedCell && selectedCellSemantics');
  });

  it('routes the bounded optional ecosystem sample only through the HUD', () => {
    expect(APP_SOURCE).toContain('assetEcosystem={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.assetEcosystem');
    expect(APP_SOURCE).not.toContain('<AssetEcosystemOrbit');
  });

  it('routes fixed-shape optional DAO state only through the HUD', () => {
    expect(APP_SOURCE).toContain('daoState={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.daoState');
    expect(APP_SOURCE).not.toContain('<DaoStateOrbit');
  });

  it('routes fixed-shape optional protocol era only through the HUD', () => {
    expect(APP_SOURCE).toContain('protocolEra={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.protocolEra');
    expect(APP_SOURCE).not.toContain('<ProtocolEraOrbit');
  });

  it('does not route optional fork watch into the default dashboard', () => {
    expect(APP_SOURCE).not.toContain('forkWatch=');
    expect(APP_SOURCE).not.toContain('semanticsCache.forkWatch');
    expect(APP_SOURCE).not.toContain('<ForkWatchOrbit');
  });

  it('routes the bounded optional activity feed only through the HUD', () => {
    expect(APP_SOURCE).toContain('activityFeed={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.activityFeed');
    expect(APP_SOURCE).not.toContain('<ActivityFeedOrbit');
  });

  it('routes the bounded optional transaction horizon only through the HUD', () => {
    expect(APP_SOURCE).toContain('transactionHorizon={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.transactionHorizon');
    expect(APP_SOURCE).not.toContain('<TransactionHorizonOrbit');
  });

  it('routes the bounded optional network atlas only through the HUD', () => {
    expect(APP_SOURCE).toContain('networkAtlas={enrichmentConfig.enabled');
    expect(APP_SOURCE).toContain('? semanticsCache.networkAtlas');
    expect(APP_SOURCE).not.toContain('<NetworkAtlasOrbit');
  });

  it('says the stage is held from a drag\'s first move to its release, on the canvas', () => {
    // The derive and the word are tested in `@cknerv/ui`; what only this file
    // can show is that the app writes them, at the two moments it sees. The
    // canvas and not R3F's wrapper: OrbitControls takes no pointer capture.
    const travel = APP_SOURCE.match(/const noteTravel = \(event: PointerEvent\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(travel).toContain('if (noteOrbitPointerMove(gesture, event.clientX, event.clientY)) {');
    expect(travel).toContain('applyStageHeld(cellGalaxyCanvasRef.current, orbitGestureHeld(gesture))');
    const release = APP_SOURCE.match(/const noteRelease = \(\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(release).toContain('applyStageHeld(cellGalaxyCanvasRef.current, false)');
    expect(release).toContain('releaseOrbitDeadZone()');
    expect(APP_SOURCE).toContain("window.addEventListener('pointerup', noteRelease, true);");
    expect(APP_SOURCE).toContain("window.addEventListener('pointercancel', noteRelease, true);");
  });

  it('suspends Cell hover on camera motion the hand is not making', () => {
    // The damping tail after a release and a route flight both move the
    // camera with no gesture in progress. One sentinel settles the verdict
    // per frame, mounted after the route camera and the controls so its
    // frame includes theirs; the route camera publishes its own flag.
    const sentinel = APP_SOURCE.match(/<CameraMotionSentinel[\s\S]*?\/>/)?.[0];
    expect(sentinel).toBeDefined();
    expect(sentinel).toContain('gestureRef={orbitGestureRef}');
    expect(sentinel).toContain('automationActiveRef={cameraAutomationActiveRef}');
    expect(sentinel).toContain('pickingSuspendedRef={orbitPickingSuspendedRef}');
    expect(sentinel).toContain('motionActiveRef={cameraMotionActiveRef}');
    expect(APP_SOURCE.indexOf('<CameraMotionSentinel'))
      .toBeGreaterThan(APP_SOURCE.indexOf('<OrbitControls'));
    expect(APP_SOURCE.indexOf('<CameraMotionSentinel'))
      .toBeGreaterThan(APP_SOURCE.indexOf('<ConsensusRouteCamera'));
    expect(APP_SOURCE.match(/<ConsensusRouteCamera[\s\S]*?\/>/)?.[0])
      .toContain('automationActiveRef={cameraAutomationActiveRef}');
    // `end` no longer lifts the suspension: the sentinel does, on the first
    // frame that passes without a change.
    expect(APP_SOURCE).toMatch(
      /const endOrbitInteraction = useCallback\(\(\) => \{[^}]*endOrbitGesture\(orbitGestureRef\.current, performance\.now\(\)\);\s*\}, \[\]\);/,
    );
    expect(APP_SOURCE).not.toMatch(
      /const endOrbitInteraction = useCallback\(\(\) => \{[^}]*orbitPickingSuspendedRef\.current = false/,
    );
    expect(APP_SOURCE).toContain('noteOrbitCameraChange(gesture);');
    // …and what LIFTS it is the picture being still, not the controls giving
    // up their 1e-3 tail: the sentinel measures the frame's projected drift
    // at the orbit target and hands it to the settle (§11.3). A call with no
    // drift takes the old latch rule, so the absence of the bare call is the
    // pin that matters.
    expect(sentinel).toContain('controlsRef={orbitControlsRef}');
    expect(APP_SOURCE).toContain(
      'orbitCameraDriftPx(driftRef.current, camera, target, size.height),',
    );
    expect(APP_SOURCE).not.toMatch(/settleOrbitCameraFrame\(\s*gesture\s*\)/);
  });

  it('re-asks the still pointer on each edge of the suspension, after both verdicts are written', () => {
    // H-6: the rule is `orbitHoverResync` (tested in orbit-gesture-state);
    // what only this file can show is that the sentinel runs it, through R3F's
    // own replay of the last pointer event, on the verdict it has just written.
    const sentinel = APP_SOURCE.slice(
      APP_SOURCE.indexOf('function CameraMotionSentinel('),
      APP_SOURCE.indexOf('function BlockWindowSentinel('),
    );
    expect(sentinel).toContain('useFrame(({ camera, size, events, internal }) => {');
    expect(sentinel).toMatch(
      /if \(orbitHoverResync\(\s*wasSuspendedRef\.current,\s*suspended,\s*eventPointerType\(internal\.lastEvent\.current\),\s*\)\) \{\s*events\.update\?\.\(\);\s*\}\s*wasSuspendedRef\.current = suspended;/,
    );
    const writes = sentinel.indexOf('pickingSuspendedRef.current = suspended;');
    const motion = sentinel.indexOf('motionActiveRef.current = orbitInMotion(gesture) || automation;');
    const ask = sentinel.indexOf('events.update?.()');
    expect(writes).toBeGreaterThan(-1);
    expect(motion).toBeGreaterThan(-1);
    expect(ask).toBeGreaterThan(writes);
    expect(ask).toBeGreaterThan(motion);
  });

  it('writes the orbit\'s damping for each frame\'s length, ahead of the controls\' update (T39)', () => {
    // The rate is `orbitDampingForDelta` (camera-physics); what only this
    // file can show is that the frame loop writes it, before drei's update,
    // and that no fixed per-frame factor is left on the controls.
    const physics = APP_SOURCE.slice(
      APP_SOURCE.indexOf('function OrbitPhysics('),
      APP_SOURCE.indexOf('function CameraMotionSentinel('),
    );
    expect(physics).toContain(
      'controls.dampingFactor = orbitDampingForDelta(ORBIT_DAMPING_PER_60HZ_FRAME, delta);',
    );
    expect(physics).toContain('}, ORBIT_PHYSICS_FRAME_PRIORITY);');
    expect(APP_SOURCE).toMatch(/<OrbitPhysics\s+controlsRef=\{orbitControlsRef\}/);
    const controls = APP_SOURCE.match(/<OrbitControls\n[\s\S]*?\/>/)?.[0] ?? '';
    expect(controls).toContain('enableDamping={!reducedMotion}');
    expect(controls).not.toContain('dampingFactor=');
  });

  it('catches the glide on a press on the stage before the controls hear it, and keeps the catch out of the gesture (T40)', () => {
    // The catch and the guard are tested against the real controls in
    // camera-physics; what only this file can show is where they run.
    const press = APP_SOURCE.match(/const notePress = \(event: PointerEvent\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(press).toMatch(
      /if \(controls && pressCatchesGlide\(\s*event\.target === cellGalaxyCanvasRef\.current,\s*gesture\.active,\s*controls\.enabled,\s*\)\) \{?\s*catchOrbitGlide\(controls, gesture\);/,
    );
    expect(press.indexOf('catchOrbitGlide(')).toBeLessThan(press.indexOf('noteOrbitPointerDown('));
    expect(APP_SOURCE).toContain("window.addEventListener('pointerdown', notePress, true);");
    const change = APP_SOURCE.match(/const changeOrbitInteraction = useCallback\(\(\) => \{[\s\S]*?\n  \}, \[\]\);/)?.[0] ?? '';
    const guard = change.indexOf('if (gesture.catching) return;');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(change.indexOf('noteOrbitCameraChange(gesture);'));
  });

  it('hears the wheel above the canvas and the rails, takes only the stage\'s, and eases the camera after it (T41, U-41)', () => {
    // The stepper and the predicate are tested in camera-physics; what only
    // this file can show is the wiring: one window listener in capture that
    // may cancel the wheel, the gesture state hearing start / change / end
    // as it did, the frame loop easing, and a press letting the dolly go.
    const wheel = APP_SOURCE.match(/const noteWheel = \(event: WheelEvent\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(wheel).toContain('if (!stageTakesWheel(event.target, cellGalaxyCanvasRef.current)) return;');
    expect(wheel.indexOf('event.preventDefault();')).toBeGreaterThan(wheel.indexOf('stageTakesWheel('));
    expect(wheel).toContain('event.stopPropagation();');
    expect(wheel).toContain('const from = wheelDollyRef.current ?? controls.getDistance();');
    expect(wheel).toContain('wheelDollyTarget(from, event.deltaY, controls.minDistance, controls.maxDistance)');
    const start = wheel.indexOf("controls.dispatchEvent({ type: 'start', target: controls });");
    const change = wheel.indexOf("controls.dispatchEvent({ type: 'change', target: controls });");
    const end = wheel.indexOf("controls.dispatchEvent({ type: 'end', target: controls });");
    expect(start).toBeGreaterThan(-1);
    expect(change).toBeGreaterThan(start);
    expect(end).toBeGreaterThan(change);
    expect(APP_SOURCE).toContain("window.addEventListener('wheel', noteWheel, { capture: true, passive: false });");
    const physics = APP_SOURCE.slice(
      APP_SOURCE.indexOf('function OrbitPhysics('),
      APP_SOURCE.indexOf('function CameraMotionSentinel('),
    );
    expect(physics).toContain('stepDollyDistance(camera.position.distanceTo(controls.target), goal, delta, reducedMotion)');
    expect(physics).toContain('dollyAlong(camera.position, controls.target, next);');
    expect(APP_SOURCE).toMatch(/<OrbitPhysics[^>]*reducedMotion=\{reducedMotion\}/);
    const press = APP_SOURCE.match(/const notePress = \(event: PointerEvent\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(press).toContain('wheelDollyRef.current = null;');
    // The hover re-ask (T6) keeps its two edges, and the sentinel asks once
    // more on the frame the dolly lands (`wheelDollyLandingResync`).
    const sentinel = APP_SOURCE.slice(
      APP_SOURCE.indexOf('function CameraMotionSentinel('),
      APP_SOURCE.indexOf('function BlockWindowSentinel('),
    );
    expect(sentinel).toMatch(
      /wasSuspendedRef\.current = suspended;[\s\S]*const dollying = wheelDollyRef\.current !== null;\s*if \(wheelDollyLandingResync\(\s*wasDollyingRef\.current,\s*dollying,\s*suspended,\s*eventPointerType\(internal\.lastEvent\.current\),\s*\)\) \{\s*events\.update\?\.\(\);\s*\}\s*wasDollyingRef\.current = dollying;/,
    );
    expect(APP_SOURCE.match(/<CameraMotionSentinel[\s\S]*?\/>/)?.[0]).toContain('wheelDollyRef={wheelDollyRef}');
    // Pinch stays the controls': nothing turns their zoom off.
    expect(APP_SOURCE).not.toContain('enableZoom={false}');
    expect(APP_SOURCE).not.toContain('enableZoom = false');
  });

  it('goes HOME on H and on a double-click on empty stage, and gives the camera back to the frame (T42)', () => {
    // The rules (`stageHomeKey`, `stageHomeDoubleClick`, the flight) are
    // tested in camera-physics and CameraFraming; what only this file can
    // show is where the two gestures are heard and what HOME asks for.
    const home = APP_SOURCE.match(/const goHome = useCallback\(\(\) => \{[\s\S]*?\n  \}, \[\]\);/)?.[0] ?? '';
    expect(home).toContain('catchOrbitGlide(controls, orbitGestureRef.current);');
    expect(home).toContain('wheelDollyRef.current = null;');
    expect(home).toContain('noteHome();');
    // The key: bubble, on the window, through the one rule.
    const key = APP_SOURCE.match(/const noteKey = \(event: KeyboardEvent\) => \{[\s\S]*?\n    \};/)?.[0] ?? '';
    expect(key).toContain('if (!stageHomeKey(event)) return;');
    expect(key).toContain('goHome();');
    expect(APP_SOURCE).toContain("window.addEventListener('keydown', noteKey);");
    // The double-click: R3F's miss for a `dblclick`, after the drag guard and
    // before the clicks' own branches, the rail panels read at the event.
    const missed = APP_SOURCE.slice(APP_SOURCE.indexOf('onPointerMissed={(event) => {'), APP_SOURCE.indexOf('</Canvas>'));
    const guard = missed.indexOf('orbitGestureSuppressesPointerAction(');
    const double = missed.indexOf("if (event.type === 'dblclick') {");
    const sheet = missed.indexOf('if (phoneSheetRef.current !== null) {');
    expect(guard).toBeGreaterThan(-1);
    expect(double).toBeGreaterThan(guard);
    expect(sheet).toBeGreaterThan(double);
    expect(missed).toMatch(/stageHomeDoubleClick\(\s*event\.clientX,\s*event\.clientY,\s*lastPressPointerTypeRef\.current,\s*railPanelBoxes\(\),\s*\)\) goHome\(\);\s*return;/);
    // Read once per double-click, never per frame: one call, the one above.
    expect(APP_SOURCE.match(/railPanelBoxes\(\)(?!:)/g)).toHaveLength(1);
    expect(APP_SOURCE).toContain('document.querySelectorAll<HTMLElement>(`[${HUD_RAIL.rail}] [data-hud-panel]`)');
    // HOME ends the route camera's session as a manual act; CameraFraming is
    // told the two apart, and publishes its flight to the sentinel.
    expect(APP_SOURCE.match(/<ConsensusRouteCamera[\s\S]*?\/>/)?.[0])
      .toContain('manualRevision={orbitInteractionRevision + homeRevision}');
    const framing = APP_SOURCE.match(/<CameraFraming[\s\S]*?\/>/)?.[0] ?? '';
    expect(framing).toContain('manualRevision={orbitInteractionRevision}');
    expect(framing).toContain('homeRevision={homeRevision}');
    expect(framing).toContain('flightActiveRef={stageFlightActiveRef}');
    expect(APP_SOURCE.match(/<CameraMotionSentinel[\s\S]*?\/>/)?.[0]).toContain('flightActiveRef={stageFlightActiveRef}');
    expect(APP_SOURCE).toContain('const automation = automationActiveRef.current || flightActiveRef.current;');
  });

  it('keeps motion windows out of the adaptive-quality sample', () => {
    // The sampler reads the sentinel's second verdict — the picking OR
    // widened by the un-moved press — through the same kind of ref replay
    // already uses, and only the sentinel writes it.
    const controller = APP_SOURCE.match(
      /<AdaptiveQualityController[\s\S]*?\/>/,
    )?.[0];
    expect(controller).toBeDefined();
    expect(controller).toContain('hydrationActiveRef={hydrationActiveRef}');
    expect(controller).toContain('motionActiveRef={cameraMotionActiveRef}');
    expect(APP_SOURCE).toContain(
      'motionActiveRef.current = orbitInMotion(gesture) || automation;',
    );
    expect(APP_SOURCE.match(/motionActiveRef\.current =/g)).toHaveLength(1);
  });

  it('keeps Cell detail selection independent from camera automation', () => {
    const cameraWiring = APP_SOURCE.match(
      /<ConsensusRouteCamera[\s\S]*?\/>/,
    )?.[0];

    expect(cameraWiring).toBeDefined();
    expect(cameraWiring).not.toContain('inspectionCellId');
    expect(cameraWiring).not.toContain('causalLens');
    expect(cameraWiring).not.toContain('recordSwitchPending');
    expect(cameraWiring).not.toContain('selectedCell');
    expect(cameraWiring).toContain('recordTraceReadout={memoryTraceReadout}');
  });
});

/** The modules `App.renderCounts.test.tsx` replaces (the canvas, the scene
 *  roots, the HUD, the sockets), installed for the one mount below rather than
 *  hoisted: every other case in this file reads the source and the real
 *  `@cknerv/ui`. */
const HARNESSED = [
  '@react-three/fiber',
  '@react-three/drei',
  '@cknerv/ui',
  '@cknerv/cache',
  '../src/connect',
  '../src/Tweaks',
  '../src/Jukebox',
] as const;

describe('the empty-stage notice', () => {
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    for (const path of HARNESSED) vi.doUnmock(path);
  });

  it('speaks in the GL-loss heading\'s voice, read off the tokens', async () => {
    vi.doMock('@react-three/fiber', async () => (
      await import('./helpers/appHarness')
    ).fiberMock());
    vi.doMock('@react-three/drei', async () => (
      await import('./helpers/appHarness')
    ).dreiMock());
    vi.doMock('@cknerv/ui', async (importOriginal) => (
      await import('./helpers/appHarness')
    ).uiMock(await importOriginal() as Record<string, unknown>));
    vi.doMock('@cknerv/cache', async (importOriginal) => (
      await import('./helpers/appHarness')
    ).cacheMock(await importOriginal() as Record<string, unknown>));
    vi.doMock('../src/connect', async (importOriginal) => (
      await import('./helpers/appHarness')
    ).connectMock(await importOriginal() as Record<string, unknown>));
    vi.doMock('../src/Tweaks', async () => (
      await import('./helpers/appHarness')
    ).tweaksMock());
    vi.doMock('../src/Jukebox', async () => (
      await import('./helpers/appHarness')
    ).jukeboxMock());

    const { act, render } = await import('@testing-library/react');
    const { default: App } = await import('../src/App');
    const { GlContextLostNotice } = await import('../src/StageNotice');
    const harness = await import('./helpers/appHarness');

    // The real App over a stage that holds nothing: the display plane is on
    // (the fixture's budget stands) and stages no member, so the count the
    // notice reads is zero.
    harness.resetHarness();
    harness.seedCaches();
    const props = harness.appProps();
    const display = props.initialCells.display;
    if (display == null) throw new Error('the cells fixture lost its display section');
    render(<App {...props} initialCells={{
      ...props.initialCells,
      cells: [],
      display: { ...display, members: [], residents: [] },
    }} />);
    await act(async () => { await Promise.resolve(); });

    const notice = document.querySelector('[data-empty-stage]') as HTMLElement | null;
    expect(notice, 'no empty-stage notice over an empty stage').not.toBeNull();

    // The other centre-stage system line, as the browser holds it.
    const { container: gl } = render(<GlContextLostNotice />);
    const frame = gl.querySelector('[data-gl-context="lost"]') as HTMLElement;
    const heading = frame.firstElementChild as HTMLElement;

    // One voice: the frame's face and rung, the heading's tracking.
    expect(notice?.style.fontFamily).toBe(frame.style.fontFamily);
    expect(notice?.style.fontSize).toBe(frame.style.fontSize);
    expect(notice?.style.letterSpacing).toBe(heading.style.letterSpacing);

    // …and those are the tokens, not a copy that happens to agree with them:
    // the stack serialised the way the browser serialises the token, and the
    // rung the theme names.
    const probe = document.createElement('div');
    probe.style.fontFamily = HUD_FONTS.mono;
    expect(notice?.style.fontFamily).toBe(probe.style.fontFamily);
    expect(notice?.style.fontSize).toBe(`${HUD_TYPE.label}px`);
  });
});
