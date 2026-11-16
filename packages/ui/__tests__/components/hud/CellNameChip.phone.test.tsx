// THE NAME CHIP ON A PHONE (O-21, T12b): no wider than the stage, the outpoint
// — its long middle — gives way first, and its close stands inside its own
// box. Without a phone measure the chip is exactly the desktop's. jsdom lays
// nothing out, so the rule is read where it is written: the styles.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CellNameChip } from '../../../src/components/hud/CellConstellationMarks';
import { createCellConstellationHandles } from '../../../src/components/hud/cellConstellationFrame';

afterEach(cleanup);

const OUTPOINT = '0xf874…0433371c#0';

function chip(maxWidth?: number) {
  const { container } = render(
    <CellNameChip
      handles={createCellConstellationHandles()}
      id="6035592446766614"
      outpoint={OUTPOINT}
      live
      lifetime="AGE 2H 3M"
      onClose={() => {}}
      maxWidth={maxWidth}
    />,
  );
  const root = container.querySelector<HTMLElement>('[data-cell-name-chip]')!;
  const items = Array.from(root.children) as HTMLElement[];
  const outpoint = items.find((item) => item.getAttribute('title') === OUTPOINT)!;
  const close = items[items.length - 1];
  return { root, items, outpoint, close };
}

describe('the name chip on a phone (O-21)', () => {
  it('stands no wider than the stage, measured outside its border', () => {
    const { root } = chip(344);
    expect(root.style.maxWidth).toBe('344px');
    expect(root.style.boxSizing).toBe('border-box');
  });

  it('gives way by its outpoint first, and by nothing else', () => {
    const { items, outpoint } = chip(344);
    expect(parseFloat(outpoint.style.minWidth)).toBe(0);
    expect(outpoint.style.overflow).toBe('hidden');
    expect(outpoint.style.textOverflow).toBe('ellipsis');
    expect(outpoint.style.whiteSpace).toBe('nowrap');
    // The id, the companion word, the state and the close keep their text.
    for (const item of items) {
      if (item === outpoint) continue;
      expect(item.style.minWidth).toBe('');
      expect(item.style.overflow).toBe('');
    }
  });

  it('hangs its close from the line\'s top, inside the chip, not under its right end', () => {
    const { close } = chip(344);
    expect(close.style.alignSelf).toBe('flex-start');
    expect(close.style.flex).toBe('0 0 auto');
    expect(close.querySelector('button[aria-label="close"]')).not.toBeNull();
  });

  it('is the desktop\'s chip, untouched, where there is no phone measure', () => {
    const { root, outpoint, close } = chip();
    expect(root.style.maxWidth).toBe('');
    expect(root.style.boxSizing).toBe('');
    expect(outpoint.style.minWidth).toBe('');
    expect(outpoint.style.overflow).toBe('');
    expect(outpoint.style.textOverflow).toBe('');
    expect(close.style.alignSelf).toBe('');
    expect(close.style.flex).toBe('');
    expect(close.style.width).toBe('14px');
    expect(close.style.height).toBe('0px');
  });
});
