import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, Ref } from 'react';
import type { EnrichmentSourceStatus } from '@cknerv/types';
import { useControls } from 'leva';
import {
  QUALITY_MODE_CONTROL,
  setQualityMode,
  useQualityRuntime,
  type QualityMode,
} from '../../tweaks/qualityPresets';
import {
  CELL_DISPLAY_MAX,
  cellDisplayLimitToSliderValue,
  cellDisplaySliderMaximum,
  cellDisplaySliderValueToLimit,
  normalizeCellDisplayCapacity,
  resolveCellDisplayLimit,
  setCellDisplayLimit,
  setCellDisplayMode,
  useCellDisplayRuntime,
} from '../../tweaks/cellDisplay';
import { useCoarsePointer } from '../../hooks/useCoarsePointer';
import { presenceMounted, presenceStyle, usePresence } from '../../hooks/usePresence';
import { BrandMark } from '../BrandMark';
import {
  HUD_COLORS,
  HUD_CONTROL_FILTER_TRANSITION,
  HUD_FONTS,
  HUD_MOTION,
  HUD_TYPE,
  rgba,
  SCROLL_GAUGE,
  TOUCH_TARGET_MIN_PX,
  viewportMinusSafeArea,
} from './hudTheme';
import { barFillStyle, DiamondMark, DirectionMark, FADING_WASH_HOST, FadingWash, PanelGridMark, PLATE_CUT_CLIP, titleWhenClipped } from './primitives';
import { useReducedMotion } from './useReducedMotion';
import { ScrollGauge, useScrollGauge } from './ScrollGauge';
import {
  setStageCellsDisclosed,
  stageCellsControlStands,
  useStageCellsDisclosed,
} from './stageCellsDisclosure';
import { POPULATION_SCOPE } from './cellPopulation.presentation';
import { menuPlacement, readSafeAreaInsets, type MenuPlacement } from './menuPlacement';

export type BuildInfo = { version: string; href: string };
export type HudPanelControl = {
  id: string;
  code: string;
  label: string;
  visible: boolean;
  /** Where this panel sits out of the box. The control paints "you diverged"
   *  from the roster it is handed rather than from a count, so the HUD's own
   *  default table is the one authority on what the default IS. */
  defaultVisible: boolean;
};

/** What the strip is tall in each of its layouts, and the one table the boot
 *  band in `ui-app/index.html` restates so the band stands where the strip
 *  will (`boot-shell.test.ts` holds that pact).
 *
 *  Which layout the strip is IN is not decided here and is no longer decided
 *  by a screen size: the overlay measures the wide row against the room it has
 *  and folds to `compact` when one row would not fit
 *  (`useStatusStripFold.ts`). The phone's bar is not a fit at all: it is the
 *  phone layout class's (`hudLayoutClass.ts`), one 44 px row — the brand, the
 *  source's word and lag, and MENU, which holds everything else the wide row
 *  carries. It replaced a three-row `mobile` strip (59 px, 88 with its context
 *  row) that held every control in the bar and stood the rails under it. */
export const STATUS_STRIP_HEIGHTS = {
  wide: 36,
  compact: 64,
  phone: 44,
} as const;

/** The strip's rail, and it has a rung of its own for exactly the reason its
 *  RULE does (`hudTheme.ts`, the alpha ladder): these hairlines are cyan on
 *  the instrument's own chrome, and a panel's are its accent. Measured against
 *  the near-black both are painted on, cyan at 0.14 lands where an accent
 *  lands at the overlay's 0.34 row rail — so snapping the strip to the panel
 *  rung would not tidy the strip, it would draw a cyan bar between every
 *  module. */
const STRIP_RAIL_ALPHA = 0.14;

const NAV_MODULE_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  height: 24,
  boxSizing: 'border-box',
  borderLeft: `1px solid ${rgba(HUD_COLORS.cyanWire, STRIP_RAIL_ALPHA)}`,
  background: `linear-gradient(90deg,${rgba(HUD_COLORS.cyanWire, 0.035)},transparent 78%)`,
};

/** The PANELS menu's own measure. */
const PANEL_MENU_WIDTH_PX = 244;

// Build identity sits on the same angular rail as the other HUD modules and
// shows the full package version and commit hash.
/** `named`: the BUILD label always stands. A bar on a narrow page drops it
 *  (`.cknerv-build-label`, `hudTheme.ts`) for want of room; MENU has the room,
 *  and a version with no name beside it is a string of digits. */
