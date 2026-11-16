import { memo } from 'react';
import type { ComponentProps, Ref } from 'react';
import StatusStrip from './StatusStrip';

type StripProps = Omit<
  ComponentProps<typeof StatusStrip>,
  'compact' | 'phone' | 'probe' | 'probeRef' | 'stripRef'
>;

/**
 * THE PHONE'S HUD: what stands over the stage when `useHudLayoutClass()` says
 * `phone` — and, as important, what does not. No rail stands on a phone: two
 * rails pinned to opposite edges overlapped each other on every phone in
 * portrait and covered two thirds of the stage, and on its side CKB·01 had no
 * height at all. The galaxy comes first.
 *
 * Rendered by `HudOverlay` inside its root, in place of the rails and the
 * strip; the bands, the alarm and the backfill readout stay the overlay's own
 * and stand under whatever bar this draws.
 */
function PhoneHud({ stripRef, ...stripProps }: StripProps & {
  stripRef: Ref<HTMLDivElement>;
}) {
  // The bar: one 44 px row, and MENU holds the rest (`PhoneMenuContent`).
  return <StatusStrip {...stripProps} phone stripRef={stripRef} />;
}

export default memo(PhoneHud);
