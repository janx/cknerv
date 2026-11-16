// On a phone the reading plate prints its module code once, in its tag row,
// where it follows the open page (O-22): the leader to it rides untagged.
// Every other leader, and every leader off a phone, keeps its tag.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CellConstellationLeaders,
  CONSTELLATION_TAG,
  taggedLeaderSlots,
} from '../../../src/components/hud/CellConstellationMarks';
import { createCellConstellationHandles } from '../../../src/components/hud/cellConstellationFrame';
import type { ConstellationSlot } from '../../../src/derives/cellConstellation.derive';

afterEach(cleanup);

const labels = (container: HTMLElement) => Array.from(
  container.querySelectorAll<HTMLElement>('[data-cell-leader-label]'),
).map((label) => `${label.dataset.cellLeaderLabel}:${label.textContent}`);

describe('taggedLeaderSlots — which leaders carry their module tag', () => {
  it.each<[string, readonly ConstellationSlot[], boolean, readonly ConstellationSlot[]]>([
    ['a desktop\'s three plates', ['specimen', 'analysis', 'reader'], false, ['specimen', 'analysis', 'reader']],
    ['a desktop\'s four, with a recall', ['specimen', 'analysis', 'reader', 'trace'], false, ['specimen', 'analysis', 'reader', 'trace']],
    ['a phone\'s two plates', ['specimen', 'analysis'], true, ['specimen']],
    ['a phone with the braid alone', ['specimen'], true, ['specimen']],
  ])('%s', (_what, present, phone, tagged) => {
    expect(taggedLeaderSlots(present, phone)).toEqual(tagged);
  });

  it('hands a desktop the very list it was given', () => {
    const present: readonly ConstellationSlot[] = ['specimen', 'analysis', 'reader'];
    expect(taggedLeaderSlots(present, false)).toBe(present);
  });
});

describe('CellConstellationLeaders on a phone', () => {
  it('draws both leaders and tags only the braid\'s', () => {
    const handles = createCellConstellationHandles();
    const { container } = render(
      <CellConstellationLeaders handles={handles} slots={['analysis', 'specimen']} phone />,
    );
    expect(Array.from(container.querySelectorAll<SVGElement>('[data-cell-leader]')).map((leader) => leader.dataset.cellLeader))
      .toEqual(['analysis', 'specimen']);
    expect(labels(container)).toEqual([`specimen:${CONSTELLATION_TAG.specimen}`]);
    // No SCAN·01 rides a line: the code is the tag row's.
    expect(container.textContent).not.toContain('SCAN·01');
    // The reading plate's leader is still drawn; only its tag is gone.
    expect(handles.leaders.analysis.label).toBeNull();
    expect(handles.leaders.specimen.label).not.toBeNull();
  });

  it('leaves every desktop leader its tag, byte for byte', () => {
    const slots: readonly ConstellationSlot[] = ['analysis', 'specimen', 'reader'];
    const without = render(
      <CellConstellationLeaders handles={createCellConstellationHandles()} slots={slots} />,
    ).container.innerHTML.replace(/cell-constellation-[^"')]+/g, 'ID');
    cleanup();
    const desktop = render(
      <CellConstellationLeaders handles={createCellConstellationHandles()} slots={slots} phone={false} />,
    ).container.innerHTML.replace(/cell-constellation-[^"')]+/g, 'ID');
    expect(desktop).toBe(without);
    expect(desktop).toContain('SCAN·01');
    expect(desktop).toContain('SCAN·02');
  });
});

describe('the overlay tells its leaders the class', () => {
  it('hands the leaders the phone class it measures its two plates by', () => {
    const overlay = readFileSync(resolve(__dirname, '../../../src/components/CellInspectionOverlay.tsx'), 'utf8');
    expect(overlay).toContain('<CellConstellationLeaders handles={handles} slots={openSlots} phone={phone !== null} />');
  });
});
