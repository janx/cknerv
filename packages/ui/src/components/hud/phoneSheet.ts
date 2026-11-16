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

/**
 * ⭐ EVERY SHEET READS AT ONE SCALE (O-12). The sheet lays a panel out at the
 * wider of its own measure and the COMMON measure — the collapsed left rail's
 * panel, CKB·01 at its folded 268 px — and enlarges it by the room over that.
 * So PEER·02 and CELL·03 (a dense 210) and GL·08 (no stated width: its
 * content's, ~166) are laid out at 268 and read at CKB·01's scale, where each
 * once had its own (×1.571, ×1.923 beside CKB·01's ×1.265: three type sizes for
 * one slot); STAGE·07 (302) is wider than the common measure and keeps
 * fit-to-width.
 *
 * Restated from `BlockchainReadout`'s `CHAIN_PANEL_DENSE_WIDTH_PX` rather than
 * imported (this module stays free of the panels it measures); a test fails if
 * the two ever disagree. It is a CONTENT measure: `HudPanel` adds its frame
 * around it (`PHONE_SHEET_PANEL_FRAME_PX`).
 */
export const PHONE_SHEET_COMMON_MEASURE_PX = 268;

/** What `HudPanel` adds around its declared measure (`13px 15px` of padding on
 *  a content box): the width a sheet divides by is the panel's outer width. */
export const PHONE_SHEET_PANEL_FRAME_PX = 30;

/**
 * The content measure a sheet lays a panel out at: its own, or the common one
 * when its own is narrower. `null` is a panel that states no width (GL·08): it
 * is laid out at the common measure, and only content wider than that could
 * widen it. In the page this is `min-width: common` on top of the panel's own
 * `width` — CSS takes the larger — so the arithmetic here is the layout's.
 */
export function phoneSheetPanelMeasure(own: number | null): number {
  return own === null ? PHONE_SHEET_COMMON_MEASURE_PX : Math.max(own, PHONE_SHEET_COMMON_MEASURE_PX);
}

/** The enlargement a sheet with `room` px gives a panel of that own measure:
 *  the room over the outer width it is laid out at. */
export function phoneSheetPanelZoom(room: number, own: number | null): number {
  return panelSheetZoom(room, phoneSheetPanelMeasure(own) + PHONE_SHEET_PANEL_FRAME_PX);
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

/**
 * WHAT AN OPEN SHEET TAKES ACROSS THE HUD ROOT, on its right: beside the stage
 * its own width; under the stage nothing (it takes the stage's floor, not a
 * side). The band the stage keeps across the root is the root less this — the
 * band the picture slides into (`stageViewOffset`), in the root's terms.
 */
export function phoneSheetTakesAcrossPx(dock: PhoneDock): number {
  return dock === 'right' ? PHONE_SHEET_SIDE_WIDTH_PX : 0;
}

/**
 * A plate that hangs centred over the stage (the replay plate), placed in the
 * band an open sheet leaves across the HUD root: its centre is the band's, and
 * it is no wider than the band less its sides. As CSS, because the root's
 * width is the page's: `left` for a plate translated back by half its own
 * width, and its `width`.
 */
export function phoneSheetBandPlate(
  takeRightPx: number,
  maxWidthPx: number,
  sidesPx: number,
): { left: string; width: string } {
  return {
    left: `calc(50% - ${takeRightPx / 2}px)`,
    width: `min(${maxWidthPx}px, calc(100% - ${takeRightPx + sidesPx}px))`,
  };
}
