// SND·06 ON A PHONE (T10, O-9): no chip over the module tabs — the Jukebox
// renders into the slot the HUD's sheet keeps for it, and closing that surface
// never stops the music.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HUD_MOTION, HUD_TYPE } from '@cknerv/ui';
import Jukebox, { JUKEBOX_DOCKED_CHIP_HEIGHT_PX } from '../src/Jukebox';

afterEach(cleanup);

const OPEN_LABEL = 'Open Jukebox and play default SoundCloud track';

function slot(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('data-test-slot', '');
  document.body.appendChild(el);
  return el;
}

describe('Jukebox, docked in a phone\'s sheet', () => {
  it('renders nothing at all until there is a slot to render into', () => {
    const { container } = render(<Jukebox docked slot={null} />);
    expect(container.innerHTML).toBe('');
    expect(document.querySelector('[data-jukebox]')).toBeNull();
  });

  it('stands in the slot, not in a fixed corner, and the chip is a row a hand can press', () => {
    const host = slot();
    const { container } = render(<Jukebox docked slot={host} />);
    expect(container.querySelector('[data-jukebox]')).toBeNull();
    const root = host.querySelector('[data-jukebox]') as HTMLElement;
    expect(root.dataset.jukeboxDocked).toBe('true');
    expect(root.style.position).toBe('');
    // The sheet it stands in is the occluder, not the module.
    expect(root.hasAttribute('data-hud-occlusion')).toBe(false);
    const chip = host.querySelector('[data-jukebox-trigger]') as HTMLElement;
    expect(chip.getAttribute('aria-label')).toBe(OPEN_LABEL);
    expect(chip.style.height).toBe(`${JUKEBOX_DOCKED_CHIP_HEIGHT_PX}px`);
    expect(JUKEBOX_DOCKED_CHIP_HEIGHT_PX).toBe(44);
    expect(chip.style.width).toBe('100%');
    host.remove();
  });

  it('opens the player in the slot on a press, and STOP is the control that stops it', () => {
    const host = slot();
    render(<Jukebox docked slot={host} />);
    fireEvent.click(host.querySelector('[data-jukebox-trigger]') as HTMLElement);
    const panel = host.querySelector('[data-jukebox-panel]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.style.width).toBe('100%');
    const stop = host.querySelector('button[aria-label="Stop the Jukebox"]') as HTMLElement;
    expect(stop.textContent).toBe('STOP');
    fireEvent.click(stop);
    expect(host.querySelector('[data-jukebox-panel]')).toBeNull();
    expect(host.querySelector('[data-jukebox-trigger]')).not.toBeNull();
    host.remove();
  });

  it('leaves Escape to the sheet: the player is not modal there, and keeps playing', () => {
    const host = slot();
    render(<Jukebox docked slot={host} />);
    fireEvent.click(host.querySelector('[data-jukebox-trigger]') as HTMLElement);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => { window.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(false);
    expect(host.querySelector('[data-jukebox-panel]')).not.toBeNull();
    host.remove();
  });

  it('is the floating module it always was off a phone', () => {
    vi.useFakeTimers();
    const { container } = render(<Jukebox />);
    const root = container.querySelector('[data-jukebox]') as HTMLElement;
    expect(root.style.position).toBe('fixed');
    expect(root.dataset.hudOcclusion).toBe('true');
    expect(root.hasAttribute('data-jukebox-docked')).toBe(false);
    fireEvent.click(container.querySelector('[data-jukebox-trigger]') as HTMLElement);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => { window.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(true);
    // Off a phone the panel leaves on the exit's rung (T24c), then it is gone.
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('[data-jukebox-panel]')).toBeNull();
    vi.useRealTimers();
  });
});

// T17 (D-11, F11): docked, SND·06 is a phone surface — nothing under the
// plates' floor, every control a hand's reach. The floating module keeps its
// rungs and its measures.
function statedSizes(root: HTMLElement): Array<{ text: string; px: number }> {
  const out: Array<{ text: string; px: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    if (text === '') continue;
    let px = 0;
    for (let el: HTMLElement | null = node.parentElement; el && el !== root.parentElement; el = el.parentElement) {
      const stated = el.style.fontSize || (/(\d+(?:\.\d+)?)px/.exec(el.style.font)?.[1] ?? '');
      if (stated) { px = Number.parseFloat(stated); break; }
    }
    out.push({ text, px });
  }
  return out;
}
const reachPx = (value: string) => Number.parseFloat(value) || 0;

describe('Jukebox, docked: the phone\'s type floor and reach (T17)', () => {
  it('reads its chip at the floor: the code and the word', () => {
    const host = slot();
    render(<Jukebox docked slot={host} />);
    const chip = host.querySelector('[data-jukebox-trigger]') as HTMLElement;
    expect(statedSizes(chip).map((entry) => [entry.text, entry.px])).toEqual([
      ['SND·06', HUD_TYPE.section],
      ['BGM', HUD_TYPE.section],
    ]);
    host.remove();
  });

  it('opens a player whose every word is at the floor and every control a hand\'s reach', () => {
    const host = slot();
    render(<Jukebox docked slot={host} />);
    fireEvent.click(host.querySelector('[data-jukebox-trigger]') as HTMLElement);
    const panel = host.querySelector('[data-jukebox-panel]') as HTMLElement;
    expect(statedSizes(panel).filter((entry) => entry.px < HUD_TYPE.section)).toEqual([]);
    const controls = Array.from(panel.querySelectorAll<HTMLElement>('button, a[href]'));
    expect(controls.length).toBeGreaterThanOrEqual(4);
    for (const control of controls) {
      const tall = reachPx(control.style.height) >= 44 || reachPx(control.style.minHeight) >= 44;
      expect(tall, control.getAttribute('aria-label') ?? control.textContent ?? '').toBe(true);
    }
    const stop = panel.querySelector('button[aria-label="Stop the Jukebox"]') as HTMLElement;
    // Its row stands clear of the 8 px the sheet's × hangs into the body.
    expect((stop.parentElement as HTMLElement).style.paddingTop).toBe('8px');
    expect(stop.style.minWidth).toBe('44px');
    expect(stop.style.height).toBe('44px');
    host.remove();
  });

  it('keeps the floating chip and player at their own rungs', () => {
    const { container } = render(<Jukebox />);
    const chip = container.querySelector('[data-jukebox-trigger]') as HTMLElement;
    expect(statedSizes(chip).map((entry) => [entry.text, entry.px])).toEqual([
      ['SND·06', HUD_TYPE.micro],
      ['BGM', HUD_TYPE.tech],
    ]);
    fireEvent.click(chip);
    const close = container.querySelector('button[aria-label="Close Jukebox player"]') as HTMLElement;
    expect(close.style.width).toBe('20px');
    expect(close.style.height).toBe('18px');
  });
});
