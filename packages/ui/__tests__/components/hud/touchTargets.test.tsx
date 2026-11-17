import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  CELL_DISPLAY_MAX,
  getCellDisplayRuntimeSnapshot,
  setCellDisplayLimit,
  setCellDisplayMode,
} from '../../../src/tweaks/cellDisplay';
import { setAdaptiveQuality, setQualityMode } from '../../../src/tweaks/qualityPresets';

const levaMocks = vi.hoisted(() => ({ setQuality: vi.fn() }));
vi.mock('leva', () => ({ useControls: () => [{ quality: 'auto' }, levaMocks.setQuality] }));

vi.mock('../../../src/components/hud/CellNucleusPortrait', () => ({
  default: () => <div data-testid="cell-nucleus-portrait" />,
}));

import type { Cell, EnrichmentSourceStatus } from '@cknerv/types';
import StatusStrip, { PhoneMenuContent } from '../../../src/components/hud/StatusStrip';
import PanelSheet from '../../../src/components/hud/PanelSheet';
import CellDetailPanel from '../../../src/components/hud/CellDetailPanel';
import { CellNameChip } from '../../../src/components/hud/CellConstellationMarks';
import { createCellConstellationHandles } from '../../../src/components/hud/cellConstellationFrame';
import { PlateFact } from '../../../src/components/hud/primitives';
import { setStageCellsDisclosed } from '../../../src/components/hud/stageCellsDisclosure';
import {
  HUD_COLORS,
  HUD_THEME_STYLE_ID,
  HUD_TYPE,
  TOUCH_TARGET_MIN_PX,
  injectHudTheme,
} from '../../../src/components/hud/hudTheme';
import { COARSE_POINTER_QUERY } from '../../../src/hooks/useCoarsePointer';

const panels = [
  { id: 'chain', code: 'CKB·01', label: 'COMMON KNOWLEDGE BASE', visible: true, defaultVisible: true },
  { id: 'pulse', code: 'ECG·04', label: 'PULSE', visible: true, defaultVisible: true },
];

/** jsdom answers no media query at all unless one is installed. `coarse`
 *  decides what `(pointer: coarse)` reports; every other query stays false,
 *  which is what jsdom already meant by having none. */
function installPointerMedia(coarse: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === COARSE_POINTER_QUERY ? coarse : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  setQualityMode('auto');
  setAdaptiveQuality('high');
  setCellDisplayMode('auto');
  setCellDisplayLimit(CELL_DISPLAY_MAX);
  // Reach is a question about the row a hand is actually pointing at, and the
  // cap control is in that row once the quality rail has been used
  // (`stageCellsDisclosure.ts`). Said out loud rather than inherited from the
  // manual cap `setCellDisplayLimit` above happens to leave behind.
  setStageCellsDisclosed(true);
});
afterEach(() => {
  cleanup();
  setStageCellsDisclosed(false);
  vi.unstubAllGlobals();
});

