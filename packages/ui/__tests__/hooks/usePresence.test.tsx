// A surface that comes and goes (report A, 10–11 · C-6): it lights from nothing
// on `reveal` when it is opened after the page, leaves on `flip`, inert, and is
// held in the document for exactly as long as the fade.
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PRESENCE_ARRIVE_KEYFRAME,
  nextPresence,
  presenceMounted,
  presenceStyle,
  presenceTransition,
  usePresence,
  usePresenceSlot,
  type PresencePhase,
} from '../../src/hooks/usePresence';
import { HUD_MOTION, HUD_THEME_STYLE_ID, injectHudTheme } from '../../src/components/hud/hudTheme';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a surface\'s presence, as a rule', () => {
  it('steps open and closed through its phases, and never owes an entrance it was standing for', () => {
    const table: [PresencePhase, boolean, PresencePhase][] = [
      ['absent', false, 'absent'],
      ['absent', true, 'entering'],
      ['standing', true, 'standing'],
      ['standing', false, 'leaving'],
      ['entering', true, 'entering'],
      ['entering', false, 'leaving'],
      ['leaving', false, 'leaving'],
      ['leaving', true, 'returning'],
      ['returning', true, 'returning'],
      ['returning', false, 'leaving'],
    ];
    for (const [phase, open, next] of table) expect(nextPresence(phase, open, 120), `${phase} ${open}`).toBe(next);
    // With no exit to hold, a close is an unmount.
    expect(nextPresence('entering', false, 0)).toBe('absent');
    expect(['absent', 'standing', 'entering', 'leaving', 'returning'].map((p) => presenceMounted(p as PresencePhase)))
      .toEqual([false, true, true, true, true]);
  });

  it('asks the ladder\'s rungs of the surface: in on reveal, out on flip, inert while it leaves', () => {
    expect(presenceStyle('entering')).toEqual({
      animation: `${PRESENCE_ARRIVE_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`,
    });
    expect(presenceStyle('leaving')).toEqual({
      opacity: 0,
      transition: `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      pointerEvents: 'none',
    });
    expect(presenceStyle('returning')).toEqual({
      transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`,
    });
    expect(presenceStyle('standing')).toEqual({});
    expect(presenceTransition('color 120ms ease', 'leaving'))
      .toBe(`color 120ms ease, opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    expect(presenceTransition('color 120ms ease', 'standing')).toBe('color 120ms ease');
    expect(presenceTransition(undefined, 'returning')).toBe(`opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
  });

  it('lights from nothing to the surface\'s own opacity, by a keyframe the theme registers', () => {
    const doc = document.implementation.createHTMLDocument('t');
    injectHudTheme(doc);
    const css = doc.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';
    expect(css).toContain(`@keyframes ${PRESENCE_ARRIVE_KEYFRAME}{from{opacity:0}}`);
  });
});

describe('usePresence', () => {
  function Surface({ open }: { open: boolean }) {
    const phase = usePresence(open, HUD_MOTION.flip);
    return presenceMounted(phase) ? <div data-surface={phase} style={presenceStyle(phase)} /> : null;
  }

  it('holds a closed surface for its fade, then lets it go; an open draws its entrance in the same commit', () => {
    vi.useFakeTimers();
    const view = render(<Surface open={false} />);
    const surface = () => view.container.querySelector<HTMLElement>('[data-surface]');
    expect(surface()).toBeNull();

    view.rerender(<Surface open />);
    expect(surface()?.dataset.surface).toBe('entering');
    expect(surface()?.style.animation).toContain(PRESENCE_ARRIVE_KEYFRAME);

    view.rerender(<Surface open={false} />);
    expect(surface()?.dataset.surface).toBe('leaving');
    expect(surface()?.style.opacity).toBe('0');
    expect(surface()?.style.pointerEvents).toBe('none');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip - 1); });
    expect(surface()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(surface()).toBeNull();
  });

  it('brings a surface reopened mid-fade back from where the fade got to, and keeps it', () => {
    vi.useFakeTimers();
    const view = render(<Surface open />);
    const surface = () => view.container.querySelector<HTMLElement>('[data-surface]');
    // Standing from the first render: it arrives with the page, no keyframe.
    expect(surface()?.dataset.surface).toBe('standing');
    expect(surface()?.style.animation).toBe('');

    view.rerender(<Surface open={false} />);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip / 2); });
    view.rerender(<Surface open />);
    expect(surface()?.dataset.surface).toBe('returning');
    expect(surface()?.style.transition).toBe(`opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    // The exit's timer was called off with it.
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip * 4); });
    expect(surface()?.dataset.surface).toBe('returning');
  });
});

describe('usePresenceSlot — one slot, one voice', () => {
  function Slot({ wanted }: { wanted: 'a' | 'b' | null }) {
    const { tenant, phase } = usePresenceSlot(wanted, HUD_MOTION.flip);
    return presenceMounted(phase) ? <div data-tenant={tenant} data-phase={phase} /> : null;
  }

  it('lets the tenant standing finish its exit before the next one enters', () => {
    vi.useFakeTimers();
    const view = render(<Slot wanted="a" />);
    const read = () => {
      const el = view.container.querySelector<HTMLElement>('[data-tenant]');
      return el ? `${el.dataset.tenant}:${el.dataset.phase}` : null;
    };
    // At the first frame: standing, no entrance owed.
    expect(read()).toBe('a:standing');
    view.rerender(<Slot wanted="b" />);
    // The outgoing tenant fades; the incoming one is not drawn beside it.
    expect(read()).toBe('a:leaving');
    expect(view.container.querySelectorAll('[data-tenant]')).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(read()).toBe('b:entering');
    view.rerender(<Slot wanted={null} />);
    expect(read()).toBe('b:leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(read()).toBeNull();
  });

  it('brings the tenant wanted back mid-exit back from where it was, and keeps the other waiting', () => {
    vi.useFakeTimers();
    const view = render(<Slot wanted="a" />);
    const read = () => {
      const el = view.container.querySelector<HTMLElement>('[data-tenant]');
      return el ? `${el.dataset.tenant}:${el.dataset.phase}` : null;
    };
    view.rerender(<Slot wanted="b" />);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip / 2); });
    view.rerender(<Slot wanted="a" />);
    expect(read()).toBe('a:returning');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip * 4); });
    expect(read()).toBe('a:returning');
  });
});
