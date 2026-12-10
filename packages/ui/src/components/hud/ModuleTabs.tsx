import { memo } from 'react';
import type { CSSProperties, Ref } from 'react';
import type { ModuleTab, ModuleTabId, ModuleTabTone } from '../../derives/moduleTabs.derive';
import { pulseTabValue } from '../../derives/moduleTabs.derive';
import type { PhoneDock } from './hudLayoutClass';
import { useHudClockSelector } from './hudClock';
import {
  CELL_PANEL_ACCENT,
  HUD_COLORS,
  HUD_CONTROL_FILTER_TRANSITION,
  HUD_FONTS,
  HUD_TYPE,
  rgba,
  TOUCH_TARGET_MIN_PX,
} from './hudTheme';
import { PLATE_ROW_RAIL_ALPHA } from './primitives';

/**
 * How tall the ribbon stands, by where a phone's sheet docks.
 *
 * Under the stage in portrait it is the mock's 60 px: two lines, and a thumb's
 * room under them. On its side it is 44 — the touch floor, and not the mock's
 * 52 — because there the stage is the short axis: at 852×393 a 44 px bar and a
 * 52 px ribbon would stand over 21 % of the screen, past the 20 % a phone's
 * HUD may cover at rest (the plan's T0 gate), and 44 leaves it 19.3 %.
 */
export const MODULE_TABS_HEIGHT_PX: Readonly<Record<PhoneDock, number>> = {
  bottom: 60,
  right: TOUCH_TARGET_MIN_PX,
};

/** A code's ink: the two meshes wear the colours they wear on stage, as their
 *  panels' tags do; the other three are quiet. */
const CODE_INK: Record<ModuleTabId, string> = {
  chain: HUD_COLORS.dim,
  peers: HUD_COLORS.peerWire,
  cells: CELL_PANEL_ACCENT,
  pulse: HUD_COLORS.dim,
  dao: HUD_COLORS.dim,
};

/** A value's ink, from the word the derive gave it. */
const TONE_INK: Record<ModuleTabTone, string> = {
  plain: HUD_COLORS.heroInk,
  gold: HUD_COLORS.goldInk,
  nominal: HUD_COLORS.nominal,
  caution: HUD_COLORS.caution,
  danger: HUD_COLORS.danger,
  syncing: HUD_COLORS.cyanInk,
};

const VALUE_STYLE: CSSProperties = {
  fontFamily: HUD_FONTS.display,
  fontWeight: 600,
  fontSize: HUD_TYPE.emphasis,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

/** ECG·04's value, and the only part of the ribbon the clock reaches: the
 *  seconds since the last block, re-rendered by nothing but itself. */
function PulseTabValue({ lastBlockTsMs, ink }: { lastBlockTsMs: number | null; ink: string }) {
  const text = useHudClockSelector((nowMs) => pulseTabValue(nowMs, lastBlockTsMs));
  return <span data-module-tab-value style={{ ...VALUE_STYLE, color: ink }}>{text}</span>;
}

/**
 * THE FIVE MODULE TABS, one row under a phone's stage: a code over one value
 * each. A tab is a 44 px-or-taller button that says whether it is OPEN
 * (`aria-pressed`, and the cyan mark along its top edge) and calls back on a
 * press; what opening a tab DOES is its host's — the open tab is the host's
 * state, handed down.
 *
 * The root wears `data-module-tabs`: the phone harness's stage ends there, and
 * the camera frame's floor is its top edge (`useHudCameraFrame`'s `bottomRef`).
 */
function ModuleTabs({
  tabs,
  open,
  onPress,
  dock,
  lastBlockTsMs,
  tabsRef,
  bootStyles,
  giveWay = 0,
}: {
  tabs: readonly ModuleTab[];
  /** The open tab, or `null`. */
  open: ModuleTabId | null;
  onPress: (id: ModuleTabId) => void;
  dock: PhoneDock;
  /** For ECG·04's clock leaf. */
  lastBlockTsMs: number | null;
  tabsRef?: Ref<HTMLDivElement>;
  /** The boot count-off's dress for each tab (opacity and pointer-events
   *  only): on a phone the tabs are the modules the HUD brings up. */
  bootStyles?: Partial<Record<ModuleTabId, CSSProperties>>;
  /** How much of the ribbon's right end it gives up: a sheet docked on its
   *  side stands from the bar to the floor, and the ribbon ends where the
   *  sheet begins (the mock's narrowed ribbon) rather than running under it. */
  giveWay?: number;
}) {
  const height = MODULE_TABS_HEIGHT_PX[dock];
  return (
    <div
      ref={tabsRef}
      role="group"
      aria-label="Modules"
      data-module-tabs
      data-module-tabs-dock={dock}
      style={{
        position: 'absolute',
        left: 0,
        right: giveWay,
        bottom: 0,
        height,
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
        borderTop: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.32)}`,
        background: rgba(HUD_COLORS.stageGround, 0.92),
        pointerEvents: 'auto',
        fontFamily: HUD_FONTS.mono,
      }}
    >
      {tabs.map((tab) => {
        const on = open === tab.id;
        const ink = TONE_INK[tab.tone];
        return (
          <button
            key={tab.id}
            type="button"
            className="cknerv-hud-control-button"
            aria-pressed={on}
            aria-label={tab.value === null
              ? `${tab.code} ${tab.label}, seconds since the last block`
              : `${tab.code} ${tab.label}, ${tab.value}`}
            data-module-tab={tab.id}
            data-module-tab-open={on ? 'true' : undefined}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onPress(tab.id);
            }}
            style={{
              appearance: 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              gap: dock === 'bottom' ? 5 : 4,
              minWidth: TOUCH_TARGET_MIN_PX,
              height: '100%',
              padding: 0,
              border: 0,
              borderLeft: `1px solid ${rgba(HUD_COLORS.dim, PLATE_ROW_RAIL_ALPHA)}`,
              background: on ? rgba(HUD_COLORS.cyanWire, 0.09) : 'transparent',
              boxShadow: on ? `inset 0 2px 0 ${HUD_COLORS.cyanWire}` : 'none',
              color: HUD_COLORS.ink,
              cursor: 'pointer',
              ...bootStyles?.[tab.id],
              // The count-off's fade is written inline and would take the
              // control class's own transition with it: the press eases on a
              // tab exactly as on every other control (`hudTheme.ts`).
              transition: [bootStyles?.[tab.id]?.transition, HUD_CONTROL_FILTER_TRANSITION]
                .filter(Boolean)
                .join(', '),
            }}
          >
            <span style={{ fontSize: HUD_TYPE.section, letterSpacing: 0.6, lineHeight: 1, color: CODE_INK[tab.id] }}>
              {tab.code}
            </span>
            {tab.value === null
              ? <PulseTabValue lastBlockTsMs={lastBlockTsMs} ink={ink} />
              : <span data-module-tab-value style={{ ...VALUE_STYLE, color: ink }}>{tab.value}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default memo(ModuleTabs);
