import type { ModuleTabId } from '../../derives/moduleTabs.derive';
import type { PhoneDock } from './hudLayoutClass';

/**
 * WHAT A PHONE'S ONE SHEET SLOT CAN HOLD (the user's R1: one instrument at a
 * time). The five module tabs, MENU, and the three instruments MENU opens:
 * STAGE·07, GL·08 and SND·06 (O-9). Opening any of them closes whatever the
 * slot held, and `null` is a slot holding nothing — the stage at rest.
 */
export type PhoneSheetId = ModuleTabId | 'menu' | 'stage' | 'render' | 'sound';

/** The instruments MENU opens in the slot rather than switches: the modules no
 *  tab stands for, in module order. */
export const PHONE_MENU_INSTRUMENT_IDS = ['sound', 'stage', 'render'] as const;
export type PhoneMenuInstrumentId = typeof PHONE_MENU_INSTRUMENT_IDS[number];

export function isPhoneMenuInstrumentId(id: string): id is PhoneMenuInstrumentId {
  return (PHONE_MENU_INSTRUMENT_IDS as readonly string[]).includes(id);
}

/**
 * The sheet's box, in the CANVAS's coordinates — the frame `useHudCameraFrame`
 * publishes in: offsets inside the full-bleed host the canvas fills, not inside
 * the safe-area root the sheet is laid out in. It is the box the sheet stands
 * in once it has arrived (its layout box, not its sliding transform), so a
 * reader of it — the camera's view offset — is told where the sheet IS, not
 * where it is on its way to.
 */
export interface PhoneSheetBox {
  dock: PhoneDock;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A sheet docked on its side is the mock's 419 px less the 59 px the safe
 *  area takes on the right: the sheet stands inside the HUD root, which is
 *  inset by the safe area, so its content box is the mock's 344. */
export const PHONE_SHEET_SIDE_WIDTH_PX = 360;

/** The gutter between the sheet's edge and what it holds, both sides. */
export const PHONE_SHEET_GUTTER_PX = 8;

/** The sheet's head: the strip that carries the ×. Under the stage it is the
 *  mock's 28 px (a grabber and the ×); beside it, 36. */
export const PHONE_SHEET_HEAD_PX: Readonly<Record<PhoneDock, number>> = {
  bottom: 28,
  right: 36,
};

/** The room a docked-under sheet keeps under its last line. */
export const PHONE_SHEET_FOOT_PX: Readonly<Record<PhoneDock, number>> = {
  bottom: 8,
  right: 24,
};

/**
 * HOW MUCH A PANEL IS ENLARGED TO FILL ITS SHEET (the plan's D-6): the room the
 * sheet leaves it, over the width it lays itself out at. Today's collapsed
 * panels are drawn for a 298 px rail (CKB·01, ECG·04, DAO·05) or a 240 px one
 * (PEER·02, CELL·03); a 393 px phone's sheet holds 377, so CKB·01 reads at
 * ×1.265 — its 7.5 px labels at 9.5 — and a mesh panel at ×1.571.
 *
 * Kept to three decimals: `zoom` is a style, and a style that differs in the
 * twelfth digit between two measurements of the same box is a re-render that
 * changes nothing. A panel with no width yet (not laid out) is not enlarged.
 */
export function panelSheetZoom(availableWidth: number, panelWidth: number): number {
  if (!(panelWidth > 0) || !(availableWidth > 0)) return 1;
  return Math.round((availableWidth / panelWidth) * 1000) / 1000;
}

/** The room a sheet leaves the thing it holds: its own width less a gutter on
 *  each side. */
export function phoneSheetContentWidth(sheetWidth: number): number {
  return Math.max(0, sheetWidth - 2 * PHONE_SHEET_GUTTER_PX);
}

/**
 * The sheet's layout box restated in the canvas's coordinates: the root's box
 * (where the sheet's offsets are measured from) less the stage's origin, plus
 * the sheet's own offsets. Offsets, not the sheet's client rect, because the
 * client rect includes the slide the sheet arrives on.
 */
export function phoneSheetBoxInStage(
  dock: PhoneDock,
  root: { left: number; top: number },
  stage: { left: number; top: number },
  sheet: { offsetLeft: number; offsetTop: number; offsetWidth: number; offsetHeight: number },
): PhoneSheetBox {
  const left = root.left - stage.left + sheet.offsetLeft;
  const top = root.top - stage.top + sheet.offsetTop;
  return {
    dock,
    left,
    top,
    right: left + sheet.offsetWidth,
    bottom: top + sheet.offsetHeight,
  };
}
