import { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ModuleTabs, { MODULE_TABS_HEIGHT_PX } from '../../../src/components/hud/ModuleTabs';
import { deriveModuleTabs, type ModuleTabId } from '../../../src/derives/moduleTabs.derive';
import { HUD_CONTROL_FILTER_TRANSITION, TOUCH_TARGET_MIN_PX } from '../../../src/components/hud/hudTheme';

const tabs = deriveModuleTabs({
  tip: 21_026_045,
  peerCount: 12,
  cellsLive: 50_153,
  pulseCondition: 'FINE',
  daoDepositedShannons: '837703738002110308',
});

afterEach(() => { cleanup(); });

function Host({ onPress }: { onPress?: (id: ModuleTabId) => void }) {
  const [open, setOpen] = useState<ModuleTabId | null>(null);
  return (
    <ModuleTabs
      tabs={tabs}
      open={open}
      onPress={(id) => { onPress?.(id); setOpen((current) => (current === id ? null : id)); }}
      dock="bottom"
      lastBlockTsMs={null}
    />
  );
}

const tab = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-module-tab="${id}"]`) as HTMLElement;

describe('ModuleTabs', () => {
  it('is a ribbon the harness and the camera can find, one button per module', () => {
    const { container } = render(<Host />);
    const root = container.querySelector('[data-module-tabs]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.getAttribute('role')).toBe('group');
    expect(root.style.position).toBe('absolute');
    expect(root.style.bottom).toBe('0px');
    expect(root.style.gridTemplateColumns).toBe('repeat(5, minmax(0, 1fr))');
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('button'));
    expect(buttons.map((button) => button.textContent)).toEqual([
      'CKB·0121.02M', 'PEER·0212', 'CELL·0350.1K', 'ECG·04—', 'DAO·058.37G',
    ]);
  });

  it('stands every tab a hand\'s size, in both docks', () => {
    expect(MODULE_TABS_HEIGHT_PX).toEqual({ bottom: 60, right: TOUCH_TARGET_MIN_PX });
    for (const dock of ['bottom', 'right'] as const) {
      const { container } = render(
        <ModuleTabs tabs={tabs} open={null} onPress={() => {}} dock={dock} lastBlockTsMs={null} />,
      );
      const root = container.querySelector('[data-module-tabs]') as HTMLElement;
      expect(Number.parseFloat(root.style.height)).toBeGreaterThanOrEqual(TOUCH_TARGET_MIN_PX);
      for (const button of Array.from(root.querySelectorAll<HTMLElement>('button'))) {
        expect(button.style.height).toBe('100%');
        expect(button.style.minWidth).toBe(`${TOUCH_TARGET_MIN_PX}px`);
      }
      cleanup();
    }
  });

  it('marks the open tab, and a second press closes it', () => {
    const onPress = vi.fn();
    const { container } = render(<Host onPress={onPress} />);
    const cells = tab(container, 'cells');
    expect(cells.getAttribute('aria-pressed')).toBe('false');
    expect(cells.dataset.moduleTabOpen).toBeUndefined();
    fireEvent.click(cells);
    expect(onPress).toHaveBeenCalledWith('cells');
    expect(cells.getAttribute('aria-pressed')).toBe('true');
    expect(cells.dataset.moduleTabOpen).toBe('true');
    expect(cells.style.boxShadow).toContain('inset 0 2px 0');
    // One open at a time: another tab takes the mark.
    fireEvent.click(tab(container, 'dao'));
    expect(cells.getAttribute('aria-pressed')).toBe('false');
    expect(tab(container, 'dao').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(tab(container, 'dao'));
    expect(container.querySelector('[data-module-tab-open]')).toBeNull();
  });

  it('keeps a press off the canvas behind it', () => {
    const onPointerDown = vi.fn();
    const onClick = vi.fn();
    const { container } = render(
      <div onPointerDown={onPointerDown} onClick={onClick}><Host /></div>,
    );
    fireEvent.pointerDown(tab(container, 'chain'));
    fireEvent.click(tab(container, 'chain'));
    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('names each tab by its module and its value', () => {
    const { container } = render(<Host />);
    expect(tab(container, 'chain').getAttribute('aria-label')).toBe('CKB·01 COMMON KNOWLEDGE BASE, 21.02M');
    expect(tab(container, 'pulse').getAttribute('aria-label')).toBe('ECG·04 PULSE, seconds since the last block');
  });

  it('keeps the control class\'s press easing when the count-off writes a transition of its own', () => {
    // An inline `transition` beats the theme's, so a tab dressed by the boot
    // count-off would have lost the filter ease the class declares.
    const fade = 'opacity 260ms ease';
    const { container } = render(
      <ModuleTabs
        tabs={tabs}
        open={null}
        onPress={() => {}}
        dock="bottom"
        lastBlockTsMs={null}
        bootStyles={{ chain: { opacity: 1, transition: fade } }}
      />,
    );
    expect(tab(container, 'chain').style.transition).toBe(`${fade}, ${HUD_CONTROL_FILTER_TRANSITION}`);
    expect(tab(container, 'peers').style.transition).toBe(HUD_CONTROL_FILTER_TRANSITION);
    expect(tab(container, 'chain').className).toBe('cknerv-hud-control-button');
  });
});
