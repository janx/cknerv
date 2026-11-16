import { memo } from 'react';
import type { ComponentProps, CSSProperties, Ref } from 'react';
import type { ModuleTab, ModuleTabId } from '../../derives/moduleTabs.derive';
import type { PhoneDock } from './hudLayoutClass';
import ModuleTabs from './ModuleTabs';
import StatusStrip from './StatusStrip';

type StripProps = Omit<
  ComponentProps<typeof StatusStrip>,
  'compact' | 'phone' | 'probe' | 'probeRef' | 'stripRef' | 'menuOpen' | 'onMenuPress'
>;

/**
 * THE PHONE'S HUD: what stands over the stage when `useHudLayoutClass()` says
 * `phone` — and, as important, what does not. No rail stands on a phone: two
 * rails pinned to opposite edges overlapped each other on every phone in
 * portrait and covered two thirds of the stage, and on its side CKB·01 had no
 * height at all. The galaxy comes first, between a 44 px bar and one row of
 * module tabs.
 *
 * Rendered by `HudOverlay` inside its root, in place of the rails and the
 * strip; the bands, the alarm and the backfill readout stay the overlay's own
 * and stand under the bar this draws. What the one sheet slot holds is the
 * overlay's state, handed down as which tab is open (`openTab`) and whether
 * MENU is (`menuOpen`): the panels a tab stands for are drawn from the
 * overlay's own readings, so the sheet that hosts them (`PanelSheet`) lives
 * there too.
 */
function PhoneHud({
  stripRef,
  tabs,
  openTab,
  onTabPress,
  dock,
  lastBlockTsMs,
  tabsRef,
  tabBootStyles,
  menuOpen,
  onMenuPress,
  tabsGiveWay,
  ...stripProps
}: StripProps & {
  stripRef: Ref<HTMLDivElement>;
  tabs: readonly ModuleTab[];
  openTab: ModuleTabId | null;
  onTabPress: (id: ModuleTabId) => void;
  dock: PhoneDock;
  lastBlockTsMs: number | null;
  tabsRef: Ref<HTMLDivElement>;
  tabBootStyles?: Partial<Record<ModuleTabId, CSSProperties>>;
  /** MENU is the open sheet, and the press that asks for it. */
  menuOpen: boolean;
  onMenuPress: () => void;
  /** How much of the ribbon's right end a sheet docked on its side stands
   *  over: the ribbon ends where the sheet begins. */
  tabsGiveWay: number;
}) {
  return (
    <>
      {/* The bar: one 44 px row, and MENU holds the rest (`PhoneMenuContent`). */}
      <StatusStrip {...stripProps} phone stripRef={stripRef} menuOpen={menuOpen} onMenuPress={onMenuPress} />
      <ModuleTabs
        tabs={tabs}
        open={openTab}
        onPress={onTabPress}
        dock={dock}
        lastBlockTsMs={lastBlockTsMs}
        tabsRef={tabsRef}
        bootStyles={tabBootStyles}
        giveWay={tabsGiveWay}
      />
    </>
  );
}

export default memo(PhoneHud);