describe('touch reach in the top bar', () => {
  it('gives every bar control the reach class, and none of them a bigger box', () => {
    // Measured on an 11" iPad in landscape: all eleven controls under 44 pt,
    // the worst of them 23 x 18 px. The row has 77 px of headroom before it
    // folds, so nothing here may grow its own WIDTH — the reach is a
    // pseudo-element and the layout is untouched.
    installPointerMedia(true);
    const { container } = render(
      <StatusStrip
        panelControls={panels}
        onPanelVisibilityChange={() => {}}
        build={{ version: '1.0.4@abc1234', href: 'https://example.invalid' }}
        enrichmentSource={{ source: 'ckbadger', status: 'ready', capabilities: [] }}
      />,
    );
    const reachable = container.querySelectorAll('.cknerv-touch-target');
    // The build chip, the PANELS toggle, AUTO/MAN, four quality options and
    // the ckbadger link.
    expect(reachable.length).toBeGreaterThanOrEqual(7);
    reachable.forEach((el) => {
      // Every one of them must be positioned, or the pseudo-element resolves
      // against some ancestor and lands somewhere else entirely. The theme
      // rule says so for the class; this pins that nothing overrides it with
      // an inline `position: static`.
      const inline = (el as HTMLElement).style.position;
      expect(inline === '' || inline === 'relative' || inline === 'absolute').toBe(true);
    });
  });

  it('states the reach once, in the theme, and only for a coarse pointer', () => {
    const document_ = document.implementation.createHTMLDocument('t');
    injectHudTheme(document_);
    const css = document_.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';
    expect(css).toContain('@media (pointer: coarse)');
    expect(css).toContain('.cknerv-touch-target{position:relative}');
    // Height only. A wider box would overlap the neighbour — H, M and L stand
    // 23 px apart — and pressing one letter to get another is worse than a
    // small target.
    expect(css).toContain(`height:${TOUCH_TARGET_MIN_PX}px`);
    expect(css).toMatch(/\.cknerv-touch-target::after\{[^}]*left:0;right:0/);
    expect(css).not.toMatch(/\.cknerv-touch-target::after\{[^}]*width:/);
  });

  it('lets the panel menu simply BE the size a hand needs', () => {
    // Unlike the bar's own controls this row can grow: the dropdown exists
    // between two taps and is placed over the scene.
    const { container } = render(
      <StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} />,
    );
    fireEvent.click(container.querySelector('[data-panel-visibility-toggle]')!);
    const row = container.querySelector('[data-panel-control="chain"]') as HTMLElement;
    expect(row.style.height).toBe(`${TOUCH_TARGET_MIN_PX}px`);
  });
});

describe('the stage-cells cap is settable by hand', () => {
  /** jsdom implements no `PointerEvent`, so `fireEvent.pointerDown` degrades
   *  to a bare `Event` and drops `clientX` — which is the whole input here. A
   *  `MouseEvent` typed `pointerdown` carries it, and React reads the native
   *  event either way. */
  function press(el: HTMLElement, type: string, clientX: number): void {
    fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX }));
  }

  /** The invisible range input over the track, with a track-sized box. */
  function slider(container: HTMLElement, width = 64): HTMLInputElement {
    const input = container.querySelector('.cknerv-cell-display-slider') as HTMLInputElement;
    input.getBoundingClientRect = () => ({
      x: 100, y: 0, left: 100, right: 100 + width, top: 0, bottom: 18,
      width, height: 18, toJSON: () => ({}),
    }) as DOMRect;
    input.setPointerCapture = () => {};
    input.hasPointerCapture = () => true;
    return input;
  }

  it('sets the cap from where the pointer landed on the track', () => {
    // WebKit does not jump a range input's thumb to a track click — it wants
    // the THUMB grabbed — and this thumb is `opacity: 0` on a 64 px track, so
    // on an iPad the control held an invisible grip nobody could find.
    installPointerMedia(true);
    const { container } = render(
      <StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} cellCount={CELL_DISPLAY_MAX} cellCapacity={CELL_DISPLAY_MAX} />,
    );
    const input = slider(container);
    press(input, 'pointerdown', 100);
    const atFloor = getCellDisplayRuntimeSnapshot().manualLimit;

    press(input, 'pointerdown', 164);
    expect(getCellDisplayRuntimeSnapshot().manualLimit).toBe(CELL_DISPLAY_MAX);
    expect(getCellDisplayRuntimeSnapshot().manualLimit).toBeGreaterThan(atFloor);

    // …and a drag keeps setting it while the pointer is captured.
    press(input, 'pointerdown', 100);
    press(input, 'pointermove', 132);
    const midway = getCellDisplayRuntimeSnapshot().manualLimit;
    expect(midway).toBeGreaterThan(atFloor);
    expect(midway).toBeLessThan(CELL_DISPLAY_MAX);
  });

  it('clamps to the track and never past it', () => {
    installPointerMedia(true);
    const { container } = render(
      <StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} cellCount={CELL_DISPLAY_MAX} cellCapacity={CELL_DISPLAY_MAX} />,
    );
    const input = slider(container);
    press(input, 'pointerdown', 3000);
    expect(getCellDisplayRuntimeSnapshot().manualLimit).toBe(CELL_DISPLAY_MAX);
    press(input, 'pointerdown', -3000);
    expect(getCellDisplayRuntimeSnapshot().manualLimit).toBeLessThan(CELL_DISPLAY_MAX);
  });

  it('grows the grab box for a finger and leaves the mouse its hairline', () => {
    // The rail, the ticks and the cap marker are unmoved either way: the box
    // that grows paints nothing.
    installPointerMedia(true);
    const coarse = render(<StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} />);
    expect(
      (coarse.container.querySelector('.cknerv-cell-display-slider') as HTMLElement).style.height,
    ).toBe(`${TOUCH_TARGET_MIN_PX}px`);
    cleanup();

    installPointerMedia(false);
    const fine = render(<StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} />);
    expect(
      (fine.container.querySelector('.cknerv-cell-display-slider') as HTMLElement).style.height,
    ).toBe('100%');
  });

  it('keeps the gesture, so a scrolling ancestor cannot take the cap away', () => {
    installPointerMedia(true);
    const { container } = render(<StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} />);
    const input = container.querySelector('.cknerv-cell-display-slider') as HTMLElement;
    expect(input.style.touchAction).toBe('none');
  });
});

