import { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  getQualityRuntimeSnapshot,
  setAdaptiveQuality,
  setAdaptiveQualityLocked,
  setQualityMode,
} from '../../../src/tweaks/qualityPresets';
import {
  CELL_DISPLAY_MAX,
  getCellDisplayRuntimeSnapshot,
  setCellDisplayLimit,
  setCellDisplayMode,
} from '../../../src/tweaks/cellDisplay';

const levaMocks = vi.hoisted(() => ({
  setQuality: vi.fn(),
}));

vi.mock('leva', () => ({
  useControls: () => [{ quality: 'auto' }, levaMocks.setQuality],
}));

import type { EnrichmentSourceStatus } from '@cknerv/types';
import StatusStrip, {
  ENRICHMENT_CAUSE_MEASURE,
  enrichmentFaultCause,
  PhoneMenuContent,
  QUALITY_DIAMOND_PX,
  qualityDiamondSeat,
  qualityDiamondTransition,
} from '../../../src/components/hud/StatusStrip';
import {
  getStageCellsDisclosed,
  setStageCellsDisclosed,
} from '../../../src/components/hud/stageCellsDisclosure';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';

/** jsdom hands inline colours back as `rgb()`. */
function rgbOf(hex: string): string {
  const h = hex.replace('#', '');
  const channel = (at: number) => parseInt(h.slice(at, at + 2), 16);
  return `rgb(${channel(0)}, ${channel(2)}, ${channel(4)})`;
}

/** Four panels sitting exactly where they ship — the out-of-the-box state, and
 *  the one the control has to read as "nothing has been changed". */
const panelControls = [
  { id: 'chain', code: 'CKB·01', label: 'COMMON KNOWLEDGE BASE', visible: true, defaultVisible: true },
  { id: 'pulse', code: 'ECG·04', label: 'PULSE', visible: true, defaultVisible: true },
  { id: 'cells', code: 'CELL·03', label: 'CELL MESH', visible: true, defaultVisible: true },
  { id: 'peers', code: 'PEER·02', label: 'PEER MESH', visible: true, defaultVisible: true },
];

/** …and the roster the HUD actually ships: two dev instruments OFF by default,
 *  so the honest reading of a fresh load is 5 of 7 and NOT diverged. */
const shippedPanelControls = [
  ...panelControls,
  { id: 'dao', code: 'DAO·05', label: 'NERVOS DAO', visible: true, defaultVisible: true },
  { id: 'stage', code: 'STAGE·07', label: 'STAGE SAMPLE', visible: false, defaultVisible: false },
  { id: 'render', code: 'GL·08', label: 'RENDER STATS', visible: false, defaultVisible: false },
];

beforeEach(() => {
  setQualityMode('auto');
  setAdaptiveQuality('high');
  setCellDisplayLimit(CELL_DISPLAY_MAX);
  setCellDisplayMode('auto');
  // The bar boots WITHOUT the cap control and the quality rail is the door to
  // it (`stageCellsDisclosure.ts`). Everything below this line is about the
  // row's content rather than about that door, so these tests are handed the
  // row a reader has opened; the door itself is the block at the bottom of
  // this file.
  setStageCellsDisclosed(true);
  levaMocks.setQuality.mockClear();
});

afterEach(() => {
  cleanup();
  setQualityMode('auto');
  setAdaptiveQuality('high');
  setCellDisplayLimit(CELL_DISPLAY_MAX);
  setCellDisplayMode('auto');
  setStageCellsDisclosed(false);
});