function BuildChip({ build, compact = false, named = false, reach = 'bar' }: {
  build: BuildInfo;
  compact?: boolean;
  named?: boolean;
  /** `hand`: MENU on a phone, where nothing reads under the plates' floor
   *  (`HUD_TYPE.section`, D-11) — the bar's own chip keeps its rungs. */
  reach?: 'bar' | 'hand';
}) {
  const hand = reach === 'hand';
  const [hot, setHot] = useState(false);
  return (
    <a
      href={build.href}
      target="_blank"
      rel="noreferrer"
      aria-label={build.version}
      title={build.version}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      // Hover belongs to a pointer that hovers, as on `PlateFact`: a finger's
      // tap enters and never leaves, and the chip stood lit after it until
      // something else was touched.
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHot(true); }}
      onPointerLeave={() => setHot(false)}
      className="cknerv-touch-target"
      data-build-chip
      style={{
        ...NAV_MODULE_STYLE,
        ...FADING_WASH_HOST,
        gap: 5,
        height: 22,
        padding: compact ? '0 6px' : '0 8px',
        borderLeftColor: rgba(HUD_COLORS.orange, hot ? 0.56 : 0.24),
        borderBottom: `1px solid ${rgba(HUD_COLORS.orange, hot ? 0.34 : 0.1)}`,
        background: 'transparent',
        boxShadow: hot ? `inset 0 -1px 8px ${rgba(HUD_COLORS.orange, 0.1)}` : 'none',
        fontFamily: HUD_FONTS.mono, fontSize: hand ? HUD_TYPE.section : HUD_TYPE.label, letterSpacing: 0.6, lineHeight: 1,
        textDecoration: 'none', pointerEvents: 'auto',
        transition: `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      }}
    >
      <span className={named ? undefined : 'cknerv-build-label'} style={{ color: HUD_COLORS.dim, fontSize: hand ? HUD_TYPE.section : HUD_TYPE.micro, letterSpacing: 0.9 }}>BUILD</span>
      <span style={{ color: hot ? HUD_COLORS.orange : HUD_COLORS.ink, whiteSpace: 'nowrap', textShadow: hot ? `0 0 6px ${rgba(HUD_COLORS.orange, 0.5)}` : 'none', transition: `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, text-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}` }}>{build.version}</span>
      {/* The rail's orange wash, standing; its weight moves (`FadingWash`). */}
      <FadingWash paint={`linear-gradient(90deg,${HUD_COLORS.orange},transparent)`} opacity={hot ? 0.09 : 0.035} />
    </a>
  );
}

function PanelVisibilityControl({ panels, onChange, compact = false, menuOffset = 34 }: {
  panels: readonly HudPanelControl[];
  onChange: (id: string, visible: boolean) => void;
  compact?: boolean;
  menuOffset?: number;
}) {
  const [open, setOpen] = useState(false);
  // The menu arrives in place on `reveal` and leaves on `flip` (C-6): it is
  // held in the document for its fade, inert, after the toggle says closed.
  const presence = usePresence(open, HUD_MOTION.flip);
  const menuShown = presenceMounted(presence);
  const rootRef = useRef<HTMLDivElement>(null);
  // The menu scrolls only where the room below the toggle cannot hold it, and
  // there it wears the one scroll gauge (R6) — on a box laid over the menu's
  // own, because the menu IS the scroller and its placement is pinned to it.
  const menuRef = useRef<HTMLDivElement>(null);
  const menuGaugeRef = useRef<HTMLSpanElement>(null);
  useScrollGauge(menuRef, { viewportRef: menuGaugeRef });
  const visibleCount = panels.filter((panel) => panel.visible).length;
  // A UI preference is not a health reading, so this control speaks the
  // active-config language AUTO/MAN already uses: cyan = sitting at the
  // default, orange = you have diverged from it. Caution yellow used to sit in
  // the middle and made a personal choice look like the chain was in trouble.
  //
  // ⚠️ AND "DEFAULT" IS NOT "ALL". The test used to be `visibleCount ===
  // panels.length`, which is a different sentence — and a false one, because
  // two of the seven modules are dev instruments that ship OFF. Out of the box
  // the HUD reads 5/7, so the first control after the wordmark said YOU
  // DIVERGED on every fresh load, in chrome orange, beside a BUILD chip whose
  // rail is also orange: the whole left cluster announced a change nobody had
  // made (report A, A-2). Divergence is now measured against where each panel
  // SITS by default, so hiding a panel that ships hidden is not a change and
  // showing one that ships shown is not either.
  const color = panels.some((panel) => panel.visible !== panel.defaultVisible)
    ? HUD_COLORS.orange
    : HUD_COLORS.cyanWire;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // ESCAPE CLOSES THE INNERMOST THING, and while this menu is open it IS the
    // innermost thing — a dropdown lives between two clicks and is the most
    // transient object in the HUD. So it claims the key in CAPTURE and marks
    // the event handled; the inspection card's dismissal listens in bubble and
    // stands down on `defaultPrevented` (`sceneInspection.tsx`). Both listen on
    // `document`, so phase is the only thing that can rank them — registration
    // order would rank them by which happened to open first.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
    };
    // …and a press outside it is heard in CAPTURE too. In bubble it never
    // arrived from the controls that matter most: QUALITY, STAGE CELLS, BUILD,
    // a DAO figure and a card's × each stop their press's propagation, and
    // React stops the native event at its root with it — so the menu stayed
    // open over the next thing pressed (M-3, measured: still open after a
    // click on QUALITY). Capture hears the press first and closes the menu
    // through its presence; the press goes on to do what it was for.
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [open]);

  // ——— THE MENU STANDS WHERE ALL OF IT IS ON THE SCREEN ———
  //
  // Placed from the toggle's box and the room the page has (`menuPlacement.ts`
  // argues the rule). Measured in a LAYOUT effect, so the first frame anyone
  // sees is already the placed one, and again when the viewport turns while
  // the menu is open. Until the first measurement it hangs where it always
  // did, which is where it lands on every page it already fitted.
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const root = rootRef.current;
      if (!root || typeof window === 'undefined') return;
      const next = menuPlacement(
        root.getBoundingClientRect(),
        PANEL_MENU_WIDTH_PX,
        { width: window.innerWidth, height: window.innerHeight },
        readSafeAreaInsets(document),
        menuOffset,
      );
      setPlacement((current) => (
        current && current.left === next.left && current.maxHeight === next.maxHeight
          ? current
          : next
      ));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, menuOffset]);

  return (
    <div
      ref={rootRef}
      data-panel-visibility-control
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        pointerEvents: 'auto',
      }}
    >
      <button
        type="button"
        className="cknerv-hud-control-button cknerv-touch-target"
        aria-label={`Configure HUD panels, ${visibleCount} of ${panels.length} visible`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-panel-visibility-toggle
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        style={{
          appearance: 'none',
          ...NAV_MODULE_STYLE,
          display: 'inline-flex',
          alignItems: 'center',
          gap: compact ? 4 : 5,
          height: 22,
          padding: compact ? '0 5px' : '0 7px',
          borderTop: 0,
          borderRight: 0,
          borderLeft: `1px solid ${rgba(color, STRIP_RAIL_ALPHA)}`,
          borderBottom: `1px solid ${rgba(color, 0.12)}`,
          background: `linear-gradient(90deg,${rgba(color, 0.055)},transparent)`,
          color,
          // The `font:` shorthand is how the top bar's controls carry a line
          // height with their size; the px values inside it are on the same
          // scale as every `fontSize:` prop and `hudDiscipline.test.ts` parses
          // them the same way.
          font: `400 ${compact ? HUD_TYPE.nav : HUD_TYPE.tech}px/20px ${HUD_FONTS.mono}`,
          letterSpacing: compact ? 0.35 : 0.6,
          textShadow: `0 0 6px ${rgba(color, 0.38)}`,
          cursor: 'pointer',
        }}
      >
        {/* Both marks are drawn rather than typed, and both are decoration
            twice over: the button carries its own `aria-label` and an
            `aria-expanded`, so the icon and the caret say nothing the
            accessibility tree does not already have. They used to be `▦` and
            `▲`/`▼` — three characters no face in `src/fonts` carries, on the
            one control in the top bar that is pure chrome. */}
        <PanelGridMark size={HUD_TYPE.label} />
        <span className="cknerv-panel-toggle-label">PANELS</span>
        <span>{visibleCount}/{panels.length}</span>
        <DirectionMark direction={open ? 'up' : 'down'} color={HUD_COLORS.dim} size={4.5} />
      </button>
      {menuShown ? (
        <div
          role="menu"
          aria-label="HUD panels"
          aria-hidden={open ? undefined : true}
          data-panel-visibility-menu
          data-presence={presence}
          onPointerDown={(event) => event.stopPropagation()}
          style={{
            position: 'absolute',
            zIndex: 60,
            top: menuOffset,
            left: placement?.left ?? 0,
            width: PANEL_MENU_WIDTH_PX,
            maxWidth: viewportMinusSafeArea('width', 16),
            boxSizing: 'border-box',
            padding: '7px 8px 8px',
            border: `1px solid ${rgba(HUD_COLORS.orange, 0.34)}`,
            // OPAQUE. The menu drops over CKB·01, and at 96 % the tip's 22 px
            // hero numeral ghosted through its first row — measured L* 33
            // under the row against 10 over the ground (M-2). A menu is read
            // in the moment it is open; nothing under it is.
            background: HUD_COLORS.stageGround,
            boxShadow: `0 8px 28px ${rgba(HUD_COLORS.ground, 0.72)}, 0 0 18px ${rgba(HUD_COLORS.orange, 0.08)}`,
            // THE FLOATING CUT, not two brackets. `primitives.tsx` states the
            // shape grammar in four forms and this menu was wearing the wrong
            // one: brackets say "bolted to the frame, present the whole
            // session", and a dropdown is the most transient object in the
            // HUD — it exists between two clicks. It was not even the docked
            // form as the house draws it (10 px at opacity 1 and offset −1
            // against `HudPanel`'s 11 at 0.8), which is what a hand-cut copy
            // of a shape always becomes (report A, A-11).
            clipPath: PLATE_CUT_CLIP,
            fontFamily: HUD_FONTS.mono,
            // What the room below the toggle cannot hold scrolls; nothing
            // scrolls sideways (`menuPlacement.ts`).
            maxHeight: placement?.maxHeight,
            overflowX: 'hidden',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            ...presenceStyle(presence),
          }}
          ref={menuRef}
          className={SCROLL_GAUGE.scroller}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              margin: '0 3px 5px',
              color: HUD_COLORS.orange,
              fontSize: HUD_TYPE.nav,
              letterSpacing: 1.4,
            }}
          >
            PANEL DISPLAY
            <span style={{ marginLeft: 'auto', color: HUD_COLORS.dim, letterSpacing: 0.6 }}>
              {visibleCount}/{panels.length} ACTIVE
            </span>
          </div>
          {panels.map((panel) => {
            const panelColor = panel.visible ? HUD_COLORS.cyanWire : HUD_COLORS.dim;
            return (
              <button
                key={panel.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={panel.visible}
                aria-label={`${panel.label} panel`}
                data-panel-control={panel.id}
                className="cknerv-hud-control-button"
                onClick={(event) => {
                  event.stopPropagation();
                  onChange(panel.id, !panel.visible);
                }}
                style={{
                  appearance: 'none',
                  display: 'grid',
                  gridTemplateColumns: '58px minmax(0,1fr) auto',
                  alignItems: 'center',
                  width: '100%',
                  // The dropdown exists between two taps and is placed over
                  // the scene, so unlike the bar's own controls this row can
                  // simply BE the size a hand needs.
                  height: TOUCH_TARGET_MIN_PX,
                  padding: '0 5px',
                  border: 0,
                  borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.08)}`,
                  background: panel.visible ? rgba(HUD_COLORS.cyanWire, 0.035) : 'transparent',
                  color: panelColor,
                  font: `400 ${HUD_TYPE.tech}px/1 ${HUD_FONTS.mono}`,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span style={{ color: panel.visible ? panelColor : HUD_COLORS.dim, letterSpacing: 0.6 }}>
                  {panel.code}
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: 0.9 }}>
                  {panel.label}
                </span>
                <span
                  style={{
                    // ON is a switch position, not a healthy chain — cyan, the
                    // house color for "this setting is active". OFF stays dim.
                    color: panel.visible ? HUD_COLORS.cyanWire : HUD_COLORS.dim,
                    fontSize: HUD_TYPE.micro,
                    letterSpacing: 0.6,
                  }}
                >
                  {panel.visible ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
          {/* THE KEYS, WHERE THE PANELS ARE.
              Four keys do something in this application, and the first three
              were named nowhere on screen (report E, E-14): Escape closes, H
              flies the camera home to the fitted view and gives it back to the
              frame (T42, D-3 — a double-click on empty stage does the same), a
              backtick opens the dev tweaks, and the arrows walk the memory
              route's hops. A discoverable shortcut is one you can find without
              being told, and this menu is where a reader already comes to ask
              what the instrument can do. Set in `dim` under a rule, because it
              is a legend rather than a control — nothing here is clickable. */}
          <div
            data-panel-menu-keys
            style={{
              display: 'flex',
              gap: 9,
              margin: '6px 3px 0',
              paddingTop: 5,
              borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.16)}`,
              color: HUD_COLORS.dim,
              fontSize: HUD_TYPE.micro,
              letterSpacing: 0.6,
            }}
          >
            <span>KEYS</span>
            <span style={{ marginLeft: 'auto' }}>ESC CLOSE · H HOME · ` TWEAKS · ← → HOPS</span>
          </div>
        </div>
      ) : null}
      {menuShown ? (
        // The gauge's box: the menu's own placement and, for its height, the
        // cap the menu scrolls under — a menu shorter than its cap does not
        // scroll and shows none of the gauge, and one that scrolls is exactly
        // that tall.
        <span
          ref={menuGaugeRef}
          aria-hidden="true"
          data-scroll-gauge-viewport="true"
          data-panel-visibility-menu-gauge
          style={{
            position: 'absolute',
            zIndex: 61,
            top: menuOffset,
            left: placement?.left ?? 0,
            width: PANEL_MENU_WIDTH_PX,
            maxWidth: viewportMinusSafeArea('width', 16),
            height: placement?.maxHeight,
            boxSizing: 'border-box',
            pointerEvents: 'none',
            [SCROLL_GAUGE.accent]: HUD_COLORS.orange,
            ...presenceStyle(presence),
          } as CSSProperties}
        >
          <ScrollGauge />
        </span>
      ) : null}
    </div>
  );
}

// ——— THE PHONE'S MENU ————————————————————————————————————————————————————
//
// A phone's bar is one 44 px row, and 393 px of it holds the brand, one status
// word and one button (the plan's D-3). Everything else the wide row carries —
// the quality rail, the STAGE CELLS cap once it stands, the ckbadger chip and
// its link, the product's link, the build — stands behind MENU, with the three
// modules no module tab stands for: SND·06, STAGE·07 and GL·08.
//
// MENU is not a dropdown: it opens in the phone's one sheet slot, the same
// host the five tabs use (`PanelSheet`), so opening it closes whatever the slot
// held. The bar's button only says MENU is open and asks for it; the CONTENT is
// its own component (`PhoneMenuContent`), rendered by that host.

/** What MENU holds, and what a host hands it — the same values the strip is
 *  handed, less the layout. */
export interface PhoneMenuContentProps {
  build?: BuildInfo;
  /** Records available to the visual layer, for STAGE CELLS. */
  cellCount?: number;
  cellCapacity?: number;
  enrichmentSource?: EnrichmentSourceStatus;
  /** The product's own controls (the app's WEB5.INFO link). */
  actions?: ReactNode;
  panelControls?: readonly HudPanelControl[];
  /** Open one of the instruments MENU lists in the sheet slot (O-9): a row
   *  that opens, not a switch — a phone never writes the desktop's panel
   *  visibility. */
  onOpenInstrument?: (id: string) => void;
}

/** The instruments MENU OPENS in the slot, in module order: the three no
 *  module tab stands for. */
const PHONE_MENU_OPEN_IDS: readonly string[] = ['sound', 'stage', 'render'];

/** One row of the menu: a hand's height, and the section rule between rows —
 *  the menu stands on `stageGround` at 0.96, where the strip's 0.07 would be
 *  no line at all. */
const PHONE_MENU_ROW_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  minHeight: TOUCH_TARGET_MIN_PX,
  padding: '0 4px',
  borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.16)}`,
};
const PHONE_MENU_FIRST_ROW_STYLE: CSSProperties = { ...PHONE_MENU_ROW_STYLE, borderTop: 0 };

/** A module row: code, name, and the word that says what a press does. */
const PHONE_MENU_MODULE_ROW_STYLE: CSSProperties = {
  appearance: 'none',
  display: 'grid',
  gridTemplateColumns: '72px minmax(0,1fr) auto',
  alignItems: 'center',
  width: '100%',
  height: TOUCH_TARGET_MIN_PX,
  padding: '0 12px',
  border: 0,
  borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.16)}`,
  background: 'transparent',
  color: HUD_COLORS.dim,
  fontFamily: HUD_FONTS.mono,
  fontSize: HUD_TYPE.section,
  lineHeight: 1,
  textAlign: 'left',
  cursor: 'pointer',
};

function PhoneMenuModuleRow({ panel, word }: { panel: HudPanelControl; word: string }) {
  return (
    <>
      <span style={{ letterSpacing: 0.6 }}>{panel.code}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: 0.9 }}>
        {panel.label}
      </span>
      <span style={{ letterSpacing: 0.6 }}>{word}</span>
    </>
  );
}

/**
 * EVERYTHING THE PHONE'S BAR DOES NOT CARRY, in one column of rows a hand can
 * press: QUALITY with 44 px tiers, STAGE CELLS while it stands, the ckbadger
 * chip beside the product's link, BUILD, and the SND·06 / STAGE·07 / GL·08
 * rows. Every control in it is the strip's own — the same stores, the same
 * disclosure — so a tier chosen here is the tier the desktop bar shows.
 */
export function PhoneMenuContent({
  build,
  cellCount,
  cellCapacity,
  enrichmentSource,
  actions,
  panelControls,
  onOpenInstrument,
}: PhoneMenuContentProps) {
  const stageCellsStands = stageCellsControlStands(
    useStageCellsDisclosed(),
    useCellDisplayRuntime().mode,
  );
  const modules = (panelControls ?? []).filter((panel) => PHONE_MENU_OPEN_IDS.includes(panel.id));
  return (
    <div data-phone-menu-content style={{ display: 'flex', flexDirection: 'column' }}>
      <div data-phone-menu-row="quality" style={PHONE_MENU_FIRST_ROW_STYLE}>
        <RenderQualityControl reach="hand" />
      </div>
      {stageCellsStands ? (
        <div data-phone-menu-row="stage-cells" style={PHONE_MENU_ROW_STYLE}>
          <CellDisplayControl availableCells={cellCount} capacity={cellCapacity} named reach="hand" />
        </div>
      ) : null}
      {enrichmentSource || actions ? (
        <div data-phone-menu-row="source" style={PHONE_MENU_ROW_STYLE}>
          {enrichmentSource ? <EnrichmentChip source={enrichmentSource} reach="hand" /> : null}
          {actions ? (
            <div
              data-status-actions
              style={{
                ...NAV_MODULE_STYLE,
                padding: '0 9px',
                fontFamily: HUD_FONTS.mono,
                fontSize: HUD_TYPE.section,
                letterSpacing: 0.6,
                whiteSpace: 'nowrap',
                pointerEvents: 'auto',
              }}
            >
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {build ? (
        <div data-phone-menu-row="build" style={PHONE_MENU_ROW_STYLE}>
          <BuildChip build={build} named reach="hand" />
        </div>
      ) : null}
      {onOpenInstrument ? modules.map((panel) => (
        <button
          key={panel.id}
          type="button"
          role="menuitem"
          aria-label={`Open ${panel.label}`}
          data-phone-menu-open={panel.id}
          className="cknerv-hud-control-button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenInstrument(panel.id);
          }}
          style={PHONE_MENU_MODULE_ROW_STYLE}
        >
          <PhoneMenuModuleRow panel={panel} word="OPEN" />
        </button>
      )) : null}
    </div>
  );
}

/** MENU: the bar's one control. It says whether MENU is the open sheet and
 *  asks for it; the sheet is the host's (`PanelSheet`). */
function PhoneMenuControl({ open, onPress }: {
  open: boolean;
  onPress?: () => void;
}) {
  return (
    <div
      data-phone-menu-control
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        alignSelf: 'stretch',
        flexShrink: 0,
        pointerEvents: 'auto',
      }}
    >
      <button
        type="button"
        className="cknerv-hud-control-button"
        aria-label="Menu: quality, data source, build and module switches"
        aria-haspopup="menu"
        aria-expanded={open}
        data-phone-menu-toggle
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onPress?.();
        }}
        style={{
          appearance: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          height: TOUCH_TARGET_MIN_PX,
          minWidth: TOUCH_TARGET_MIN_PX,
          padding: '0 12px',
          border: 0,
          borderLeft: `1px solid ${rgba(HUD_COLORS.cyanWire, STRIP_RAIL_ALPHA)}`,
          background: open ? rgba(HUD_COLORS.cyanWire, 0.09) : 'transparent',
          color: HUD_COLORS.cyanWire,
          fontFamily: HUD_FONTS.mono,
          fontSize: HUD_TYPE.section,
          lineHeight: 1,
          letterSpacing: 1.6,
          textShadow: `0 0 6px ${rgba(HUD_COLORS.cyanWire, 0.38)}`,
          cursor: 'pointer',
        }}
      >
        <PanelGridMark size={HUD_TYPE.title} />
        <span>MENU</span>
      </button>
    </div>
  );
}

const ENRICHMENT_COLOR: Record<EnrichmentSourceStatus['status'], string> = {
  disabled: HUD_COLORS.dim,
  connecting: HUD_COLORS.cyanWire,
  syncing: HUD_COLORS.cyanWire,
  ready: HUD_COLORS.nominal,
  stale: HUD_COLORS.caution,
  incompatible: HUD_COLORS.danger,
  error: HUD_COLORS.danger,
};

/**
 * WHY the index is unwell, printed where it says that it is (B-1, T34d).
 *
 * The bar said `CKBADGER ERROR` or `INCOMPATIBLE` and kept the cause — "could
 * not connect to ckbadger", "block 21,224,300 hash differs between CKB and
 * ckbadger", "ckbadger is 30 blocks behind CKB" — in a native tooltip, which
 * on touch is nowhere. The stream's faults already name their cause on a
 * designed surface (`StreamHealthBanner.tsx`: "naming a cause you know is
 * worth more than naming its effect"); the index's now does too, in the chip,
 * in `dim`, cut to a measure. Only for the three states that are faults: a
 * source connecting or syncing is on its way, and its sentence is not news.
 * Pure: the source in, the words to print (the HUD's case) or nothing out.
 */
export function enrichmentFaultCause(source: EnrichmentSourceStatus): string | null {
  if (source.status !== 'error' && source.status !== 'incompatible' && source.status !== 'stale') return null;
  const message = source.message?.trim();
  return message ? message.toUpperCase() : null;
}

/** How much of the bar a cause may take before it is cut (and its whole self
 *  is a title, `titleWhenClipped`): the bar's spare room is in its spacer. */
export const ENRICHMENT_CAUSE_MEASURE = '40ch';

function EnrichmentChip({ source, compact = false, reach = 'bar' }: {
  source: EnrichmentSourceStatus;
  compact?: boolean;
  /** `hand`: MENU on a phone — the plates' type floor, and a link a finger
   *  can take whole (44 px wide as well as tall). */
  reach?: 'bar' | 'hand';
}) {
  const hand = reach === 'hand';
  const color = ENRICHMENT_COLOR[source.status];
  // ⚠️ `LAG n`, NOT `n↓`. `CKBADGER READY 0↓` reads as "zero, down" — an arrow
  // is a DIRECTION mark in this HUD (`DirectionMark`, the flow rows, the
  // deltas) and it was standing in for a noun (report A, A-13). The word costs
  // three characters and the tooltip stops being the only place the reading is
  // named. Zero is printed rather than hidden: a source at the tip saying so is
  // the reading, and a chip that only speaks when it is behind would make the
  // absence of a number the good news.
  const lag = source.lag_blocks == null ? '' : ` · LAG ${source.lag_blocks}`;
  const cause = enrichmentFaultCause(source);
  return (
    <span
      data-enrichment-chip
      data-enrichment-status={source.status}
      aria-label={`${source.source} ${source.status}${lag}${cause ? ` · ${cause.toLowerCase()}` : ''}`}
      // A cause the chip prints is not said again in a tooltip.
      title={cause ? undefined : source.message ?? `Enhanced context from ${source.source}`}
      style={{
        ...NAV_MODULE_STYLE,
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? 4 : 5,
        height: 24,
        padding: compact ? '0 7px' : '0 9px',
        borderLeftColor: rgba(color, 0.25),
        fontFamily: HUD_FONTS.mono,
        fontSize: hand ? HUD_TYPE.section : HUD_TYPE.tech,
        letterSpacing: 0.6,
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 4, height: 4, borderRadius: '50%', background: color, boxShadow: `0 0 5px ${color}` }} />
      {source.source === 'ckbadger' ? (
        <a
          className="cknerv-hud-link cknerv-touch-target"
          href="https://ckbadger.web5.info/"
          target="_blank"
          rel="noopener noreferrer"
          title="Open ckbadger.web5.info in a new tab"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            height: '100%',
            pointerEvents: 'auto',
            ...(hand ? { justifyContent: 'center', minWidth: TOUCH_TARGET_MIN_PX } : null),
          }}
        >
          CKBADGER
        </a>
      ) : (
        <span style={{ color: HUD_COLORS.dim }}>{source.source.toUpperCase()}</span>
      )}
      <span style={{ color, textShadow: `0 0 6px ${rgba(color, 0.34)}` }}>{source.status.toUpperCase()}{lag}</span>
      {cause ? <span aria-hidden="true" style={{ color: HUD_COLORS.dim }}>·</span> : null}
      {cause ? (
        <span
          data-enrichment-cause
          {...titleWhenClipped(cause)}
          style={{ minWidth: 0, maxWidth: ENRICHMENT_CAUSE_MEASURE, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: HUD_COLORS.dim }}
        >
          {cause}
        </span>
      ) : null}
    </span>
  );
}

/** The phone bar's one status reading: the source, its word and its lag — the
 *  chip's reading without the chip. The link it carries on a wide row lives
 *  in MENU on a phone, beside the product's own; a 44 px bar has room for the
 *  word and no room for a control nobody can tell from the word. */
function PhoneSourceWord({ source }: { source: EnrichmentSourceStatus }) {
  const color = ENRICHMENT_COLOR[source.status];
  const lag = source.lag_blocks == null ? '' : ` · LAG ${source.lag_blocks}`;
  // The fault's cause after its word (T34d), the same ellipsis cutting it
  // where the bar runs out: on a phone a tooltip is nowhere at all.
  //
  // ⚠️ AND THE ELLIPSIS IS THE INK OF WHAT IT CUTS (U-43). The browser draws
  // the `…` in its clipping box's colour, so one box in the status hue cut a
  // dim cause with a red `…` — a fragment of alarm hung off the quiet half.
  // While a cause is printed the word and the cause clip in boxes of their
  // own: the cause, dim, gives way first and to nothing; the word never
  // shrinks before it, and only where the bar is narrower than the word
  // itself (a 320-px phone and `INCOMPATIBLE · LAG 0`) is it cut, in its own
  // hue. Still one ellipsis on the bar. A word with no cause is the box it
  // always was.
  const cause = enrichmentFaultCause(source);
  return (
    <span
      data-phone-enrichment
      data-enrichment-status={source.status}
      aria-label={`${source.source} ${source.status}${lag}${cause ? ` · ${cause.toLowerCase()}` : ''}`}
      title={cause ? undefined : source.message ?? `Enhanced context from ${source.source}`}
      style={{
        flex: '1 1 auto',
        minWidth: 0,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        fontFamily: HUD_FONTS.mono,
        fontSize: HUD_TYPE.section,
        letterSpacing: 0.9,
        color: HUD_COLORS.dim,
      }}
    >
      <span aria-hidden="true" style={{ flex: '0 0 auto', width: 6, height: 6, borderRadius: '50%', background: color, boxShadow: `0 0 6px ${color}` }} />
      <span style={{ flex: '0 0 auto' }}>{source.source.toUpperCase()}</span>
      {cause ? (
        <span data-phone-enrichment-clip style={{ display: 'flex', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}>
          <span
            data-phone-enrichment-status
            style={{ flex: '0 0 auto', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color }}
          >
            {source.status.toUpperCase()}{lag}
          </span>
          {/* Its own block now, so the space that leads ` · ` would be
              stripped at its line's start: the spaces are kept (`preserve`),
              the line still never wraps (`nowrap` first, then the collapse
              longhand over it). */}
          <span
            data-enrichment-cause
            style={{ flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', whiteSpaceCollapse: 'preserve', color: HUD_COLORS.dim }}
          >
            {` · ${cause}`}
          </span>
        </span>
      ) : (
        <span data-phone-enrichment-clip style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color }}>
          {source.status.toUpperCase()}{lag}
        </span>
      )}
    </span>
  );
}

const QUALITY_MODES = ['auto', 'high', 'med', 'low'] as const satisfies readonly QualityMode[];

/** The QUALITY rail's one diamond, in px: the mark under the chosen tier. */
export const QUALITY_DIAMOND_PX = 4;

/** Where the rail's diamond stands under a tier (C-7): centred on the tier's
 *  box, its foot `lift` px above the tier's foot — the seat it had when it was
 *  drawn inside the button. Measured off the tier the rail is pointing at, in
 *  the rail's own box (the tiers' offset parent). */
export function qualityDiamondSeat(
  tier: { offsetLeft: number; offsetTop: number; offsetWidth: number; offsetHeight: number },
  lift: number,
  size: number = QUALITY_DIAMOND_PX,
): { left: number; top: number } {
  return {
    left: tier.offsetLeft + tier.offsetWidth / 2,
    top: tier.offsetTop + tier.offsetHeight - lift - size,
  };
}

/** The diamond's transitions. A choice made under the hand SLIDES it to the
 *  new tier on `flip` — the ladder's "a caret sliding to the row it belongs
 *  to", the route ledger's caret's own rung — and its ink follows the tier's
 *  on the same flip. A seat that moved because the rail did (a face landing, a
 *  suffix changing width) is not a choice, and lands; so does every seat under
 *  reduced motion, where a travel shows its end. */
export function qualityDiamondTransition(travel: boolean, reducedMotion: boolean): string {
  const ink = `border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;
  return travel && !reducedMotion ? `left ${HUD_MOTION.flip}ms ${HUD_MOTION.enterEase}, ${ink}` : ink;
}

/** What a tier button says about the cap control it is the door to
 *  (`stageCellsDisclosure.ts`). The sentence is written from where the reader
 *  stands: a rail with nothing disclosed offers to bring the control up, and
 *  only the tier already chosen offers to put it away — because it is the only
 *  click that can. A manual cap says so instead of promising a tidy-up it will
 *  not perform. */
function stageCellsNote(active: boolean, stands: boolean, pinned: boolean): string {
  const cells = `${POPULATION_SCOPE.stage} CELLS`;
  if (!stands) return ` · and brings up ${cells}`;
  if (!active) return '';
  return pinned
    ? ` · ${cells} stands while its cap is manual`
    : ` · press again to put ${cells} away`;
}

const CELL_TRACK_TICKS = [0, 50, 100] as const;

function fmtCellCount(count: number): string {
  if (count < 1_000) return String(count);
  const compact = count / 1_000;
  return `${Number.isInteger(compact) ? compact : compact.toFixed(1)}K`;
}

/** Where along the track a pointer landed, as a cap. Reads the element's own
 *  box, so it is correct whatever the track measures in the layout it is in. */
function setCellDisplayFromPointer(element: HTMLInputElement, clientX: number): void {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const maximum = cellDisplaySliderMaximum();
  setCellDisplayLimit(
    cellDisplaySliderValueToLimit(Math.round(ratio * maximum)),
  );
}

function CellDisplayControl({
  availableCells,
  capacity = CELL_DISPLAY_MAX,
  compact = false,
  named = false,
  reach = 'bar',
}: {
  availableCells?: number;
  capacity?: number;
  compact?: boolean;
  /** The STAGE CELLS label always stands — MENU's row has the room a narrow
   *  bar did not (`.cknerv-cell-display-label`, `hudTheme.ts`). */
  named?: boolean;
  /** `hand`: MENU on a phone — the plates' type floor, and AUTO a finger's
   *  width as well as its height. */
  reach?: 'bar' | 'hand';
}) {
  const hand = reach === 'hand';
  const quality = useQualityRuntime();
  const display = useCellDisplayRuntime();
  const asked = useStageCellsDisclosed();
  const coarse = useCoarsePointer();
  const reduced = useReducedMotion();
  // Not in the bar until the quality rail has been used, and never out of it
  // while the cap is manual — `stageCellsDisclosure.ts` argues both halves.
  // Every hook stands ABOVE this line: the control keeps its subscriptions
  // whether or not it is drawing, and one of them is how it finds out the cap
  // has turned manual and it is wanted back.
  //
  // And it comes and goes on the ladder (C-6): disclosed, it lights in place
  // on `reveal`; put away, it fades on `flip` before it gives the row its
  // slack back. A chip standing when the page drew arrives with the page.
  const stands = stageCellsControlStands(asked, display.mode);
  const presence = usePresence(stands, HUD_MOTION.flip);
  if (!presenceMounted(presence)) return null;
  const serverCapacity = Number.isFinite(capacity)
    ? Math.max(0, Math.floor(capacity))
    : CELL_DISPLAY_MAX;
  const automaticCapacity = normalizeCellDisplayCapacity(serverCapacity);
  const limit = resolveCellDisplayLimit(
    display,
    automaticCapacity,
  );
  const sliderMaximum = cellDisplaySliderMaximum();
  const sliderValue = cellDisplayLimitToSliderValue(limit);
  const available = Number.isFinite(availableCells)
    ? Math.max(0, Math.floor(availableCells ?? 0))
    : limit;
  const visible = Math.min(available, limit);
  const progress = sliderMaximum > 0
    ? (sliderValue / sliderMaximum) * 100
    : 100;
  const shownSliderValue = cellDisplayLimitToSliderValue(visible);
  const shownProgress = sliderMaximum > 0
    ? (shownSliderValue / sliderMaximum) * 100
    : 100;
  const headroomProgress = Math.max(0, progress - shownProgress);
  const accent = display.mode === 'auto'
    ? HUD_COLORS.cyanWire
    : HUD_COLORS.orange;
  const modeLabel = display.mode === 'auto' ? 'AUTO' : 'MAN';
  // The lock is the honest half of the reading: after calibration this tier
  // is not a current sample but the page's settled answer.
  const qualityLabel = `${quality.effective.toUpperCase()}${
    quality.locked ? ' (locked)' : ''
  }`;
  const detail = display.mode === 'auto'
    ? `${visible.toLocaleString()} shown · ${available.toLocaleString()} available · adaptive ${qualityLabel} cap ${limit.toLocaleString()} · server retains ${serverCapacity.toLocaleString()}`
    : `${visible.toLocaleString()} shown · ${available.toLocaleString()} available · manual cap ${limit.toLocaleString()}${
      serverCapacity < limit
        ? ` · server currently retains ${serverCapacity.toLocaleString()}`
        : ''
    }`;

  return (
    <div
      role="group"
      aria-label="Cell display count"
      data-cell-display-control
      data-cell-display-mode={display.mode}
      data-cell-display-limit={limit}
      data-cell-display-count={visible}
      data-cell-display-available={available}
      data-cell-display-capacity={CELL_DISPLAY_MAX}
      data-cell-display-source-capacity={serverCapacity}
      data-presence={presence}
      aria-hidden={stands ? undefined : true}
      title={detail}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      style={{
        ...NAV_MODULE_STYLE,
        gap: compact ? 5 : 7,
        height: 24,
        padding: compact ? '0 7px' : '0 10px',
        pointerEvents: 'auto',
        fontFamily: HUD_FONTS.mono,
        ...presenceStyle(presence),
      }}
    >
      <span
        className={named ? undefined : 'cknerv-cell-display-label'}
        style={{
          color: HUD_COLORS.dim,
          fontSize: hand ? HUD_TYPE.section : HUD_TYPE.tech,
          letterSpacing: 1.2,
          lineHeight: 1,
        }}
      >
        {`${POPULATION_SCOPE.stage} CELLS`}
      </span>
      <output
        data-cell-display-shown
        aria-label={`${visible.toLocaleString()} Cells shown`}
        style={{
          display: 'inline-flex',
          alignItems: 'baseline',
          minWidth: compact ? 27 : 34,
          color: HUD_COLORS.cyanWire,
          fontSize: HUD_TYPE.section,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: 0.6,
          whiteSpace: 'nowrap',
          textShadow: `0 0 6px ${rgba(HUD_COLORS.cyanWire, 0.34)}`,
        }}
      >
        <span>{fmtCellCount(visible)}</span>
      </output>
      <button
        type="button"
        className="cknerv-hud-control-button cknerv-cell-display-auto cknerv-touch-target"
        aria-label="Automatic cell count"
        aria-pressed={display.mode === 'auto'}
        title={display.mode === 'auto'
          ? `Automatic cap active · ${qualityLabel} = ${limit.toLocaleString()}`
          : 'Manual cap active · click to return to AUTO'}
        onClick={(event) => {
          event.stopPropagation();
          setCellDisplayMode('auto');
        }}
        style={{
          appearance: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          height: 18,
          padding: '0 1px',
          ...(hand ? { justifyContent: 'center', minWidth: TOUCH_TARGET_MIN_PX } : null),
          border: 0,
          background: 'transparent',
          color: accent,
          font: `400 ${hand ? HUD_TYPE.section : HUD_TYPE.tech}px/18px ${HUD_FONTS.mono}`,
          letterSpacing: 0.6,
          textShadow: `0 0 7px ${rgba(accent, 0.45)}`,
          cursor: 'pointer',
          transition: `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, text-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, ${HUD_CONTROL_FILTER_TRANSITION}`,
        }}
      >
        <DiamondMark color={accent} size={4} fill="wash" />
        {modeLabel}
      </button>
      <span
        className="cknerv-cell-display-track"
        data-cell-display-track
        style={{
          position: 'relative',
          display: 'inline-block',
          width: compact ? 44 : 64,
          height: 18,
          flexShrink: 0,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 9,
            height: 1,
            background: rgba(HUD_COLORS.cyanWire, 0.16),
          }}
        />
        {/* What the stage is showing travels to its count (`barFillStyle`),
            and the two marks that stand on the fill's end ride it on the
            same rung — the headroom's start and the shown bead — so they never
            come apart from the line they end. The CAP does not: the diamond
            is the reader's own hand on the slider, and a hand's mark answers
            in the frame it moved. That is why the headroom runs to the cap by
            its `right` edge rather than by a width: its far end is the hand's,
            its near end is the stage's. */}
        <span
          aria-hidden="true"
          data-cell-display-shown-fill
          style={{
            position: 'absolute',
            left: 0,
            top: 9,
            width: `${shownProgress}%`,
            height: 1,
            background: rgba(HUD_COLORS.cyanWire, 0.78),
            boxShadow: `0 0 5px ${rgba(HUD_COLORS.cyanWire, 0.32)}`,
            ...barFillStyle('width', reduced),
          }}
        />
        {headroomProgress > 0 ? (
          <span
            aria-hidden="true"
            data-cell-display-headroom
            style={{
              position: 'absolute',
              left: `${shownProgress}%`,
              right: `${100 - progress}%`,
              top: 9,
              height: 1,
              background: `repeating-linear-gradient(90deg,${rgba(accent, 0.42)} 0 2px,transparent 2px 4px)`,
              ...barFillStyle('left', reduced),
            }}
          />
        ) : null}
        {CELL_TRACK_TICKS.map((tick) => (
          <span
            key={tick}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${tick}%`,
              top: 7,
              width: 1,
              height: 5,
              background: tick <= shownProgress
                ? rgba(HUD_COLORS.cyanWire, 0.58)
                : tick <= progress
                  ? rgba(accent, 0.34)
                  : rgba(HUD_COLORS.cyanWire, 0.14),
              transform: 'translateX(-0.5px)',
            }}
          />
        ))}
        {visible > 0 && headroomProgress > 0 ? (
          <span
            aria-hidden="true"
            data-cell-display-shown-marker
            style={{
              position: 'absolute',
              left: `${shownProgress}%`,
              top: 7,
              width: 4,
              height: 4,
              ...barFillStyle('left', reduced),
              borderRadius: '50%',
              border: `1px solid ${HUD_COLORS.cyanWire}`,
              background: HUD_COLORS.ground,
              boxShadow: `0 0 6px ${rgba(HUD_COLORS.cyanWire, 0.68)}`,
              transform: 'translateX(-50%)',
            }}
          />
        ) : null}
        <DiamondMark
          color={accent}
          attrs={{ 'data-cell-display-cap-marker': 'true' }}
          size={6}
          fill="ground"
          centered="x"
          style={{ position: 'absolute', left: `${progress}%`, top: 6 }}
        />
        <input
          className="cknerv-cell-display-slider"
          type="range"
          aria-label="Displayed cell limit"
          aria-valuetext={`Display cap ${limit.toLocaleString()} Cells · ${visible.toLocaleString()} shown of ${available.toLocaleString()} available · ${display.mode}`}
          min={0}
          max={sliderMaximum}
          step={1}
          value={sliderValue}
          onChange={(event) => {
            setCellDisplayLimit(
              cellDisplaySliderValueToLimit(Number(event.currentTarget.value)),
            );
          }}
          // ——— A TAP ON THE TRACK IS A VALUE, ON EVERY BROWSER ———
          //
          // Chromium jumps the thumb to a click on the track; WebKit does
          // not — it requires the THUMB to be grabbed and dragged. This
          // thumb is `opacity: 0` and the track is 64 px wide, so on an iPad
          // the control was a 64 x 18 px box holding an invisible grip, and
          // the reader had no way to find out where it was. Setting the
          // value from the pointer's own x makes the two browsers agree, and
          // makes the whole track the control it looks like.
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setCellDisplayFromPointer(event.currentTarget, event.clientX);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            setCellDisplayFromPointer(event.currentTarget, event.clientX);
          }}
          style={{
            appearance: 'none',
            position: 'absolute',
            zIndex: 1,
            left: 0,
            right: 0,
            // A hand grabs the whole rung, not the hairline: the box grows
            // around the track's own middle and paints nothing, so the rail,
            // the ticks and the cap marker stand exactly where they did.
            top: '50%',
            height: coarse ? TOUCH_TARGET_MIN_PX : '100%',
            transform: 'translateY(-50%)',
            width: '100%',
            margin: 0,
            opacity: 0,
            // The gesture is this control's; without it a horizontal drag can
            // be claimed by a scrolling ancestor and the cap stops following.
            touchAction: 'none',
            cursor: 'ew-resize',
          }}
        />
      </span>
      <output
        data-cell-display-cap
        aria-label={`Cell display cap: ${limit.toLocaleString()} Cells`}
        style={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: 2,
          minWidth: compact ? 28 : 34,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            color: HUD_COLORS.dim,
            fontSize: hand ? HUD_TYPE.section : HUD_TYPE.micro,
            letterSpacing: 0.9,
          }}
        >
          /
        </span>
        <span
          style={{
            color: accent,
            fontSize: hand ? HUD_TYPE.section : HUD_TYPE.label,
            letterSpacing: 0.6,
            textShadow: `0 0 6px ${rgba(accent, 0.38)}`,
          }}
        >
          {fmtCellCount(limit)}
        </span>
      </output>
    </div>
  );
}

function RenderQualityControl({ compact = false, reach = 'bar' }: {
  compact?: boolean;
  /** `hand`: every tier a 44 px box — the phone's MENU, where the rail is a
   *  row of its own and not a module squeezed into a bar. */
  reach?: 'bar' | 'hand';
}) {
  const hand = reach === 'hand';
  const tierHeight = hand ? TOUCH_TARGET_MIN_PX : 18;
  const quality = useQualityRuntime();
  const cap = useCellDisplayRuntime();
  const asked = useStageCellsDisclosed();
  const [, setLevaQuality] = useControls('Time', () => QUALITY_MODE_CONTROL, []);
  const accent = quality.mode === 'auto' ? HUD_COLORS.cyanWire : HUD_COLORS.orange;
  const stands = stageCellsControlStands(asked, cap.mode);
  const reduced = useReducedMotion();
  const lift = hand ? 8 : 0;

  // ——— ONE DIAMOND, ON THE RAIL (report A, 11 · C-7) ———
  //
  // The mark under the chosen tier used to be a child of that tier's button,
  // so a choice unmounted it under one tier and mounted a new one under the
  // next: a re-mount, read as a blink, where the ladder names a slide. It is
  // the RAIL's mark now, one element for the rail's whole life, seated by
  // `left` under whichever tier is chosen and measured off that tier's box —
  // AUTO's width moves with its suffix, so no constant could say where H is.
  const railRef = useRef<HTMLSpanElement>(null);
  const seatedMode = useRef<QualityMode | null>(null);
  const [diamond, setDiamond] = useState<{ left: number; top: number; travel: boolean } | null>(null);
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;
    const measure = () => {
      const tier = rail.querySelector<HTMLElement>(`[data-quality-option="${quality.mode}"]`);
      if (!tier) return;
      const travel = seatedMode.current !== null && seatedMode.current !== quality.mode;
      seatedMode.current = quality.mode;
      const seat = qualityDiamondSeat(tier, lift);
      setDiamond((previous) => (previous && previous.left === seat.left && previous.top === seat.top
        ? previous
        : { ...seat, travel }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [quality.mode, lift]);

  const selectMode = (mode: QualityMode) => {
    // ——— THIS RAIL IS THE DOOR TO THE CAP CONTROL ———
    //
    // `STAGE CELLS` refines the decision made here — AUTO's cap IS this tier's
    // — and it is not in the bar until somebody makes that decision. Any tier
    // brings it up; the tier already under the diamond puts it away, that
    // being the one click in the rail which otherwise changes nothing at all.
    setStageCellsDisclosed(mode === quality.mode ? !stands : true);
    // Keep the always-visible HUD control and the hidden developer panel on
    // one setting. The direct runtime write makes the response immediate;
    // the Leva write lets AdaptiveQualityController reset its sampling state
    // when ownership moves between automatic and manual modes.
    setLevaQuality({ quality: mode });
    setQualityMode(mode);
  };

  return (
    <div
      role="group"
      aria-label="Render quality"
      data-render-quality-control
      data-quality-mode={quality.mode}
      data-quality-effective={quality.effective}
      onPointerDown={(event) => event.stopPropagation()}
      style={hand ? {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: TOUCH_TARGET_MIN_PX,
        padding: '0 8px',
        pointerEvents: 'auto',
        fontFamily: HUD_FONTS.mono,
      } : {
        ...NAV_MODULE_STYLE,
        gap: compact ? 4 : 7,
        height: 24,
        padding: compact ? '0 6px' : '0 9px',
        pointerEvents: 'auto',
        fontFamily: HUD_FONTS.mono,
      }}
    >
      <span
        // A narrow bar drops the label (`hudTheme.ts`); MENU's row keeps it.
        className={hand ? undefined : 'cknerv-quality-label'}
        style={{
          color: HUD_COLORS.dim,
          fontSize: hand ? HUD_TYPE.section : HUD_TYPE.tech,
          letterSpacing: 1.2,
          lineHeight: 1,
        }}
      >
        QUALITY
      </span>
      <span
        ref={railRef}
        className="cknerv-quality-rail"
        data-quality-rail
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          height: tierHeight,
          padding: '0 1px 1px',
          background: `linear-gradient(90deg,transparent,${rgba(HUD_COLORS.cyanWire, 0.08)},transparent) left bottom/100% 1px no-repeat`,
        }}
      >
        {QUALITY_MODES.map((mode, index) => {
          const active = quality.mode === mode;
          // ⚠️ PARENTHESES, NOT A MIDDOT. `AUTO·M` sat immediately left of the
          // three tier buttons — `H M L` — so the strip read `AUTO·M H M L`
          // and the suffix looked like the M button had escaped its rail
          // (report A, A-13). It is not a tier here, it is what AUTO CHOSE, so
          // it is written the way a chosen value is written; and `·` is the
          // HUD's own separator between two peers, which these are not.
          const autoSuffix = mode === 'auto' && active
            ? `(${quality.effective.slice(0, 1).toUpperCase()})`
            : '';
          const tierTitle = mode === 'auto'
            ? `Adaptive render quality — currently ${quality.effective.toUpperCase()}`
            : `Use ${mode.toUpperCase()} render quality`;
          return (
            <button
              key={mode}
              type="button"
              className="cknerv-hud-control-button cknerv-quality-option cknerv-touch-target"
              aria-label={`${mode[0].toUpperCase()}${mode.slice(1)} render quality`}
              aria-pressed={active}
              // Every tier opens the same control, so every tier reports the
              // same state: what `aria-expanded` names here is the disclosure,
              // not the button.
              aria-expanded={stands}
              data-quality-option={mode}
              title={`${tierTitle}${stageCellsNote(active, stands, cap.mode === 'manual')}`}
              onClick={(event) => {
                event.stopPropagation();
                selectMode(mode);
              }}
              style={{
                appearance: 'none',
                position: 'relative',
                minWidth: hand
                  ? (mode === 'auto' ? 64 : TOUCH_TARGET_MIN_PX)
                  : (mode === 'auto' ? 40 : 23),
                height: tierHeight,
                padding: hand ? '0 6px 2px' : '0 3px 2px',
                border: 0,
                background: 'transparent',
                color: active ? accent : HUD_COLORS.dim,
                font: hand
                  ? `400 ${HUD_TYPE.section}px/${tierHeight - 2}px ${HUD_FONTS.mono}`
                  : `400 ${HUD_TYPE.tech}px/16px ${HUD_FONTS.mono}`,
                letterSpacing: 0.6,
                textAlign: 'center',
                textShadow: active
                  ? `0 0 7px ${rgba(accent, 0.5)}`
                  : 'none',
                cursor: 'pointer',
                transition: `color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, text-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, ${HUD_CONTROL_FILTER_TRANSITION}`,
              }}
            >
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: hand ? (tierHeight - 5) / 2 : 6,
                    width: 1,
                    height: 5,
                    background: rgba(HUD_COLORS.cyanWire, 0.12),
                  }}
                />
              ) : null}
              {mode === 'auto' ? 'AUTO' : mode[0].toUpperCase()}{autoSuffix}
            </button>
          );
        })}
        {diamond ? (
          <DiamondMark
            color={accent}
            size={QUALITY_DIAMOND_PX}
            fill="ground"
            centered="x"
            attrs={{ 'data-quality-diamond': quality.mode }}
            style={{
              position: 'absolute',
              left: diamond.left,
              top: diamond.top,
              pointerEvents: 'none',
              transition: qualityDiamondTransition(diamond.travel, reduced),
            }}
          />
        ) : null}
      </span>
    </div>
  );
}

function StatusStrip({
  build,
  cellCount,
  cellCapacity,
  enrichmentSource,
  actions,
  panelControls,
  onPanelVisibilityChange,
  compact = false,
  phone = false,
  menuOpen = false,
  onMenuPress,
  probe = false,
  probeRef,
  stripRef,
}: {
  build?: BuildInfo;
  /** Records currently available to the visual layer, before its draw cap. */
  cellCount?: number;
  /** Resolved server projection cap used by AUTO and capacity disclosure. */
  cellCapacity?: number;
  /** Optional indexed-context health. Omitted when no source is configured. */
  enrichmentSource?: EnrichmentSourceStatus;
  /** Product-specific controls rendered after the indexed-context status,
   *  with the strip's module styling and typography.
   *
   *  ⚠️ Whatever is put here is MOUNTED TWICE by a host that probes (the HUD
   *  overlay does): once in the strip a reader sees and once inside the hidden
   *  probe, whose width it is part of — that is the point, a chip in this slot
   *  is one of the things that can push the row past its room. It must be safe
   *  to mount twice: no singleton registration, no side effect on mount that
   *  assumes it is alone. */
  actions?: ReactNode;
  /** Individually configurable dashboard panels; status/navigation stays visible. */
  panelControls?: readonly HudPanelControl[];
  onPanelVisibilityChange?: (id: string, visible: boolean) => void;
  /** Two-row navigation layout: identity on the first row, the
   *  controls scrolling on the second.
   *
   *  The strip does not choose it and never asks how wide the screen is. The
   *  overlay decides, by MEASURING — it renders a second copy of this strip as
   *  a probe (below), reads how wide one row wants to be, and folds when that
   *  will not fit the room the page has (`useStatusStripFold.ts`, which owns
   *  the slack and the hysteresis). The strip stays what it was: told which
   *  layout to wear. */
  compact?: boolean;
  /** The phone's bar: one 44 px row of brand, source word and MENU, with every
   *  other control behind MENU (`PhoneMenuContent`). Worn on the phone layout
   *  class (`hudLayoutClass.ts`), which is a design and not a fit — so it is
   *  told, like `compact`, and wins over it. */
  phone?: boolean;
  /** The phone's MENU: whether it is the open sheet, and the press that asks
   *  for it. The sheet that hosts it is the host's, not the strip's. */
  menuOpen?: boolean;
  onMenuPress?: () => void;
  /** Render as the PROBE: the wide row, laid out at its natural width, hidden,
   *  and there for no reason but to be measured.
   *
   *  The only thing that knows how wide one row wants to be is the row —
   *  its width IS content (the ckbadger status word and its lag digits,
   *  `PANELS n/m`, whatever the host puts in
   *  `actions`), so any number typed for it is right for one content state and
   *  wrong the moment the content moves. A probe makes the fold a function of
   *  what is actually there, at every moment.
   *
   *  It therefore ignores `compact` and `phone`: a probe measures the ONE ROW
   *  by definition, and a probe that folded with the strip could never tell the
   *  overlay it had room to unfold. `visibility: hidden` is what keeps it out
   *  of everything — not hit-tested, not focusable, not in the accessibility
   *  tree — and it is inherited, so the controls' own `pointerEvents: 'auto'`
   *  cannot reach back through it. It wears its own class, no `role` and no
   *  accent rail, so every selector that takes `.cknerv-status-strip` or
   *  `[role="navigation"]` still finds exactly the strip a reader can see. */
  probe?: boolean;
  /** The probe's root, so the overlay can measure it (`useStatusStripFold`).
   *  A plain prop rather than `forwardRef`: this component is `memo(fn)`, and
   *  the real strip's root goes out through a prop of its own (`stripRef`). */
  probeRef?: Ref<HTMLDivElement>;
  /** The visible strip's root, whichever layout it wears — so the overlay
   *  can tell the camera where the bar ends (`useHudCameraFrame`). Never set
   *  on the probe. */
  stripRef?: Ref<HTMLDivElement>;
}) {
  const layout = probe ? 'wide' : phone ? 'phone' : compact ? 'compact' : 'wide';
  const dense = layout !== 'wide';
  const barHeight = STATUS_STRIP_HEIGHTS[layout];
  const accentRail = (
    <span
      data-status-accent-rail
      aria-hidden="true"
      style={{
        position: 'absolute',
        zIndex: 1,
        left: 0,
        right: 0,
        bottom: 0,
        height: 1,
        background: `linear-gradient(90deg,${rgba(HUD_COLORS.orange, 0.42)} 0%,${rgba(HUD_COLORS.orange, 0.1)} 24%,${rgba(HUD_COLORS.cyanWire, 0.2)} 72%,${rgba(HUD_COLORS.cyanWire, 0.42)} 100%)`,
        boxShadow: `0 1px 7px ${rgba(HUD_COLORS.cyanWire, 0.08)}`,
        pointerEvents: 'none',
      }}
    />
  );
  const primary = (
    <div
      data-status-primary
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        minWidth: 0,
        height: '100%',
        gap: dense ? 5 : 7,
        overflow: 'visible',
      }}
    >
      <span
        data-status-brand
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: dense ? 6 : 7,
          flexShrink: 0,
          paddingRight: dense ? 3 : 7,
          fontFamily: HUD_FONTS.display,
          fontWeight: 500,
          fontSize: dense ? HUD_TYPE.section : HUD_TYPE.panelTitle,
          // Declared exception to the tracking table in `hudTheme.ts`: the
          // spacing here IS the wordmark. Snapping it to a rung would not make
          // the bar more coherent, it would make the logotype a label.
          letterSpacing: dense ? 2.6 : 4.2,
          color: HUD_COLORS.ink,
        }}
      >
        <BrandMark size={24} />
        <span>CKNERV</span>
      </span>
      {build ? <BuildChip build={build} compact={dense} /> : null}
      {onPanelVisibilityChange && panelControls?.length ? (
        <PanelVisibilityControl
          panels={panelControls}
          onChange={onPanelVisibilityChange}
          compact={dense}
          menuOffset={barHeight - (layout === 'wide' ? 3 : 1)}
        />
      ) : null}
    </div>
  );
  const actionsSlot = actions ? (
    <div
      data-status-actions
      style={{
        ...NAV_MODULE_STYLE,
        padding: dense ? '0 7px' : '0 9px',
        fontFamily: HUD_FONTS.mono,
        fontSize: HUD_TYPE.tech,
        letterSpacing: 0.6,
        whiteSpace: 'nowrap',
        pointerEvents: 'auto',
      }}
    >
      {actions}
    </div>
  ) : null;
  const stageCells = (
    <CellDisplayControl
      availableCells={cellCount}
      capacity={cellCapacity}
      compact={dense}
    />
  );
  const renderQuality = <RenderQualityControl />;
  // The cap control comes and goes now, so it stands on the side of the
  // quality rail where the row keeps its SLACK — and then nothing already on
  // screen moves when it arrives, least of all the tier button the reader
  // still has a finger on. The wide row is right-aligned behind a `flex: 1`
  // spacer, so the chip grows leftward into the spacer; the dense rows pack
  // from the left, so there the slack is on the right and it takes that.
  //
  // ⚠️ On a narrow row this is not a nicety. A dense row scrolls, and with the
  // chip AHEAD of the rail the thing that hung past the row's end was the
  // rail's own `L` (measured on the old phone strip: 390 px of row holding
  // 404). Behind the rail instead, what hangs off the end is a chip the reader
  // asked for.
  const performanceControls = layout === 'wide'
    ? <>{stageCells}{renderQuality}</>
    : <>{renderQuality}{stageCells}</>;
  const contextControls = (
    <>
      {enrichmentSource ? <EnrichmentChip source={enrichmentSource} compact={dense} /> : null}
      {actionsSlot}
    </>
  );

  if (layout === 'phone') {
    return (
      <div
        ref={stripRef}
        className="cknerv-status-strip"
        role="navigation"
        aria-label="Dashboard controls"
        data-status-layout="phone"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: barHeight,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 2px 0 12px',
          overflow: 'visible',
          background: `linear-gradient(180deg,${rgba(HUD_COLORS.stageGround, 0.985)},${rgba(HUD_COLORS.stageGround, 0.96)})`,
          boxShadow: `0 7px 22px ${rgba(HUD_COLORS.ground, 0.32)}`,
        }}
      >
        <span
          data-status-brand
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            fontFamily: HUD_FONTS.display,
            fontWeight: 500,
            fontSize: HUD_TYPE.section,
            letterSpacing: 2.6,
            color: HUD_COLORS.ink,
          }}
        >
          <BrandMark size={24} />
          <span>CKNERV</span>
        </span>
        {enrichmentSource
          ? <PhoneSourceWord source={enrichmentSource} />
          : <span style={{ flex: '1 1 auto' }} />}
        <PhoneMenuControl open={menuOpen} onPress={onMenuPress} />
        {accentRail}
      </div>
    );
  }

  if (layout === 'compact') {
    return (
      <div
        ref={stripRef}
        className="cknerv-status-strip"
        role="navigation"
        aria-label="Dashboard controls"
        data-status-layout="compact"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: barHeight,
          boxSizing: 'border-box',
          display: 'grid',
          gridTemplateColumns: 'minmax(0,1fr)',
          gridTemplateRows: '32px 32px',
          padding: '0 8px',
          overflow: 'visible',
          background: `linear-gradient(180deg,${rgba(HUD_COLORS.stageGround, 0.985)},${rgba(HUD_COLORS.stageGround, 0.96)})`,
          boxShadow: `0 7px 22px ${rgba(HUD_COLORS.ground, 0.32)}`,
        }}
      >
        {primary}
        <div
          className="cknerv-status-controls"
          data-status-controls
          style={{
            gridColumn: '1 / -1',
            display: 'flex',
            alignItems: 'center',
            gap: 0,
            minWidth: 0,
            overflowX: 'auto',
            overflowY: 'hidden',
            overscrollBehaviorX: 'contain',
            scrollbarWidth: 'none',
            pointerEvents: 'auto',
            borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.07)}`,
          }}
        >
          {performanceControls}
          {contextControls}
        </div>
        {accentRail}
      </div>
    );
  }

  // The wide row, and — when `probe` is set — the hidden copy of it the
  // overlay measures. Same children, same paddings, same gaps: a measurement
  // of anything else would be a measurement of something the reader is not
  // looking at. What the probe drops is everything that would make it a
  // SECOND strip rather than a reading of the first: the class the selectors
  // take, the landmark role, the accent rail, and the `right: 0` that would
  // stretch it to the page instead of letting it stand at its natural width.
  return (
    <div
      ref={probe ? probeRef : stripRef}
      className={probe ? 'cknerv-status-strip-probe' : 'cknerv-status-strip'}
      role={probe ? undefined : 'navigation'}
      aria-label={probe ? undefined : 'Dashboard controls'}
      aria-hidden={probe ? true : undefined}
      data-status-layout="wide"
      data-status-probe={probe ? 'true' : undefined}
      style={{ position: 'absolute', left: 0, right: probe ? 'auto' : 0, top: 0, width: probe ? 'max-content' : undefined, height: barHeight, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 4, padding: '0 12px', overflow: 'visible', background: `linear-gradient(180deg,${rgba(HUD_COLORS.stageGround, 0.985)},${rgba(HUD_COLORS.stageGround, 0.955)})`, boxShadow: `0 7px 22px ${rgba(HUD_COLORS.ground, 0.28)}`, visibility: probe ? 'hidden' : undefined, pointerEvents: probe ? 'none' : undefined }}
    >
      {primary}
      <span style={{ flex: 1 }} />
      {performanceControls}
      {contextControls}
      {probe ? null : accentRail}
    </div>
  );
}

// The overlay holds props stable so the strip renders when its data or a
// control changes.
export default memo(StatusStrip);