// ——— T17 (F9, F11, D-11): a phone's reach and its type floor ——————————————
//
// Every control on a phone surface reaches 44 x 44 (the glyph may be smaller),
// and the phone's own surfaces read at nothing under `HUD_TYPE.section`. The
// panels inside a sheet are zoomed collapsed desktop panels (D-6) and are not
// asked here; MENU, the sheet's chrome, the plates, the chip and the cards are.

/** Each text node's nearest stated size (a `fontSize`, or the size inside a
 *  `font:` shorthand). jsdom lays nothing out, so this is the source's word. */
function statedSizes(root: HTMLElement): Array<{ text: string; px: number }> {
  const out: Array<{ text: string; px: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    if (text === '') continue;
    let px = 0;
    for (let element: HTMLElement | null = node.parentElement; element && element !== root.parentElement; element = element.parentElement) {
      const stated = element.style.fontSize || (/(\d+(?:\.\d+)?)px/.exec(element.style.font)?.[1] ?? '');
      if (stated) { px = Number.parseFloat(stated); break; }
    }
    out.push({ text, px });
  }
  return out;
}

const px = (value: string) => Number.parseFloat(value) || 0;

/** A control's reach as its styles state it: 44 tall by its own height or the
 *  theme's coarse-pointer reach (`.cknerv-touch-target`), and 44 wide by its
 *  width, its stated minimum, the row it fills, or a word of eight characters
 *  at the floor (8 x 10.5 x 0.54 em = 45 px of mono). */
function reach(el: HTMLElement): { tall: boolean; wide: boolean } {
  const tall = el.classList.contains('cknerv-touch-target')
    || px(el.style.height) >= TOUCH_TARGET_MIN_PX
    || px(el.style.minHeight) >= TOUCH_TARGET_MIN_PX;
  const wide = px(el.style.width) >= TOUCH_TARGET_MIN_PX
    || px(el.style.minWidth) >= TOUCH_TARGET_MIN_PX
    || el.style.width === '100%'
    || (el.textContent?.trim().length ?? 0) >= 8;
  return { tall, wide };
}

const ckbadger: EnrichmentSourceStatus = { source: 'ckbadger', status: 'ready', capabilities: [], lag_blocks: 0 };

function menu() {
  return render(
    <PhoneMenuContent
      build={{ version: '1.1.1@40376a8', href: 'https://example.invalid' }}
      cellCount={CELL_DISPLAY_MAX}
      cellCapacity={CELL_DISPLAY_MAX}
      enrichmentSource={ckbadger}
      actions={<a className="cknerv-hud-link cknerv-touch-target" href="https://web5.info">WEB5.INFO</a>}
      panelControls={[
        { id: 'sound', code: 'SND·06', label: 'JUKEBOX', visible: true, defaultVisible: true },
        { id: 'stage', code: 'STAGE·07', label: 'STAGE SAMPLE', visible: false, defaultVisible: false },
        { id: 'render', code: 'GL·08', label: 'RENDER STATS', visible: false, defaultVisible: false },
      ]}
      onOpenInstrument={() => {}}
    />,
  );
}

