// SND·06 ON A PHONE (T10, O-9): no chip over the module tabs — the Jukebox
// renders into the slot the HUD's sheet keeps for it, and closing that surface
// never stops the music.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
    const { container } = render(<Jukebox />);
    const root = container.querySelector('[data-jukebox]') as HTMLElement;
    expect(root.style.position).toBe('fixed');
    expect(root.dataset.hudOcclusion).toBe('true');
    expect(root.hasAttribute('data-jukebox-docked')).toBe(false);
    fireEvent.click(container.querySelector('[data-jukebox-trigger]') as HTMLElement);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => { window.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(true);
    expect(container.querySelector('[data-jukebox-panel]')).toBeNull();
  });
});