describe('StatusStrip', () => {
  it('is memoized with the default prop comparison', () => {
    const exported = StatusStrip as unknown as { $$typeof?: symbol; compare?: unknown };
    expect(exported.$$typeof).toBe(Symbol.for('react.memo'));
    expect(exported.compare == null).toBe(true);
  });

  it('shows the wordmark', () => {
    const { container } = render(<StatusStrip />);
    const root = container.firstElementChild as HTMLElement;
    expect(container.textContent).toContain('CKNERV');
    expect(container.querySelector('[data-cknerv-brand-mark]')).not.toBeNull();
    expect((container.querySelector('[data-status-brand]') as HTMLElement).style.fontWeight).toBe('500');
    expect((container.querySelector('[data-status-brand]') as HTMLElement).style.letterSpacing).toBe('4.2px');
    expect(root.dataset.statusLayout).toBe('wide');
    expect(root.style.height).toBe('36px');
    expect(container.querySelector('[data-status-uptime]')).toBeNull();
    expect(container.querySelector('[data-status-accent-rail]')).not.toBeNull();
  });
  it('includes the compact mark in the hidden measurement probe', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(<StatusStrip probe probeRef={ref} />);
    expect(container.querySelector('[data-status-probe="true"] [data-cknerv-brand-mark]')).not.toBeNull();
    expect(container.textContent).toContain('CKNERV');
  });
  it.each([
    { layout: 'wide', compact: false },
    { layout: 'compact', compact: true },
  ])('omits the overall status indicator and session uptime in the $layout layout', ({ compact }) => {
    const { container } = render(<StatusStrip compact={compact} />);
    expect(container.textContent).not.toContain('状态');
    expect(container.textContent).not.toContain('NOMINAL');
    expect(container.querySelector('[data-status-indicator]')).toBeNull();
    expect(container.querySelector('[data-status-level-chip]')).toBeNull();
    expect(container.querySelector('[data-status-summary]')).toBeNull();
    expect(container.querySelector('[data-dot]')).toBeNull();
    expect(container.querySelector('[data-status-uptime]')).toBeNull();
    expect(container.textContent).not.toMatch(/UP \d+:\d{2}:\d{2}/);
  });
  it('renders the build version as a commit link beside the wordmark', () => {
    render(
      <StatusStrip
        build={{ version: '1.0.1@61922ba', href: 'https://github.com/janx/cknerv/commit/61922ba' }}
      />,
    );
    const link = screen.getByRole('link', { name: '1.0.1@61922ba' });
    expect(link.getAttribute('href')).toBe('https://github.com/janx/cknerv/commit/61922ba');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer');
    expect(link.textContent).toBe('BUILD1.0.1@61922ba');
  });

  it('omits the build link when no build prop is given', () => {
    const { queryByRole } = render(<StatusStrip />);
    expect(queryByRole('link')).toBeNull();
  });

  it('places the panel menu after the build and controls panels independently', () => {
    const onPanelVisibilityChange = vi.fn();
    const { container } = render(
      <StatusStrip
        build={{ version: '1.0.1@61922ba', href: 'https://github.com/janx/cknerv/commit/61922ba' }}
        panelControls={panelControls}
        onPanelVisibilityChange={onPanelVisibilityChange}
      />,
    );
    const primary = container.querySelector('[data-status-primary]') as HTMLElement;
    const build = screen.getByRole('link', { name: '1.0.1@61922ba' });
    const control = container.querySelector('[data-panel-visibility-control]') as HTMLElement;
    const toggle = screen.getByRole('button', {
      name: 'Configure HUD panels, 4 of 4 visible',
    });

    expect(build.nextElementSibling).toBe(control);
    expect(primary.contains(toggle)).toBe(true);
    expect(control.style.display).toBe('flex');
    expect(control.style.alignItems).toBe('center');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('menu', { name: 'HUD panels' })).not.toBeNull();

    const chainToggle = screen.getByRole('menuitemcheckbox', {
      name: 'COMMON KNOWLEDGE BASE panel',
    });
    expect(chainToggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(chainToggle);
    expect(onPanelVisibilityChange).toHaveBeenCalledWith('chain', false);
  });

  // C-6: the PANELS menu and the STAGE CELLS chip arrive in place on `reveal`
  // and leave on `flip` (`usePresence`), instead of cutting in and out.
  it('lets the panels menu arrive on reveal and leave on flip, inert while it fades', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<StatusStrip panelControls={panelControls} onPanelVisibilityChange={() => {}} />);
      const toggle = screen.getByRole('button', { name: 'Configure HUD panels, 4 of 4 visible' });
      const menu = () => container.querySelector<HTMLElement>('[data-panel-visibility-menu]');
      const gauge = () => container.querySelector<HTMLElement>('[data-panel-visibility-menu-gauge]');
      expect(menu()).toBeNull();

      fireEvent.click(toggle);
      expect(menu()?.dataset.presence).toBe('entering');
      expect(menu()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
      expect(gauge()?.style.animation).toBe(menu()?.style.animation);

      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      // Still in the document for its fade: dark, on the exit's rung, taking
      // no pointer and out of the accessibility tree.
      expect(menu()?.dataset.presence).toBe('leaving');
      expect(menu()?.style.opacity).toBe('0');
      expect(menu()?.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
      expect(menu()?.style.pointerEvents).toBe('none');
      expect(menu()?.getAttribute('aria-hidden')).toBe('true');
      expect(screen.queryByRole('menu', { name: 'HUD panels' })).toBeNull();
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(menu()).toBeNull();
      expect(gauge()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a disclosed STAGE CELLS chip light in place, and one standing at the first frame arrive with the page', () => {
    setStageCellsDisclosed(false);
    const { container } = render(<StatusStrip cellCount={5_000} />);
    const chip = () => container.querySelector<HTMLElement>('[data-cell-display-control]');
    expect(chip()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'High render quality' }));
    expect(chip()?.dataset.presence).toBe('entering');
    expect(chip()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    cleanup();

    setStageCellsDisclosed(true);
    const standing = render(<StatusStrip cellCount={5_000} />);
    const already = standing.container.querySelector<HTMLElement>('[data-cell-display-control]');
    expect(already?.dataset.presence).toBe('standing');
    expect(already?.style.animation).toBe('');
  });

  it('stands the panel menu where all of it is on the screen', () => {
    // The phone review's 393 × 659 page: the toggle at x 192–270 and a 244 px
    // menu that ended 43 px past the right edge. Placed (`menuPlacement.ts`),
    // it flips to the toggle's right edge, caps its height at the room below
    // it and scrolls the rest. (Measured on the old three-row phone strip;
    // the folded bar wears the same toggle and the same rule.)
    vi.stubGlobal('innerWidth', 393);
    vi.stubGlobal('innerHeight', 659);
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function measured(this: HTMLElement) {
      if (!this.hasAttribute('data-panel-visibility-control')) return original.call(this);
      return {
        x: 192, y: 4, left: 192, top: 4, right: 270, bottom: 26, width: 78, height: 22,
        toJSON: () => ({}),
      } as DOMRect;
    };
    try {
      const { container } = render(
        <StatusStrip panelControls={panelControls} onPanelVisibilityChange={() => {}} compact />,
      );
      fireEvent.click(container.querySelector('[data-panel-visibility-toggle]') as HTMLElement);
      const menu = container.querySelector('[data-panel-visibility-menu]') as HTMLElement;
      // The folded bar is 64 px and the menu hangs one px above its floor:
      // top 4 + 63.
      expect(menu.style.left).toBe(`${270 - 244 - 192}px`);
      expect(menu.style.maxHeight).toBe(`${659 - 8 - (4 + 63)}px`);
      expect(menu.style.overflowY).toBe('auto');
      expect(menu.style.overflowX).toBe('hidden');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
      vi.unstubAllGlobals();
    }
  });

  it('reads the shipped roster as the default, not as a divergence', () => {
    // `5/7` IS the out-of-the-box state — two dev instruments ship hidden — and
    // the control painted it chrome orange, "you diverged", on every fresh
    // load, beside a BUILD chip whose rail is also orange (report A, A-2).
    const { container, rerender } = render(
      <StatusStrip
        panelControls={shippedPanelControls}
        onPanelVisibilityChange={() => {}}
      />,
    );
    const toggle = () => container.querySelector('[data-panel-visibility-toggle]') as HTMLElement;
    expect(toggle().textContent).toContain('5/7');
    expect(toggle().style.color).toBe(rgbOf(HUD_COLORS.cyanWire));

    // Hiding a panel that ships shown IS a divergence…
    rerender(
      <StatusStrip
        panelControls={shippedPanelControls.map((panel) => (
          panel.id === 'cells' ? { ...panel, visible: false } : panel
        ))}
        onPanelVisibilityChange={() => {}}
      />,
    );
    expect(toggle().style.color).toBe(rgbOf(HUD_COLORS.orange));

    // …and so is showing one that ships hidden, which a count of visible
    // panels reads as MORE default rather than less.
    rerender(
      <StatusStrip
        panelControls={shippedPanelControls.map((panel) => (
          panel.id === 'render' ? { ...panel, visible: true } : panel
        ))}
        onPanelVisibilityChange={() => {}}
      />,
    );
    expect(toggle().textContent).toContain('6/7');
    expect(toggle().style.color).toBe(rgbOf(HUD_COLORS.orange));
  });

  it('uses a prioritized two-row layout when horizontal space is constrained', () => {
    const { container } = render(
      <StatusStrip
        build={{ version: '1.0.1@61922ba', href: 'https://github.com/janx/cknerv/commit/61922ba' }}
        panelControls={panelControls}
        onPanelVisibilityChange={() => {}}
        compact
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    const controls = container.querySelector('[data-status-controls]') as HTMLElement;

    expect(root.dataset.statusLayout).toBe('compact');
    expect(root.style.display).toBe('grid');
    expect(root.style.height).toBe('64px');
    expect(controls.style.overflowX).toBe('auto');
    expect(screen.getByRole('link', { name: '1.0.1@61922ba' }).textContent).toBe('BUILD1.0.1@61922ba');
    expect(screen.getByRole('button', {
      name: 'Configure HUD panels, 4 of 4 visible',
    })).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Cell display count' })).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Render quality' })).not.toBeNull();
  });

  it('shows optional indexed-context freshness', () => {
    const { container } = render(
      <StatusStrip
        enrichmentSource={{
          source: 'ckbadger',
          status: 'stale',
          capabilities: ['cell_detail'],
          lag_blocks: 18,
          message: 'index is behind',
        }}
      />,
    );

    const chip = container.querySelector('[data-enrichment-chip]') as HTMLElement;
    expect(chip.dataset.enrichmentStatus).toBe('stale');
    // `18↓` read as "eighteen, down": an arrow is a DIRECTION mark in this HUD
    // and it was standing in for a noun (report A, A-13).
    // …and the fault's cause, which the chip prints now too (T34d).
    expect(chip.getAttribute('aria-label')).toBe('ckbadger stale · LAG 18 · index is behind');
    expect(chip.textContent).toContain('CKBADGERSTALE · LAG 18');
    expect(chip.textContent).not.toContain('↓');
    const sourceLink = within(chip).getByRole('link', { name: 'CKBADGER' });
    expect(sourceLink.getAttribute('href')).toBe('https://ckbadger.web5.info/');
    expect(sourceLink.getAttribute('target')).toBe('_blank');
    expect(sourceLink.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps source navigation out of canvas pointer and click handlers', () => {
    const onPointerDown = vi.fn();
    const onClick = vi.fn();
    render(
      <div onPointerDown={onPointerDown} onClick={onClick}>
        <StatusStrip
          enrichmentSource={{ source: 'ckbadger', status: 'ready', capabilities: [] }}
          compact
        />
      </div>,
    );
    const link = screen.getByRole('link', { name: 'CKBADGER' });
    fireEvent.pointerDown(link);
    fireEvent.click(link);
    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it.each([
    { layout: 'wide', compact: false },
    { layout: 'compact', compact: true },
  ])('places product-owned actions after source status in the $layout layout', ({ compact }) => {
    const { container } = render(
      <StatusStrip
        enrichmentSource={{ source: 'ckbadger', status: 'ready', capabilities: [] }}
        actions={<a href="https://web5.info/">WEB5.INFO</a>}
        compact={compact}
      />,
    );

    const source = container.querySelector('[data-enrichment-chip]') as HTMLElement;
    const actions = container.querySelector('[data-status-actions]') as HTMLElement;
    expect(source.nextElementSibling).toBe(actions);
    expect(within(actions).getByRole('link', { name: 'WEB5.INFO' })).not.toBeNull();
  });

  it('names the tier AUTO chose without lending it to the button beside it', () => {
    // The rail reads `AUTO(H) H M L`. It used to read `AUTO·H  H  M  L`, and
    // the suffix looked like the H button had escaped its own rail — `·` is
    // this HUD's separator between two peers, and the effective tier is not a
    // peer of the tier buttons, it is what AUTO chose (report A, A-13).
    setQualityMode('auto');
    setAdaptiveQuality('high');
    const { container } = render(<StatusStrip />);
    const auto = container.querySelector('[data-quality-option="auto"]') as HTMLElement;

    expect(auto.textContent).toBe('AUTO(H)');
    expect(auto.textContent).not.toContain('·');
  });

  it('offers a tiered AUTO Cell cap with an immediate manual slider override', () => {
    const { container } = render(
      <StatusStrip cellCount={5_000} />,
    );
    const control = screen.getByRole('group', { name: 'Cell display count' });
    const automatic = within(control).getByRole(
      'button',
      { name: 'Automatic cell count' },
    );
    const slider = within(control).getByRole(
      'slider',
      { name: 'Displayed cell limit' },
    ) as HTMLInputElement;

    expect(automatic.getAttribute('aria-pressed')).toBe('true');
    // AUTO is the fixed 12K structural budget (quality-independent);
    // the manual rail still spans the full 50K.
    expect(slider.value).toBe('77');
    expect(slider.max).toBe('229');
    expect(slider.getAttribute('aria-valuetext')).toContain('12,000 Cells');
    expect(control.getAttribute('data-cell-display-capacity')).toBe('50000');
    expect(control.getAttribute('data-cell-display-count')).toBe('5000');
    expect(control.getAttribute('data-cell-display-available')).toBe('5000');
    expect(control.querySelector('[data-cell-display-track]')).not.toBeNull();
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).toContain('5K');
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).not.toContain('SHOWN');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/12K');
    expect(automatic.textContent).toContain('AUTO');

    fireEvent.change(slider, { target: { value: '29' } });

    expect(getCellDisplayRuntimeSnapshot()).toEqual({
      mode: 'manual',
      manualLimit: 3_000,
    });
    expect(control.getAttribute('data-cell-display-mode')).toBe('manual');
    expect(control.getAttribute('data-cell-display-count')).toBe('3000');
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).toContain('3K');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/3K');
    expect(automatic.textContent).toContain('MAN');

    fireEvent.click(automatic);
    expect(getCellDisplayRuntimeSnapshot().mode).toBe('auto');
    expect(automatic.getAttribute('aria-pressed')).toBe('true');
    expect(automatic.textContent).toContain('AUTO');
  });

  it('says when the automatic tier has stopped being a live reading', () => {
    const { rerender } = render(
      <StatusStrip cellCount={5_000} />,
    );
    const control = screen.getByRole('group', { name: 'Cell display count' });
    const automatic = within(control).getByRole(
      'button',
      { name: 'Automatic cell count' },
    );

    expect(control.getAttribute('title')).toContain('adaptive HIGH cap');
    expect(automatic.getAttribute('title')).toContain('active · HIGH =');

    setAdaptiveQualityLocked(true);
    rerender(<StatusStrip cellCount={5_000} />);

    expect(control.getAttribute('title')).toContain('adaptive HIGH (locked) cap');
    expect(automatic.getAttribute('title')).toContain('active · HIGH (locked) =');
  });

  it('keeps a 50K manual range while AUTO respects a smaller server cap', () => {
    render(
      <StatusStrip
        cellCount={2_000}
        cellCapacity={2_000}
      />,
    );
    const control = screen.getByRole('group', { name: 'Cell display count' });
    const slider = within(control).getByRole(
      'slider',
      { name: 'Displayed cell limit' },
    ) as HTMLInputElement;

    expect(slider.max).toBe('229');
    expect(slider.value).toBe('19');
    expect(slider.getAttribute('aria-valuetext')).toContain('2,000 Cells');
    expect(control.getAttribute('data-cell-display-capacity')).toBe('50000');
    expect(control.getAttribute('data-cell-display-source-capacity')).toBe('2000');

    fireEvent.change(slider, { target: { value: '229' } });

    expect(getCellDisplayRuntimeSnapshot()).toEqual({
      mode: 'manual',
      manualLimit: 50_000,
    });
    expect(control.getAttribute('data-cell-display-limit')).toBe('50000');
    expect(control.getAttribute('data-cell-display-count')).toBe('2000');
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).toContain('2K');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/50K');
    expect(control.getAttribute('title')).toContain(
      'server currently retains 2,000',
    );
  });

  it('separates the shown count from the cap while exposing unused headroom', () => {
    render(
      <StatusStrip cellCount={2_700} />,
    );
    const control = screen.getByRole('group', { name: 'Cell display count' });
    const automatic = within(control).getByRole(
      'button',
      { name: 'Automatic cell count' },
    );
    const slider = within(control).getByRole(
      'slider',
      { name: 'Displayed cell limit' },
    ) as HTMLInputElement;

    fireEvent.change(slider, { target: { value: '59' } });

    expect(getCellDisplayRuntimeSnapshot()).toEqual({
      mode: 'manual',
      manualLimit: 7_500,
    });
    expect(control.getAttribute('data-cell-display-count')).toBe('2700');
    expect(control.getAttribute('data-cell-display-available')).toBe('2700');
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).toContain('2.7K');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/7.5K');
    expect(control.querySelector('[data-cell-display-headroom]')).not.toBeNull();
    expect(control.querySelector('[data-cell-display-shown-marker]')).not.toBeNull();
    expect(control.querySelector('[data-cell-display-cap-marker]')).not.toBeNull();
    expect(automatic.textContent).toContain('MAN');
    expect(slider.getAttribute('aria-valuetext')).toContain(
      '2,700 shown of 2,700 available',
    );

    fireEvent.change(slider, { target: { value: '53' } });

    expect(control.getAttribute('data-cell-display-count')).toBe('2700');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/6K');

    fireEvent.change(slider, { target: { value: '19' } });

    expect(control.getAttribute('data-cell-display-count')).toBe('2000');
    expect(
      control.querySelector('[data-cell-display-shown]')?.textContent,
    ).toContain('2K');
    expect(
      control.querySelector('[data-cell-display-cap]')?.textContent,
    ).toContain('/2K');
    expect(control.querySelector('[data-cell-display-headroom]')).toBeNull();
    expect(control.querySelector('[data-cell-display-shown-marker]')).toBeNull();
  });

  it('lets the shown count travel to its measure, the marks on its end ride it, and the cap answer the hand at once', () => {
    const travel = (edge: string) => `${edge} ${HUD_MOTION.enter}ms ${HUD_MOTION.enterEase}`;
    const { rerender } = render(<StatusStrip cellCount={2_700} />);
    const control = screen.getByRole('group', { name: 'Cell display count' });
    const slider = within(control).getByRole('slider', { name: 'Displayed cell limit' }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '59' } });   // a manual cap above what the stage holds
    const shown = () => control.querySelector<HTMLElement>('[data-cell-display-shown-fill]')!;
    const headroom = () => control.querySelector<HTMLElement>('[data-cell-display-headroom]')!;
    const bead = () => control.querySelector<HTMLElement>('[data-cell-display-shown-marker]')!;
    const cap = () => control.querySelector<HTMLElement>('[data-cell-display-cap-marker]')!;

    expect(shown().style.transition).toBe(travel('width'));
    expect(headroom().style.transition).toBe(travel('left'));
    expect(bead().style.transition).toBe(travel('left'));
    // The headroom starts where the fill ends and runs to the cap by its far
    // edge, so its two ends answer two different hands.
    expect(headroom().style.left).toBe(shown().style.width);
    expect(headroom().style.right).toBe(`${100 - parseFloat(cap().style.left)}%`);
    expect(headroom().style.width).toBe('');
    // The cap is the reader's own: no ease between the hand and its mark.
    expect(cap().style.transition).toBe('');

    // A new count moves the fill and its riders together, on the same rung.
    const before = shown().style.width;
    rerender(<StatusStrip cellCount={3_400} />);
    expect(shown().style.width).not.toBe(before);
    expect(headroom().style.left).toBe(shown().style.width);
    expect(bead().style.left).toBe(shown().style.width);
    expect(shown().style.transition).toBe(travel('width'));
  });

  it('lands the shown count at its measure when motion has been asked to stop', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      render(<StatusStrip cellCount={2_700} />);
      const control = screen.getByRole('group', { name: 'Cell display count' });
      fireEvent.change(within(control).getByRole('slider', { name: 'Displayed cell limit' }), { target: { value: '59' } });
      for (const mark of ['shown-fill', 'headroom', 'shown-marker']) {
        expect(control.querySelector<HTMLElement>(`[data-cell-display-${mark}]`)!.style.transition, mark).toBe('none');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('offers an always-visible auto/high/med/low render-quality control', () => {
    render(<StatusStrip />);
    const control = screen.getByRole('group', { name: 'Render quality' });
    const scoped = within(control);

    expect(control.querySelector('[data-quality-rail]')).not.toBeNull();
    expect(scoped.getAllByRole('button')).toHaveLength(4);
    expect(
      scoped.getByRole('button', { name: 'Auto render quality' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(scoped.getByRole('button', { name: 'High render quality' })).not.toBeNull();
    expect(scoped.getByRole('button', { name: 'Med render quality' })).not.toBeNull();
    expect(scoped.getByRole('button', { name: 'Low render quality' })).not.toBeNull();
    expect(scoped.getByRole('button', { name: 'High render quality' }).textContent).toBe('H');
    expect(scoped.getByRole('button', { name: 'Med render quality' }).textContent).toBe('M');
    expect(scoped.getByRole('button', { name: 'Low render quality' }).textContent).toBe('L');
    expect(control.getAttribute('data-quality-effective')).toBe('high');
  });

  // C-7: the mark under the chosen tier was a child of that tier's button, so a
  // choice unmounted it and mounted another under the next tier. One diamond
  // on the rail now, seated by `left` off the chosen tier's box, sliding on flip.
  describe('the QUALITY rail\'s one diamond', () => {
    const TIERS: Record<string, [number, number]> = {
      auto: [0, 40], high: [40, 23], med: [63, 23], low: [86, 23],
    };
    function laidOut() {
      // jsdom lays nothing out: each tier is given the box the bar gives it.
      const box = (el: HTMLElement, read: (tier: [number, number]) => number) => {
        const tier = TIERS[el.dataset?.qualityOption ?? ''];
        return tier ? read(tier) : 0;
      };
      vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return box(this, ([left]) => left); });
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return box(this, ([, width]) => width); });
      vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function () { return 0; });
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return box(this, () => 18); });
    }
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('seats it centred under a tier, its foot where the tier\'s foot was', () => {
      expect(qualityDiamondSeat({ offsetLeft: 40, offsetTop: 0, offsetWidth: 23, offsetHeight: 18 }, 0))
        .toEqual({ left: 51.5, top: 18 - QUALITY_DIAMOND_PX });
      // A phone's MENU lifts it 8 px inside a 44 px tier.
      expect(qualityDiamondSeat({ offsetLeft: 64, offsetTop: 0, offsetWidth: 44, offsetHeight: 44 }, 8))
        .toEqual({ left: 86, top: 44 - 8 - QUALITY_DIAMOND_PX });
      expect(qualityDiamondTransition(true, false))
        .toBe(`left ${HUD_MOTION.flip}ms ${HUD_MOTION.enterEase}, border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}, box-shadow ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
      expect(qualityDiamondTransition(false, false)).not.toContain('left');
      expect(qualityDiamondTransition(true, true)).not.toContain('left');
    });

    it('keeps one diamond on the rail across a choice, and slides that one by left on flip', () => {
      laidOut();
      render(<StatusStrip />);
      const rail = document.querySelector<HTMLElement>('[data-quality-rail]')!;
      const marks = () => Array.from(rail.querySelectorAll<HTMLElement>('[data-diamond-mark]'));
      expect(marks()).toHaveLength(1);
      const diamond = marks()[0];
      expect(diamond.parentElement).toBe(rail);
      expect(diamond.closest('button')).toBeNull();
      // Its first seat lands: nothing was chosen.
      expect(diamond.style.left).toBe('20px');
      expect(diamond.style.top).toBe(`${18 - QUALITY_DIAMOND_PX}px`);
      expect(diamond.style.transition).not.toContain('left');

      fireEvent.click(screen.getByRole('button', { name: 'Low render quality' }));
      expect(marks()).toEqual([diamond]);
      expect(diamond.style.left).toBe('97.5px');
      expect(diamond.style.transition).toContain(`left ${HUD_MOTION.flip}ms ${HUD_MOTION.enterEase}`);
      expect(diamond.dataset.qualityDiamond).toBe('low');

      fireEvent.click(screen.getByRole('button', { name: 'Auto render quality' }));
      expect(marks()).toEqual([diamond]);
      expect(diamond.style.left).toBe('20px');
    });

    it('lands it at the chosen tier when motion has been asked to stop', () => {
      laidOut();
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      render(<StatusStrip />);
      fireEvent.click(screen.getByRole('button', { name: 'Med render quality' }));
      const diamond = document.querySelector<HTMLElement>('[data-quality-rail] [data-diamond-mark]')!;
      expect(diamond.style.left).toBe('74.5px');
      expect(diamond.style.transition).not.toContain('left');
    });
  });

  it('applies a manual quality mode and synchronizes the developer control', () => {
    render(<StatusStrip />);
    const low = screen.getByRole('button', { name: 'Low render quality' });

    fireEvent.click(low);

    expect(levaMocks.setQuality).toHaveBeenCalledWith({ quality: 'low' });
    expect(getQualityRuntimeSnapshot()).toMatchObject({
      mode: 'low',
      effective: 'low',
      source: 'manual',
    });
    expect(low.getAttribute('aria-pressed')).toBe('true');
  });

  it('draws the panels control\'s two marks instead of typing them', () => {
    // `▦` and `▲`/`▼` — a menu icon and a disclosure caret, neither of them a
    // word, all three of them characters no face in `src/fonts` carries. The
    // button already states everything they mean: it carries its own
    // `aria-label` and an `aria-expanded`, so both marks are decoration and
    // both stay hidden.
    render(
      <StatusStrip
        panelControls={panelControls}
        onPanelVisibilityChange={() => {}}
      />,
    );
    const toggle = screen.getByRole('button', { name: /Configure HUD panels/ });

    expect(toggle.textContent).not.toMatch(/[\u25A6\u25B2\u25BC]/);
    expect(toggle.querySelector('[data-panel-grid-mark][aria-hidden="true"]')).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('[data-direction-mark]')?.getAttribute('data-direction-mark'))
      .toBe('down');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.querySelector('[data-direction-mark]')?.getAttribute('data-direction-mark'))
      .toBe('up');
  });
});

// ——— As a probe ————————————————————————————————————————————————————————
//
// The overlay no longer folds the bar at a screen width; it measures. What it
// measures is this same component rendered a second time, wide and hidden, at
// its natural width — the only thing that knows how much room one row wants is
// the row (`useStatusStripFold.ts`). These pins are the difference between a
// measurement and a second status bar: the probe must carry the row's content
// and none of its presence.
describe('the BUILD chip under a hand', () => {
  it('lights under a mouse, and a finger\'s tap leaves it unlit', () => {
    const { container } = render(
      <StatusStrip build={{ version: '1.3.0@6ad098e', href: 'https://example.invalid' }} />,
    );
    const build = container.querySelector<HTMLElement>('[data-build-chip]')!;
    const rest = build.style.borderLeftColor;
    const enter = (pointerType: string) => {
      const event = new MouseEvent('pointerover', { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      fireEvent(build, event);
    };
    const leave = () => fireEvent(build, new MouseEvent('pointerout', { bubbles: true }));
    // A tap enters and never leaves: it may not light the chip.
    enter('touch');
    expect(build.style.borderLeftColor).toBe(rest);
    leave();
    enter('mouse');
    expect(build.style.borderLeftColor).not.toBe(rest);
    leave();
    expect(build.style.borderLeftColor).toBe(rest);
  });
});

describe('StatusStrip as a probe', () => {
  const probeProps = {
    build: { version: '1.0.1@61922ba', href: 'https://github.com/janx/cknerv/commit/61922ba' },
    panelControls,
    onPanelVisibilityChange: () => {},
    cellCount: 5_000,
    enrichmentSource: {
      source: 'ckbadger',
      status: 'ready',
      capabilities: [] as string[],
      lag_blocks: 2,
    },
  } as const;

  it('measures the one row and is otherwise not there', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <StatusStrip {...probeProps} compact phone probe probeRef={ref} />,
    );
    const root = container.firstElementChild as HTMLElement;

    // Handed to the overlay, which has nothing else to measure.
    expect(ref.current).toBe(root);
    // A probe measures the ONE ROW by definition: `compact` and `phone` are
    // what the fold would DO, and a probe that folded with the strip could
    // never say there was room to unfold again.
    expect(root.dataset.statusLayout).toBe('wide');
    expect(root.style.height).toBe('36px');
    expect(root.dataset.statusProbe).toBe('true');
    // Its own class: every selector in this HUD, in its tests and in the live
    // drivers takes `.cknerv-status-strip` and must keep finding the strip a
    // reader can see.
    expect(root.className).toBe('cknerv-status-strip-probe');
    expect(root.getAttribute('role')).toBeNull();
    expect(root.getAttribute('aria-label')).toBeNull();
    expect(root.getAttribute('aria-hidden')).toBe('true');
    // `visibility: hidden` is the guard that does the work — not hit-tested,
    // not focusable, out of the accessibility tree — and it INHERITS, so the
    // controls' own `pointerEvents: 'auto'` cannot reach back through it.
    expect(root.style.visibility).toBe('hidden');
    expect(root.style.pointerEvents).toBe('none');
    // Natural width, not the page's: `right: 0` would stretch it to the
    // viewport and every measurement would come back as the viewport.
    expect(root.style.width).toBe('max-content');
    expect(root.style.right).toBe('auto');
    // The rail is the strip's edge against the stage. A hidden copy has no
    // edge to draw.
    expect(container.querySelector('[data-status-accent-rail]')).toBeNull();
  });

  it('carries the row\'s content without lending it to the reader', () => {
    const { container } = render(<StatusStrip {...probeProps} probe />);

    // Everything that makes the row as wide as it is, present and measurable…
    expect(container.querySelector('[data-cell-display-control]')).not.toBeNull();
    expect(container.querySelector('[data-render-quality-control]')).not.toBeNull();
    expect(container.querySelector('[data-panel-visibility-control]')).not.toBeNull();
    expect(container.querySelector('[data-enrichment-chip]')?.textContent)
      .toContain('CKBADGERREADY · LAG 2');
    expect(container.querySelector('[data-status-uptime]')).toBeNull();

    // …and none of it reachable: `aria-hidden` takes the whole subtree out of
    // the accessible tree, so a screen reader is told about ONE bar and a
    // keyboard has one set of controls to walk.
    expect(screen.queryByRole('group', { name: 'Cell display count' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Render quality' })).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('leaves the strip a reader sees exactly as it was', () => {
    const { container } = render(<StatusStrip {...probeProps} />);
    const root = container.querySelector('.cknerv-status-strip') as HTMLElement;

    expect(root.getAttribute('role')).toBe('navigation');
    expect(root.getAttribute('aria-label')).toBe('Dashboard controls');
    expect(root.dataset.statusProbe).toBeUndefined();
    expect(root.getAttribute('aria-hidden')).toBeNull();
    expect(root.style.visibility).toBe('');
    expect(root.style.width).toBe('');
    expect(root.style.right).toBe('0px');
    expect(container.querySelector('[data-status-accent-rail]')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: 'Dashboard controls' })).toBe(root);
  });
});
describe('the quality rail is the door to the stage-cells cap', () => {
  // `STAGE CELLS` is 279 px of a 1,079 px row and it is a control, not a
  // reading — a refinement of the tier chosen one module to its right, since
  // AUTO's cap IS that tier's. So the bar boots without it (user ruling,
  // 2026-09-10) and this block is the whole of how it comes and goes.
  const chip = (container: HTMLElement) => container
    .querySelector('[data-cell-display-control]');

  beforeEach(() => {
    setStageCellsDisclosed(false);
  });

  it('boots without the cap control and no reader has to dismiss it', () => {
    const { container } = render(<StatusStrip cellCount={5_000} />);

    expect(chip(container)).toBeNull();
    expect(container.textContent).not.toContain('STAGE CELLS');
    // …and the rail that opens it is exactly where it was.
    expect(screen.getByRole('group', { name: 'Render quality' })).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Auto render quality' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('brings it up on any tier, the one already chosen included', () => {
    const { container } = render(<StatusStrip cellCount={5_000} />);

    // AUTO is the tier under the diamond on a fresh page, and pressing it used
    // to be the one click in this rail that did nothing at all.
    fireEvent.click(screen.getByRole('button', { name: 'Auto render quality' }));
    expect(chip(container)).not.toBeNull();
    expect(getStageCellsDisclosed()).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Low render quality' })
        .getAttribute('aria-expanded'),
    ).toBe('true');

    // A tier that is not the one standing only ever opens it — a reader
    // walking H → M → L is choosing, not toggling a panel.
    fireEvent.click(screen.getByRole('button', { name: 'Low render quality' }));
    expect(chip(container)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Med render quality' }));
    expect(chip(container)).not.toBeNull();
  });

  it('puts it away on the tier that is already standing', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<StatusStrip cellCount={5_000} />);

      fireEvent.click(screen.getByRole('button', { name: 'Low render quality' }));
      expect(chip(container)).not.toBeNull();
      // Pressed again, and this time it IS the standing tier: the quality
      // setting does not move and the control retires — on the ladder's exit
      // rung, inert while it fades (C-6), then out of the row.
      fireEvent.click(screen.getByRole('button', { name: 'Low render quality' }));
      expect(chip(container)?.getAttribute('data-presence')).toBe('leaving');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(chip(container)).toBeNull();
      expect(getQualityRuntimeSnapshot().mode).toBe('low');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says what the next press does, and never promises a tidy-up it cannot make', () => {
    render(<StatusStrip cellCount={5_000} />);
    const auto = () => screen.getByRole('button', { name: 'Auto render quality' });

    expect(auto().getAttribute('title'))
      .toBe('Adaptive render quality — currently HIGH · and brings up STAGE CELLS');
    fireEvent.click(auto());
    expect(auto().getAttribute('title'))
      .toBe('Adaptive render quality — currently HIGH · press again to put STAGE CELLS away');

    // A manual cap pins the control in the bar, so the offer changes to the
    // reason it will not go.
    act(() => { setCellDisplayLimit(3_000); });
    expect(auto().getAttribute('title'))
      .toBe('Adaptive render quality — currently HIGH · STAGE CELLS stands while its cap is manual');
  });

  it('never lets a manual cap clamp the stage with nothing on screen saying so', () => {
    vi.useFakeTimers();
    try {
    const { container } = render(<StatusStrip cellCount={5_000} />);

    fireEvent.click(screen.getByRole('button', { name: 'Auto render quality' }));
    act(() => { setCellDisplayLimit(3_000); });
    // The reader asks for the bar back. The cap is not the automatic one any
    // more, so the control that set it stays — hiding it would leave the stage
    // drawing 3,000 of 5,000 Cells with no admission anywhere in the bar.
    fireEvent.click(screen.getByRole('button', { name: 'Auto render quality' }));
    expect(getStageCellsDisclosed()).toBe(false);
    expect(chip(container)).not.toBeNull();
    expect(chip(container)?.getAttribute('data-cell-display-mode')).toBe('manual');

    // …and the way out is the control's own AUTO: the cap goes back to the
    // number the tier beside it already names, and then it can retire (on
    // the exit rung, C-6).
    fireEvent.click(screen.getByRole('button', { name: 'Automatic cell count' }));
    expect(chip(container)?.getAttribute('data-presence')).toBe('leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(chip(container)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is one answer for the strip and the probe, or the fold measures a fiction', () => {
    // The overlay renders the bar twice and folds on the hidden copy's width
    // (`useStatusStripFold.ts`). A disclosure only one of them could see would
    // have the probe measuring a row nobody is looking at.
    const closed = render(<StatusStrip probe cellCount={5_000} />);
    expect(closed.container.querySelector('[data-cell-display-control]')).toBeNull();
    cleanup();

    setStageCellsDisclosed(true);
    const open = render(<StatusStrip probe cellCount={5_000} />);
    expect(open.container.querySelector('[data-cell-display-control]')).not.toBeNull();
  });

  it('takes the room the row has left, so nothing already on screen moves', () => {
    // Wide: the cluster is right-aligned behind a `flex: 1` spacer, so the
    // chip grows LEFTWARD into the spacer and the tier button under the
    // reader's finger does not move.
    setStageCellsDisclosed(true);
    const wide = render(<StatusStrip cellCount={5_000} />);
    const wideCells = wide.container.querySelector('[data-cell-display-control]')!;
    const wideQuality = wide.container.querySelector('[data-render-quality-control]')!;
    expect(wideCells.compareDocumentPosition(wideQuality))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    cleanup();

    // Folded: the controls row packs from the left, so the same insertion
    // ahead of QUALITY would push the rail along the row. The slack is on the
    // right, and the chip takes that instead.
    const folded = render(<StatusStrip cellCount={5_000} compact />);
    const row = folded.container.querySelector('[data-status-controls]')!;
    const foldedCells = row.querySelector('[data-cell-display-control]')!;
    const foldedQuality = row.querySelector('[data-render-quality-control]')!;
    expect(foldedQuality.compareDocumentPosition(foldedCells))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('the phone bar', () => {
  /** The roster the HUD hands every strip — five modules a tab stands for and
   *  the three MENU switches. */
  const roster = [
    ...shippedPanelControls,
    { id: 'sound', code: 'SND·06', label: 'JUKEBOX', visible: true, defaultVisible: true },
  ];
  const phoneProps = {
    build: { version: '1.1.1@2f15937', href: 'https://example.invalid/commit/2f15937' },
    panelControls: roster,
    enrichmentSource: { source: 'ckbadger', status: 'ready' as const, capabilities: [] as string[], lag_blocks: 0 },
    actions: <a href="https://web5.info/">WEB5.INFO</a>,
    cellCount: 5_000,
  };
  /** MENU's content as its host renders it: in the phone's sheet slot, as a
   *  menu (`HudOverlay` → `PanelSheet`). */
  const renderMenu = (extra: Partial<Parameters<typeof PhoneMenuContent>[0]> = {}) => render(
    <div role="menu" aria-label="Menu" data-phone-menu>
      <PhoneMenuContent {...phoneProps} {...extra} />
    </div>,
  ).container.querySelector('[data-phone-menu]') as HTMLElement;

  it('has no mobile layout left in its height table, and a 44 px phone row', async () => {
    const { STATUS_STRIP_HEIGHTS } = await import('../../../src/components/hud/StatusStrip');
    expect(STATUS_STRIP_HEIGHTS).toEqual({ wide: 36, compact: 64, phone: 44 });
  });

  it('is one 44 px row: the brand, the source\'s word and lag, and MENU', () => {
    const { container } = render(
      <StatusStrip {...phoneProps} onPanelVisibilityChange={() => {}} phone />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.statusLayout).toBe('phone');
    expect(root.style.height).toBe('44px');
    expect(root.getAttribute('role')).toBe('navigation');
    expect(container.querySelector('[data-status-brand]')?.textContent).toBe('CKNERV');
    const word = container.querySelector('[data-phone-enrichment]') as HTMLElement;
    expect(word.textContent).toBe('CKBADGERREADY · LAG 0');
    expect(word.style.whiteSpace).toBe('nowrap');
    const menu = screen.getByRole('button', { name: /^Menu:/ });
    expect(menu.textContent).toContain('MENU');
    expect(menu.getAttribute('aria-haspopup')).toBe('menu');
    expect(menu.style.height).toBe('44px');
    expect(menu.style.minWidth).toBe('44px');
    // Nothing else stands in the bar: the controls are MENU's.
    expect(container.querySelector('[data-render-quality-control]')).toBeNull();
    expect(container.querySelector('[data-cell-display-control]')).toBeNull();
    expect(container.querySelector('[data-build-chip]')).toBeNull();
    expect(container.querySelector('[data-panel-visibility-toggle]')).toBeNull();
    expect(container.querySelector('[data-enrichment-chip]')).toBeNull();
    expect(container.querySelector('[data-status-accent-rail]')).not.toBeNull();
  });

  it('says nothing about a source that is not configured', () => {
    const { container } = render(<StatusStrip phone />);
    expect(container.querySelector('[data-phone-enrichment]')).toBeNull();
    expect(container.querySelector('[data-phone-menu-toggle]')).not.toBeNull();
  });

  it('asks for MENU and says whether it is open; the sheet that holds it is the host\'s', () => {
    const onMenuPress = vi.fn();
    const { container, rerender } = render(<StatusStrip {...phoneProps} phone onMenuPress={onMenuPress} />);
    const toggle = container.querySelector('[data-phone-menu-toggle]') as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(onMenuPress).toHaveBeenCalledTimes(1);
    // The strip renders no menu of its own: MENU opens in the sheet slot.
    expect(container.querySelector('[role="menu"]')).toBeNull();
    rerender(<StatusStrip {...phoneProps} phone onMenuPress={onMenuPress} menuOpen />);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('holds QUALITY with 44 px tiers, the chip, the product link, BUILD and the three modules', () => {
    const onOpenInstrument = vi.fn();
    const menu = renderMenu({ onOpenInstrument });
    expect(screen.getByRole('menu', { name: 'Menu' })).toBe(menu);

    const rows = Array.from(menu.querySelectorAll<HTMLElement>('[data-phone-menu-row]')).map(
      (row) => row.dataset.phoneMenuRow,
    );
    expect(rows).toEqual(['quality', 'stage-cells', 'source', 'build']);

    // QUALITY: every tier a hand's box.
    const tiers = Array.from(menu.querySelectorAll<HTMLElement>('[data-quality-option]'));
    expect(tiers.map((tier) => tier.dataset.qualityOption)).toEqual(['auto', 'high', 'med', 'low']);
    for (const tier of tiers) {
      expect(tier.style.height).toBe('44px');
      expect(Number.parseFloat(tier.style.minWidth)).toBeGreaterThanOrEqual(44);
    }
    // The chip with its link, the product's link, the build.
    expect(within(menu).getByRole('link', { name: 'CKBADGER' }).getAttribute('href'))
      .toBe('https://ckbadger.web5.info/');
    expect(within(menu).getByRole('link', { name: 'WEB5.INFO' })).not.toBeNull();
    expect(within(menu).getByRole('link', { name: '1.1.1@2f15937' }).getAttribute('href'))
      .toBe('https://example.invalid/commit/2f15937');

    // The three modules no tab stands for, and only those three, in the
    // roster's order: each OPENS in the slot (O-9) and none is a switch — a
    // phone never writes the desktop's panel visibility.
    const opens = within(menu).getAllByRole('menuitem');
    expect(opens.map((row) => row.dataset.phoneMenuOpen)).toEqual(['stage', 'render', 'sound']);
    expect(opens.map((row) => row.textContent)).toEqual([
      'STAGE·07STAGE SAMPLEOPEN', 'GL·08RENDER STATSOPEN', 'SND·06JUKEBOXOPEN',
    ]);
    for (const row of opens) expect(row.style.height).toBe('44px');
    for (const row of opens) fireEvent.click(row);
    expect(onOpenInstrument.mock.calls).toEqual([['stage'], ['render'], ['sound']]);
    expect(within(menu).queryAllByRole('menuitemcheckbox')).toEqual([]);
  });

  it('names every row on every phone — no row wears a class a narrow bar hides', () => {
    // `hudTheme.ts` drops BUILD under 560 px and QUALITY / STAGE CELLS under
    // 380 for want of room in a BAR. MENU has the room, and on a 360 px phone
    // those rules used to leave a version with no name and tiers with no label.
    const menu = renderMenu();
    for (const hidden of ['cknerv-build-label', 'cknerv-quality-label', 'cknerv-cell-display-label']) {
      expect(menu.querySelector(`.${hidden}`), hidden).toBeNull();
    }
    expect(menu.textContent).toContain('BUILD');
    expect(menu.textContent).toContain('QUALITY');
    expect(menu.textContent).toContain('STAGE CELLS');
    // …and the bar's own copies keep theirs.
    const bar = render(<StatusStrip {...phoneProps} compact />).container;
    expect(bar.querySelector('.cknerv-build-label')).not.toBeNull();
    expect(bar.querySelector('.cknerv-quality-label')).not.toBeNull();
    expect(bar.querySelector('.cknerv-cell-display-label')).not.toBeNull();
  });

  it('holds STAGE CELLS only while it stands, and the tiers are its door', () => {
    setStageCellsDisclosed(false);
    const menu = renderMenu();
    expect(menu.querySelector('[data-cell-display-control]')).toBeNull();
    fireEvent.click(menu.querySelector('[data-quality-option="med"]') as HTMLElement);
    expect(getQualityRuntimeSnapshot().mode).toBe('med');
    expect(menu.querySelector('[data-cell-display-control]')).not.toBeNull();
  });
});

// M-2, M-3 (T31): the PANELS menu was 96 % opaque (CKB·01's tip ghosted
// through its first row, L* 33 against 10), and it stayed open over a press on
// QUALITY, whose press stops its own propagation before `document` hears it.
describe('StatusStrip — the PANELS menu is a surface (M-2, M-3)', () => {
  it('stands on an opaque ground', () => {
    const { container } = render(<StatusStrip panelControls={panelControls} onPanelVisibilityChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Configure HUD panels, 4 of 4 visible' }));
    const menu = container.querySelector<HTMLElement>('[data-panel-visibility-menu]');
    expect(menu?.style.background).toBe('rgb(2, 3, 10)');
  });

  it('closes through its presence on a press on a QUALITY tier, and the tier is still chosen', () => {
    vi.useFakeTimers();
    try {
      setQualityMode('auto');
      const { container } = render(<StatusStrip panelControls={panelControls} onPanelVisibilityChange={() => {}} />);
      const toggle = screen.getByRole('button', { name: 'Configure HUD panels, 4 of 4 visible' });
      fireEvent.click(toggle);
      const menu = () => container.querySelector<HTMLElement>('[data-panel-visibility-menu]');
      expect(menu()?.dataset.presence).toBe('entering');
      const med = container.querySelector('[data-quality-option="med"]') as HTMLElement;
      fireEvent.pointerDown(med);
      fireEvent.click(med);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(menu()?.dataset.presence).toBe('leaving');
      expect(getQualityRuntimeSnapshot().mode).toBe('med');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(menu()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('listens for the press outside in capture, as it listens for Escape', () => {
    const add = vi.spyOn(document, 'addEventListener');
    render(<StatusStrip panelControls={panelControls} onPanelVisibilityChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Configure HUD panels, 4 of 4 visible' }));
    const pointer = add.mock.calls.filter(([type]) => type === 'pointerdown');
    expect(pointer.length).toBeGreaterThan(0);
    expect(pointer.every(([, , options]) => options === true)).toBe(true);
    add.mockRestore();
  });
});

// T34d (B-1): the index's fault names its cause where it says it is unwell —
// in the chip, in dim, cut to a measure — and never in a tooltip alone.
describe('StatusStrip — the index\'s fault says why', () => {
  const source = (status: EnrichmentSourceStatus['status'], message?: string): EnrichmentSourceStatus => ({
    source: 'ckbadger', status, capabilities: [], ...(message ? { message } : {}),
  });

  it('prints the cause for error, incompatible and stale, and for nothing else', () => {
    expect(enrichmentFaultCause(source('error', 'could not connect to ckbadger'))).toBe('COULD NOT CONNECT TO CKBADGER');
    expect(enrichmentFaultCause(source('incompatible', 'block 21224300 hash differs between CKB and ckbadger')))
      .toBe('BLOCK 21224300 HASH DIFFERS BETWEEN CKB AND CKBADGER');
    expect(enrichmentFaultCause(source('stale', 'ckbadger is 30 blocks behind CKB'))).toBe('CKBADGER IS 30 BLOCKS BEHIND CKB');
    expect(enrichmentFaultCause(source('syncing', 'waiting for canonical replay to complete'))).toBeNull();
    expect(enrichmentFaultCause(source('ready'))).toBeNull();
    expect(enrichmentFaultCause(source('error'))).toBeNull();
    expect(enrichmentFaultCause(source('error', '   '))).toBeNull();
  });

  it('prints it in the chip in dim, cut to its measure, with no tooltip saying it again', () => {
    const { container } = render(<StatusStrip enrichmentSource={source('error', 'could not connect to ckbadger')} />);
    const chip = container.querySelector<HTMLElement>('[data-enrichment-chip]')!;
    const cause = chip.querySelector<HTMLElement>('[data-enrichment-cause]')!;
    expect(cause.textContent).toBe('COULD NOT CONNECT TO CKBADGER');
    expect(cause.style.color).not.toBe('');
    expect(cause.style.maxWidth).toBe(ENRICHMENT_CAUSE_MEASURE);
    expect(cause.style.textOverflow).toBe('ellipsis');
    expect(cause.style.whiteSpace).toBe('nowrap');
    expect(chip.hasAttribute('title')).toBe(false);
    expect(chip.getAttribute('aria-label')).toBe('ckbadger error · could not connect to ckbadger');
    // A cut cause names its whole self on the pointer's arrival.
    Object.defineProperty(cause, 'scrollWidth', { get: () => 400, configurable: true });
    Object.defineProperty(cause, 'clientWidth', { get: () => 120, configurable: true });
    fireEvent.pointerEnter(cause);
    expect(cause.getAttribute('title')).toBe('COULD NOT CONNECT TO CKBADGER');
  });

  it('says nothing more for a healthy or arriving source', () => {
    const { container } = render(<StatusStrip enrichmentSource={source('syncing', 'waiting for canonical replay to complete')} />);
    expect(container.querySelector('[data-enrichment-cause]')).toBeNull();
    expect(container.querySelector('[data-enrichment-chip]')?.getAttribute('title')).toBe('waiting for canonical replay to complete');
  });

  it('prints it on a phone after the word, under the bar\'s one ellipsis', () => {
    const { container } = render(
      <StatusStrip enrichmentSource={source('incompatible', 'block 7 hash differs between CKB and ckbadger')} onPanelVisibilityChange={() => {}} phone />,
    );
    const word = container.querySelector<HTMLElement>('[data-phone-enrichment]')!;
    expect(word.textContent).toBe('CKBADGERINCOMPATIBLE · BLOCK 7 HASH DIFFERS BETWEEN CKB AND CKBADGER');
    expect(word.hasAttribute('title')).toBe(false);
  });

  // U-43 (batch H, G-c): the browser draws an ellipsis in its clipping box's
  // colour. A cause being cut is cut in the cause's ink, never the status red;
  // the status word keeps its hue (and, on a bar narrower than the word, is cut
  // in it); a word with no cause is unchanged.
  it('cuts a cause in the cause\'s ink, and keeps the status word its hue', () => {
    const ink = (color: string) => { const probe = document.createElement('i'); probe.style.color = color; return probe.style.color; };
    const clips = (element: HTMLElement) => element.style.textOverflow === 'ellipsis' && element.style.overflow === 'hidden' && element.style.whiteSpace === 'nowrap';
    for (const [status, hue] of [['error', HUD_COLORS.danger], ['incompatible', HUD_COLORS.danger], ['stale', HUD_COLORS.caution]] as const) {
      const { container, unmount } = render(
        <StatusStrip enrichmentSource={source(status, 'could not connect to ckbadger')} onPanelVisibilityChange={() => {}} phone />,
      );
      const clip = container.querySelector<HTMLElement>('[data-phone-enrichment-clip]')!;
      const [word, cause] = Array.from(clip.children) as HTMLElement[];
      // Two clipping boxes, each drawing its own ellipsis in its own ink: the
      // word in its hue, the cause in dim — and the box round them draws none.
      expect(clip.style.textOverflow, status).toBe('');
      expect(word.hasAttribute('data-phone-enrichment-status'), status).toBe(true);
      expect(clips(word), status).toBe(true);
      expect(word.style.color, status).toBe(ink(hue));
      expect(cause.hasAttribute('data-enrichment-cause'), status).toBe(true);
      expect(clips(cause), status).toBe(true);
      expect(cause.style.color, status).toBe(ink(HUD_COLORS.dim));
      // The cause gives way first, and to nothing; the word never shrinks
      // before it, and is cut only past the bar's own width.
      expect(word.style.flex, status).toBe('0 0 auto');
      expect(word.style.maxWidth, status).toBe('100%');
      expect(cause.style.flex, status).toBe('0 1 auto');
      expect(['0', '0px'], status).toContain(cause.style.minWidth);
      expect(clip.textContent, status).toBe(`${status.toUpperCase()} · COULD NOT CONNECT TO CKBADGER`);
      unmount();
    }
    // No cause: one box in the status hue, the word as it always was.
    const { container } = render(
      <StatusStrip enrichmentSource={source('ready', 'Enhanced context')} onPanelVisibilityChange={() => {}} phone />,
    );
    const clip = container.querySelector<HTMLElement>('[data-phone-enrichment-clip]')!;
    expect(clips(clip)).toBe(true);
    expect(clip.style.color).toBe(ink(HUD_COLORS.nominal));
    expect(clip.children).toHaveLength(0);
    expect(clip.textContent).toBe('READY');
  });
});
