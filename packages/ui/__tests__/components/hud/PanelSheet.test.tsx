import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PanelSheet, { SheetZoom } from '../../../src/components/hud/PanelSheet';
import { HUD_COLORS, HUD_MOTION, rgba } from '../../../src/components/hud/hudTheme';
import type { PhoneSheetId } from '../../../src/components/hud/phoneSheet';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const describeSheet = (id: PhoneSheetId) => ({
  label: `${id.toUpperCase()} SHEET`,
  closeTitle: `Close ${id}`,
  accent: HUD_COLORS.orange,
});

function sheet(
  id: PhoneSheetId | null,
  overrides: Partial<Parameters<typeof PanelSheet>[0]> = {},
) {
  return (
    <PanelSheet
      id={id}
      dock="bottom"
      top={44}
      floor={60}
      describe={describeSheet}
      onClose={() => {}}
      reducedMotion
      {...overrides}
    >
      {(shown) => <div data-held={shown}>{shown}</div>}
    </PanelSheet>
  );
}

describe('PanelSheet — one host, one instrument at a time', () => {
  it('stands nothing while the slot is empty', () => {
    const { container } = render(sheet(null));
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
  });

  it('holds exactly one thing, and changing what it holds replaces it', () => {
    const { container, rerender } = render(sheet('chain'));
    expect(container.querySelectorAll('[data-phone-sheet]')).toHaveLength(1);
    expect(container.querySelector('[data-held]')?.textContent).toBe('chain');
    rerender(sheet('peers'));
    expect(container.querySelectorAll('[data-phone-sheet]')).toHaveLength(1);
    expect(Array.from(container.querySelectorAll('[data-held]')).map((el) => el.textContent)).toEqual(['peers']);
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root.dataset.phoneSheet).toBe('peers');
    expect(root.getAttribute('aria-label')).toBe('PEERS SHEET');
  });

  it('is an occluder of the scene and a surface that takes its presses', () => {
    const { container } = render(sheet('chain'));
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root.dataset.hudOcclusion).toBe('true');
    expect(root.style.pointerEvents).toBe('auto');
  });

  it('closes on its ×, and the × is a hand\'s reach', () => {
    const onClose = vi.fn();
    const { container } = render(sheet('chain', { onClose }));
    const close = container.querySelector('[data-phone-sheet-close] button') as HTMLElement;
    expect(close.getAttribute('title')).toBe('Close chain');
    expect(close.style.width).toBe('44px');
    expect(close.style.height).toBe('44px');
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stands on the tabs under the stage, and never higher than the stage\'s top', () => {
    const { container } = render(sheet('chain'));
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root.dataset.phoneSheetDock).toBe('bottom');
    expect(root.style.position).toBe('absolute');
    expect(root.style.left).toBe('0px');
    expect(root.style.right).toBe('0px');
    expect(root.style.bottom).toBe('60px');
    expect(root.style.top).toBe('');
    // jsdom drops `calc()` in a max-height: pinned at the source instead.
    const source = readFileSync(resolve(process.cwd(), 'src/components/hud/PanelSheet.tsx'), 'utf8');
    expect(source).toContain('maxHeight: `calc(100% - ${top + floor}px)`');
    expect(root.style.borderTop).toContain('1px solid');
    expect(container.querySelector('[data-phone-sheet-head]')).not.toBeNull();
  });

  it('stands at the right on its side, from the stage\'s top to the floor, 360 px wide', () => {
    const { container } = render(sheet('chain', { dock: 'right', floor: 0 }));
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root.dataset.phoneSheetDock).toBe('right');
    expect(root.style.top).toBe('44px');
    expect(root.style.right).toBe('0px');
    expect(root.style.bottom).toBe('0px');
    expect(root.style.width).toBe('360px');
    expect(root.style.borderLeft).toContain('1px solid');
  });

  it('draws its edge in what it holds\' accent: the panels\' orange, MENU\'s cyan', () => {
    const { container, rerender } = render(sheet('chain'));
    const root = () => container.querySelector('[data-phone-sheet]') as HTMLElement;
    const rendered = (color: string) => {
      const probe = document.createElement('div');
      probe.style.borderTop = `1px solid ${color}`;
      return probe.style.borderTop;
    };
    expect(root().style.borderTop).toBe(rendered(rgba(HUD_COLORS.orange, 0.6)));
    rerender(sheet('menu', {
      describe: (id) => ({ ...describeSheet(id), accent: HUD_COLORS.cyanWire }),
    }));
    expect(root().style.borderTop).toBe(rendered(rgba(HUD_COLORS.cyanWire, 0.6)));
  });

  it('keeps what it held for the length of its slide out, then stands nothing', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(sheet('dao', { reducedMotion: false }));
    rerender(sheet(null, { reducedMotion: false }));
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.dataset.phoneSheetState).toBe('leaving');
    expect(container.querySelector('[data-held]')?.textContent).toBe('dao');
    expect(root.style.transform).not.toBe('none');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.enter); });
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
  });

  it('simply goes, under reduced motion', () => {
    const { container, rerender } = render(sheet('dao'));
    rerender(sheet(null));
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
  });

  it('stands home at once under reduced motion, with no slide to ride', () => {
    const { container } = render(sheet('chain'));
    const root = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(root.style.transform).toBe('none');
    expect(root.style.transition).toBe('');
  });
});