describe('a phone\'s reach and type floor (T17)', () => {
  it('MENU reads at nothing under the floor: BUILD, the chip, the product\'s link, STAGE CELLS, OPEN', () => {
    installPointerMedia(true);
    setCellDisplayMode('manual');
    const { container } = menu();
    expect(container.querySelector('[data-phone-menu-row="stage-cells"]')).not.toBeNull();
    const sizes = statedSizes(container);
    for (const word of ['BUILD', '1.1.1@40376a8', 'CKBADGER', 'READY · LAG 0', 'WEB5.INFO', 'STAGE CELLS', 'AUTO', 'MAN', 'OPEN', 'SND·06']) {
      const found = sizes.filter((entry) => entry.text === word || entry.text.startsWith(word));
      if (found.length === 0) continue;
      for (const entry of found) expect(entry.px, `${entry.text}`).toBeGreaterThanOrEqual(HUD_TYPE.section);
    }
    expect(sizes.filter((entry) => entry.px < HUD_TYPE.section)).toEqual([]);
    expect(sizes.length).toBeGreaterThan(12);
  });

  it('every control in MENU is a hand\'s reach on both axes', () => {
    installPointerMedia(true);
    setCellDisplayMode('manual');
    const { container } = menu();
    const controls = Array.from(container.querySelectorAll<HTMLElement>('a[href], button, input'));
    expect(controls.length).toBeGreaterThan(9);
    const short = controls
      .map((el) => ({ el, ...reach(el) }))
      .filter(({ el, tall, wide }) => !tall || (!wide && el.tagName !== 'INPUT'))
      .map(({ el }) => el.getAttribute('aria-label') ?? el.textContent);
    expect(short).toEqual([]);
    // The two that were narrower than a finger.
    const link = container.querySelector<HTMLElement>('[data-enrichment-chip] a')!;
    expect(link.style.minWidth).toBe(`${TOUCH_TARGET_MIN_PX}px`);
    const auto = container.querySelector<HTMLElement>('.cknerv-cell-display-auto')!;
    expect(auto.style.minWidth).toBe(`${TOUCH_TARGET_MIN_PX}px`);
  });

  it('leaves the desktop bar\'s own chips their rungs and their reach', () => {
    installPointerMedia(true);
    const { container } = render(
      <StatusStrip
        panelControls={panels}
        onPanelVisibilityChange={() => {}}
        build={{ version: '1.0.4@abc1234', href: 'https://example.invalid' }}
        enrichmentSource={ckbadger}
      />,
    );
    const build = container.querySelector<HTMLElement>('[data-build-chip]')!;
    expect(build.style.fontSize).toBe(`${HUD_TYPE.label}px`);
    expect((build.firstElementChild as HTMLElement).style.fontSize).toBe(`${HUD_TYPE.micro}px`);
    expect(container.querySelector<HTMLElement>('[data-enrichment-chip]')!.style.fontSize).toBe(`${HUD_TYPE.tech}px`);
    expect(container.querySelector<HTMLElement>('[data-enrichment-chip] a')!.style.minWidth).toBe('');
  });

  it('stands the sheet\'s close above the body it hangs into, and inside the sheet on its side', () => {
    const sheet = (dock: 'bottom' | 'right') => render(
      <PanelSheet
        id="menu"
        dock={dock}
        top={44}
        floor={60}
        describe={() => ({ label: 'MENU', closeTitle: 'Close MENU', accent: HUD_COLORS.cyanWire })}
        onClose={() => {}}
        reducedMotion
      >
        {() => <div role="menu">rows</div>}
      </PanelSheet>,
    );
    for (const dock of ['bottom', 'right'] as const) {
      const { container, unmount } = sheet(dock);
      const close = container.querySelector<HTMLElement>('[data-phone-sheet-close]')!;
      expect(close.style.zIndex).toBe('4');
      expect(close.style.width).toBe('44px');
      expect(close.style.height).toBe('44px');
      // Hung over the stage under the stage's sheet; on its side, never over
      // the bar it starts under.
      expect(close.style.top).toBe(dock === 'right' ? '0px' : '-8px');
      const button = close.querySelector<HTMLElement>('button[aria-label="close"]')!;
      expect(button.style.width).toBe('44px');
      expect(button.style.height).toBe('44px');
      unmount();
    }
  });

  it('stands the braid\'s close above its square on a phone, and leaves the desktop\'s stacking alone', () => {
    const cell: Cell = {
      id: 4242, born_at_ms: 0, death_at_ms: null, birth_block: 16204800,
      tag: 'wallet', pos_seed: [0, 0, 0],
      out_point: { tx_hash: '0x' + 'ab'.repeat(32), index: 2 },
      capacity: 12300000000, data_hex: '0xdeadbeef', data_bytes: 4,
      content_hash: '0x' + '11'.repeat(32), lock_kind: 'omnilock', asset_kind: 'xudt',
      lock_shape_seed: [1, 2], type_shape_seed: null, data_shape_seed: [3, 4],
    };
    const closeSpan = (container: HTMLElement) => container
      .querySelector('[data-cell-panel-head="specimen"] button[aria-label="close"]')!.parentElement as HTMLElement;
    const phone = render(
      <CellDetailPanel cell={cell} handles={createCellConstellationHandles()} phone={{ specimenWidth: 158, readingWidth: 377, chipMaxWidth: 377 }} onClose={() => {}} />,
    );
    expect(closeSpan(phone.container).style.zIndex).toBe('2');
    phone.unmount();
    const desktop = render(<CellDetailPanel cell={cell} handles={createCellConstellationHandles()} onClose={() => {}} />);
    expect(closeSpan(desktop.container).style.zIndex).toBe('');
    expect(closeSpan(desktop.container).getAttribute('style')).toBe('margin-left: auto; position: relative; width: 0px; height: 0px;');
  });

  it('prints the name chip\'s Han word and outpoint at the floor on a phone, and at their rung elsewhere', () => {
    const chip = (maxWidth?: number) => render(
      <CellNameChip handles={createCellConstellationHandles()} id={4242} outpoint="0x1295…b254e3c0#8" live lifetime="3H 12M" onClose={() => {}} maxWidth={maxWidth} />,
    );
    const phone = chip(377);
    expect(statedSizes(phone.container).filter((entry) => entry.px < HUD_TYPE.section)).toEqual([]);
    phone.unmount();
    const desktop = chip();
    const sizes = Object.fromEntries(statedSizes(desktop.container).map((entry) => [entry.text, entry.px]));
    expect(sizes['细胞']).toBe(HUD_TYPE.label);
    expect(sizes['0x1295…b254e3c0#8']).toBe(HUD_TYPE.label);
  });

  it('lights a phone fact under a hovering pointer or a keyboard\'s focus, never after a tap', () => {
    const { container } = render(
      <PlateFact accent={HUD_COLORS.cyanWire} label="LOCK" value="UNLISTED" onActivate={() => {}} />,
    );
    const fact = container.querySelector<HTMLElement>('button[data-plate-fact]')!;
    const enter = (pointerType: string) => {
      const event = new MouseEvent('pointerover', { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      fireEvent(fact, event);
    };
    const leave = () => fireEvent(fact, new MouseEvent('pointerout', { bubbles: true }));
    enter('touch');
    expect(fact.getAttribute('data-hud-fact-rail')).toBe('true');
    // A tap focuses the button; that focus is not one a reader asked to see.
    const matches = vi.spyOn(fact, 'matches').mockImplementation((selector: string) => selector !== ':focus-visible');
    fireEvent.focus(fact);
    expect(fact.getAttribute('data-hud-fact-rail')).toBe('true');
    fireEvent.blur(fact);
    leave();
    enter('mouse');
    expect(fact.getAttribute('data-hud-fact-rail')).toBe('hot');
    leave();
    expect(fact.getAttribute('data-hud-fact-rail')).toBe('true');
    // A keyboard's focus lights it.
    matches.mockImplementation((selector: string) => selector === ':focus-visible');
    fireEvent.focus(fact);
    expect(fact.getAttribute('data-hud-fact-rail')).toBe('hot');
  });
});
