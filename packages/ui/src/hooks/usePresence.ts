// The presence of a surface that comes and goes.
//
// A menu, a disclosed chip, a band tenant, a plate: each was rendered as
// `open ? <Surface/> : null`, so it arrived in a frame and left in a frame —
// the only kind of change in the HUD the motion ladder already names rungs for
// and nothing used (report A, 10–11; report E, E-7). A surface cannot fade
// after it has been unmounted, and a CSS transition has no start state on an
// element's first paint, so both halves need something the conditional cannot
// give: a mount that lights from nothing, and an unmount held for exactly as
// long as the fade. This is the pattern of `ui-app/src/inspection-exit.ts`
// (which holds an inspection SELECTION for the chassis's exit) one level down:
// it holds a SURFACE.
//
// The rule, and its rungs: a surface appears in place on `reveal`, and leaves
// on `flip`, like every exit. A surface that was standing when the page drew
// its first frame arrives with the page, not after it. Under reduced motion
// both stay: a DOM surface may fade (`MOTION_POLICY`), and nothing here
// travels or loops.

import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';

import { HUD_MOTION } from '../components/hud/hudTheme';

/**
 * Where a surface is in its life.
 *
 * - `absent`    — not mounted.
 * - `standing`  — mounted since the first render: no entrance is owed.
 * - `entering`  — opened after mount: it lights from nothing on `reveal`.
 * - `leaving`   — closed: it fades on `flip`, takes no pointer, then unmounts.
 * - `returning` — reopened mid-exit: it comes back from where the fade got to,
 *                 on `reveal`, instead of starting over from nothing.
 */
export type PresencePhase = 'absent' | 'standing' | 'entering' | 'leaving' | 'returning';

/** The keyframe a surface that mounts after the page is lit by (`hudTheme.ts`):
 *  from nothing to the surface's own opacity. */
export const PRESENCE_ARRIVE_KEYFRAME = 'cknerv-hud-arrive';

/** The phase a surface is in now, given the one it was in and whether it is
 *  wanted. Pure: the hook is this and a timer. */
export function nextPresence(phase: PresencePhase, open: boolean, exitMs: number): PresencePhase {
  if (open) {
    if (phase === 'absent') return 'entering';
    if (phase === 'leaving') return 'returning';
    return phase;
  }
  if (phase === 'absent' || phase === 'leaving') return phase;
  return exitMs > 0 ? 'leaving' : 'absent';
}

/** Whether a surface in this phase is in the DOM. */
export function presenceMounted(phase: PresencePhase): boolean {
  return phase !== 'absent';
}

/**
 * What a phase asks of the surface's own style: spread it LAST over the
 * surface's style (a surface with transitions of its own merges them with
 * `presenceTransition`). `standing` and `absent` ask nothing.
 *
 * `exit` is the rung the surface leaves on: `flip`, as every exit does, or
 * `reveal` for the one surface that fades as gently as it came — the frozen
 * frame round the whole page, which goes while the band beside it says the
 * plane is back (C-9). The hook's `exitMs` must be the same rung.
 */
export function presenceStyle(phase: PresencePhase, exit: 'flip' | 'reveal' = 'flip'): CSSProperties {
  switch (phase) {
    case 'entering':
      return { animation: `${PRESENCE_ARRIVE_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}` };
    case 'returning':
      return { transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}` };
    case 'leaving':
      return {
        opacity: 0,
        transition: exit === 'reveal'
          ? `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`
          : `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
        pointerEvents: 'none',
      };
    default:
      return {};
  }
}

/** A surface's own transition list with the phase's appended, so neither
 *  overwrites the other when the two are spread into one style. */
export function presenceTransition(own: string | undefined, phase: PresencePhase): string | undefined {
  const added = presenceStyle(phase).transition;
  if (!added) return own;
  return own ? `${own}, ${added}` : added;
}

/**
 * The hook: `open` is whether the surface is wanted; the answer is its phase.
 * The surface renders while `presenceMounted(phase)` and wears
 * `presenceStyle(phase)`.
 *
 * The phase is DERIVED in the render that changed `open`, so the surface's
 * entering (or leaving) frame is drawn in that same commit; the state catches
 * up in a layout effect, before anything is painted. ⚠️ NOT a render-phase
 * `setState` (React's "adjusting state on a prop change"): in a component that
 * also reads an external store, that path left `useSyncExternalStore`'s
 * remembered value stale — measured on the STAGE CELLS chip, whose disclosure
 * store then never woke it again for a `false` — so the hook pays one
 * synchronous re-render per open or close instead. The exit's unmount is the
 * one timer.
 */
export function usePresence(open: boolean, exitMs: number = HUD_MOTION.flip): PresencePhase {
  const [phase, setPhase] = useState<PresencePhase>(() => (open ? 'standing' : 'absent'));
  const next = nextPresence(phase, open, exitMs);
  useLayoutEffect(() => {
    if (next !== phase) setPhase(next);
  }, [next, phase]);
  useEffect(() => {
    if (next !== 'leaving') return undefined;
    const timer = setTimeout(() => setPhase((current) => (current === 'leaving' ? 'absent' : current)), exitMs);
    return () => clearTimeout(timer);
  }, [next, exitMs]);
  return next;
}

/**
 * ONE SLOT, ONE VOICE: the presence of a slot whose tenant can change — the
 * top band, where the boot record, the composing chapter and the data plane's
 * health take turns and are never two at a time.
 *
 * `wanted` is the tenant that should be speaking (or `null`). A change of
 * tenant lets the one standing finish its exit before the next one enters, so
 * two titles never cross-fade on one centre line; the tenant wanted back
 * mid-exit comes back from where its fade got to. The answer is the tenant on
 * stage — the one to draw — and its phase.
 */
export function usePresenceSlot<T extends string>(
  wanted: T | null,
  exitMs: number = HUD_MOTION.flip,
): { tenant: T | null; phase: PresencePhase } {
  const [held, setHeld] = useState<T | null>(wanted);
  const phase = usePresence(held !== null && wanted === held, exitMs);
  useLayoutEffect(() => {
    // The slot is free — nothing held, or the held tenant has finished
    // leaving — and somebody else is wanted: they take it.
    if (held !== wanted && (held === null || phase === 'absent')) setHeld(wanted);
  }, [held, wanted, phase]);
  return { tenant: held, phase };
}