describe('SheetZoom — a collapsed panel enlarged to the sheet\'s width', () => {
  it('divides the room the sheet has by the panel\'s own width', () => {
    // `offsetWidth`: the panel's box in its own pixels, never the enlarged one.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.style.width === 'max-content' ? 298 : 0;
    });
    const { container } = render(
      <SheetZoom available={377}><div style={{ width: 268, padding: '13px 15px' }} /></SheetZoom>,
    );
    const zoomed = container.querySelector('[data-phone-sheet-zoom]') as HTMLElement;
    expect(zoomed.dataset.phoneSheetZoom).toBe('1.265');
  });

  it('enlarges nothing it has not measured', () => {
    const { container } = render(<SheetZoom available={377}><div /></SheetZoom>);
    expect((container.querySelector('[data-phone-sheet-zoom]') as HTMLElement).dataset.phoneSheetZoom).toBe('1');
  });
});

describe('PanelSheet — where it stands, for the stage that follows it (T9)', () => {
  /** A 393×852 page with insets 59/34: the HUD root (the sheet's offset
   *  parent) at y 59 inside the full-bleed stage, the sheet standing 300 px
   *  tall on the 60 px tabs. Offsets, not the client rect: the slide is not
   *  where the sheet stands. */
  const layOut = (height = 300) => {
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-phone-sheet') ? this.parentElement : null;
    });
    const sheetOnly = (value: (el: HTMLElement) => number) => function (this: HTMLElement) {
      return this.hasAttribute('data-phone-sheet') ? value(this) : 0;
    };
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(sheetOnly(() => 0));
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(sheetOnly(() => 759 - 60 - height));
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(sheetOnly(() => 393));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(sheetOnly(() => height));
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const root = this.hasAttribute('data-test-root');
      const top = root ? 59 : 0;
      const h = root ? 759 : 852;
      return { x: 0, y: top, left: 0, top, width: 393, height: h, right: 393, bottom: top + h, toJSON() {} } as DOMRect;
    });
  };
  const hosted = (id: PhoneSheetId | null, onBox: (box: unknown) => void) => (
    <div data-test-stage>
      <div data-test-root>{sheet(id, { onBox })}</div>
    </div>
  );

  it('says where it stands in the canvas\'s coordinates, and nothing while the slot is empty', () => {
    layOut();
    const onBox = vi.fn();
    const { rerender } = render(hosted(null, onBox));
    expect(onBox).not.toHaveBeenCalled();
    rerender(hosted('chain', onBox));
    expect(onBox).toHaveBeenLastCalledWith({ dock: 'bottom', left: 0, top: 458, right: 393, bottom: 758 });
    // A different panel in the same box says nothing new.
    rerender(hosted('pulse', onBox));
    expect(onBox).toHaveBeenCalledTimes(1);
    // The slot empties: the stage starts back at once, not when the slide ends.
    rerender(hosted(null, onBox));
    expect(onBox).toHaveBeenLastCalledWith(null);
    expect(onBox).toHaveBeenCalledTimes(2);
  });

  it('says so when the sheet goes away with the page', () => {
    layOut();
    const onBox = vi.fn();
    const { unmount } = render(hosted('dao', onBox));
    unmount();
    expect(onBox).toHaveBeenLastCalledWith(null);
  });
});

describe('PanelSheet — the slot it keeps for a node from outside (T10, O-9)', () => {
  const keptSheet = (id: PhoneSheetId | null, slotRef: (el: HTMLDivElement | null) => void) => sheet(id, {
    keep: { id: 'sound', slotRef },
  });

  it('keeps one slot in the document whether or not its sheet is open, and never re-makes it', () => {
    const slots: (HTMLDivElement | null)[] = [];
    const slotRef = vi.fn((el: HTMLDivElement | null) => { slots.push(el); });
    const { container, rerender } = render(keptSheet(null, slotRef));
    const slot = container.querySelector('[data-phone-sheet-slot="sound"]') as HTMLDivElement;
    expect(slot).not.toBeNull();
    rerender(keptSheet('sound', slotRef));
    rerender(keptSheet('chain', slotRef));
    rerender(keptSheet(null, slotRef));
    // One element, handed over once: an iframe in it is never moved or dropped.
    expect(container.querySelector('[data-phone-sheet-slot="sound"]')).toBe(slot);
    expect(slots).toEqual([slot]);
  });

  it('shows the slot only while its sheet is the open one, and hides it alive otherwise', () => {
    const { container, rerender } = render(keptSheet('sound', () => {}));
    const slot = () => container.querySelector('[data-phone-sheet-slot="sound"]') as HTMLElement;
    expect(slot().style.visibility).toBe('');
    expect(container.querySelector('[data-held]')).toBeNull();
    rerender(keptSheet('chain', () => {}));
    expect(slot().style.visibility).toBe('hidden');
    expect(slot().style.position).toBe('absolute');
    expect(container.querySelector('[data-held]')?.textContent).toBe('chain');
  });

  it('stands closed out of sight, out of reach and out of the occluders', () => {
    const { container } = render(keptSheet(null, () => {}));
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
    const idle = container.querySelector('[data-phone-sheet-idle]') as HTMLElement;
    expect(idle.style.visibility).toBe('hidden');
    expect(idle.style.pointerEvents).toBe('none');
    expect(idle.getAttribute('aria-hidden')).toBe('true');
    expect(idle.hasAttribute('data-hud-occlusion')).toBe(false);
    expect(idle.dataset.phoneSheetState).toBe('closed');
  });
});
