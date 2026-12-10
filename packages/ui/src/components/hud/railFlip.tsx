import { Component, type CSSProperties, type RefObject } from 'react';
import { HUD_LIGHT_KEYFRAME, HUD_MOTION } from './hudTheme';
import { invalidateHudOcclusionRects } from '../hudOcclusion';
import { presenceStyle, type PresencePhase } from '../../hooks/usePresence';

// ——— A RAIL THAT CHANGES IS NOT A CUT (C-5) ————————————————————————————————
//
// A rail is a flex column: a panel that arrives or leaves takes its height (and
// the rail's gap) with it, and everything under it in the flow — CELL·03 under
// PEER·02, DAO·05 over a hidden ECG·04, GL·08 beside a hidden CKB·01 — was put
// at its new place in the frame the membership changed (~260 px at 1080p for a
// PEER·02 toggle, lane A, 9). The arriving and leaving panels have their own
// presence (`usePresence`); this is the other half, the panels that STAY.
//
// The ladder names the rung: `seat`, "a thing already here moving to another
// place it will keep". It is done the FLIP way, because the new place is the
// layout's and nothing here may own a panel's geometry: every standing panel's
// box is read just BEFORE the commit that changes the membership and again
// just after it, and a panel that moved is put back where it was by a
// transform and let go to `none` over `seat`. The transform is a Web Animation
// with no fill, so when it ends nothing of it is left on the element — the
// panel's final box is exactly the one the layout gave it, which is what a
// reader reaches for and what the walk measures.
//
// ⚠️ WHY A CLASS. The "before" must be read after React has decided the next
// membership and before it has touched the DOM, and the one place React offers
// that is `getSnapshotBeforeUpdate`: it runs in the commit's before-mutation
// phase, for the whole tree, ahead of any insertion or removal. A layout
// effect is too late (the panels have already moved), and a box read during
// render would be a read from inside a render.
//
// Reduced motion lands: a travel shows its end (`MOTION_POLICY`). The rails'
// boxes are the constellation walk's obstacles, so the occlusion rects are
// asked again once the travel has landed, as for the rails' own `top`.

/**
 * What a rail panel's own presence asks of its wrapper, on top of the boot
 * count-off's dress. Pure.
 *
 * A panel that ARRIVES after the page — summoned from PANELS, or a record
 * that came after the count had closed — lights from the GHOST on `reveal`:
 * the count-off's own dress, so a module coming up later comes up the way the
 * others did, and the count itself is not replayed or touched (a panel inside
 * the count is ghosted by the count, and its keyframe runs from the ghost to
 * the ghost). One that LEAVES fades on `flip`, inert, before it is unmounted
 * (`usePresence`); one called back mid-fade returns from where it got to. A
 * panel standing at the first frame owes nothing. Under reduced motion every
 * one of these is a fade, which a DOM surface may do (`MOTION_POLICY`).
 */
export function railArrival(phase: PresencePhase): CSSProperties {
  if (phase === 'entering') {
    return { animation: `${HUD_LIGHT_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}` };
  }
  if (phase === 'leaving' || phase === 'returning') return presenceStyle(phase);
  return {};
}

/** A standing panel's place, in viewport px. */
export interface RailSeat {
  x: number;
  y: number;
}

/** What each standing panel must be carried back by: its box before the
 *  change minus its box after it. Pure. Only a panel present on both sides
 *  moves (an arriving one lights in place, a leaving one has gone), and a
 *  sub-pixel difference is not a journey. */
export function railFlipDeltas(
  before: ReadonlyMap<string, RailSeat>,
  after: ReadonlyMap<string, RailSeat>,
  minPx = 0.5,
): Array<{ id: string; dx: number; dy: number }> {
  const out: Array<{ id: string; dx: number; dy: number }> = [];
  for (const [id, seat] of after) {
    const was = before.get(id);
    if (!was) continue;
    const dx = was.x - seat.x;
    const dy = was.y - seat.y;
    if (Math.abs(dx) < minPx && Math.abs(dy) < minPx) continue;
    out.push({ id, dx, dy });
  }
  return out;
}

/** The travel: from where the panel stood to where the layout put it. */
export function railFlipKeyframes(dx: number, dy: number): Keyframe[] {
  return [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }];
}

export const RAIL_FLIP_TIMING: KeyframeAnimationOptions = {
  duration: HUD_MOTION.seat,
  easing: HUD_MOTION.enterEase,
};

/** The rails' standing panels. A phone's sheet is not a rail. */
export const RAIL_SEAT_SELECTOR = '[data-hud-left-rail] [data-hud-panel], .cknerv-mesh-rail [data-hud-panel]';

function seatsIn(root: ParentNode): Map<string, { element: HTMLElement; seat: RailSeat }> {
  const out = new Map<string, { element: HTMLElement; seat: RailSeat }>();
  for (const element of Array.from(root.querySelectorAll<HTMLElement>(RAIL_SEAT_SELECTOR))) {
    const id = element.getAttribute('data-hud-panel');
    if (!id) continue;
    const box = element.getBoundingClientRect();
    out.set(id, { element, seat: { x: box.left, y: box.top } });
  }
  return out;
}

export class RailMembershipFlip extends Component<{
  /** Which panels stand in the rails, in order — the change this answers. */
  membership: string;
  reduced: boolean;
  root: RefObject<HTMLElement | null>;
}> {
  private landTimer: ReturnType<typeof setTimeout> | null = null;

  getSnapshotBeforeUpdate(previous: Readonly<{ membership: string }>): Map<string, RailSeat> | null {
    if (previous.membership === this.props.membership || this.props.reduced) return null;
    const root = this.props.root.current;
    if (!root) return null;
    const before = new Map<string, RailSeat>();
    for (const [id, { seat }] of seatsIn(root)) before.set(id, seat);
    return before;
  }

  componentDidUpdate(
    _previous: unknown,
    _state: unknown,
    before: Map<string, RailSeat> | null,
  ): void {
    if (!before) return;
    const root = this.props.root.current;
    if (!root) return;
    const now = seatsIn(root);
    const after = new Map<string, RailSeat>();
    for (const [id, { seat }] of now) after.set(id, seat);
    let travelled = false;
    for (const { id, dx, dy } of railFlipDeltas(before, after)) {
      const element = now.get(id)?.element;
      if (!element || typeof element.animate !== 'function') continue;
      element.animate(railFlipKeyframes(dx, dy), RAIL_FLIP_TIMING);
      travelled = true;
    }
    if (!travelled) return;
    if (this.landTimer !== null) clearTimeout(this.landTimer);
    this.landTimer = setTimeout(() => {
      this.landTimer = null;
      invalidateHudOcclusionRects();
    }, HUD_MOTION.seat);
  }

  componentWillUnmount(): void {
    if (this.landTimer !== null) clearTimeout(this.landTimer);
  }

  render(): null {
    return null;
  }
}
