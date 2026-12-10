import { emptyScriptCensus } from '@cknerv/cache';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import CellsPanel, { cellChurnHeroMinWidth } from '../../../src/components/hud/CellsPanel';
import { HUD_COLORS } from '../../../src/components/hud/hudTheme';
import type { CellsStats } from '../../../src/derives/cellsStats.derive';

afterEach(cleanup);

const stats: CellsStats = {
  born: 28431, live: 19204, dead: 9227,
  byKind: { wallet: 0, dex: 0, cf: 0, ckbloom: 0, generic: 19204 },
  capacityShannons: 121_000_000_000_000_000, // 1.21e17 shannons = 1.21e9 bytes = 1.21 GB
  inView: 4983, dataBearing: 1545,
  byLock: { sighash: 3200, multisig: 1100, acp: 450, omnilock: 0, other: 233 },
  byAsset: { native: 3500, sudt: 900, xudt: 350, dao: 200, spore: 33, other: 0, object: 0, identity: 0 },
  scripts: emptyScriptCensus(),
};
const churn = { bornPerBlock: 3.2, spentPerBlock: 2.7, netPerBlock: 0.5 };

describe('CellsPanel', () => {
  it('renders only Cell metabolism and authoritative lifecycle counts', () => {
    const { container } = render(<CellsPanel stats={stats} churn={churn} reducedMotion />);
    const t = container.textContent ?? '';
    expect(t).toContain('CELL MESH');
    expect(t).toContain('元胞汤');
    expect(t).toContain('+0.5');      // net /blk
    expect(t).toContain('19,204');    // observed live
    // `stats.live` counts the backend's observation window, not the chain.
    // Beside a medium standing for millions of unresolved Cells, an
    // unqualified "Live cells" is not imprecise — it is contradictory.
    // The scope word comes from `POPULATION_SCOPE`, so the rendered label is
    // uppercase where the old authored one was mixed case.
    expect(t).toContain('OBSERVED LIVE');
    expect(t).not.toContain('Live cells');
    expect(t).toContain('28,431');    // total observed
    expect(t).toContain('9,227');     // dead
    expect(t).not.toContain('STAGE CAPACITY');
    expect(t).not.toContain('CELL CENSUS');
    expect(t).not.toContain('1.21 GB');
    expect(container.querySelector('[data-cell-capacity-mode]')).toBeNull();
  });
  it('keeps the lifted row lifted after the rail collapses', () => {
    // The dense form is header, hero and ONE row, and that row is the lifted
    // one — a collapse that dropped the lift would put the panel's kept
    // reading back on the 11 px pitch the lift exists to end.
    const { container } = render(<CellsPanel stats={stats} churn={churn} reducedMotion dense />);
    const row = container.querySelector('[data-hud-stat-lift]') as HTMLElement;
    expect(row.dataset.hudStatLift).toBe('emphasis');
    expect(row.textContent).toContain('19,204');
  });

  it('keeps chain capacity and taxonomy out of the mesh panel', () => {
    const { container } = render(<CellsPanel stats={stats} churn={churn} reducedMotion />);
    const t = container.textContent ?? '';
    expect(t).not.toContain('STAGE TYPES');
    expect(t).not.toContain('STAGE LOCKS');
    expect(t).not.toContain('sighash');
  });
  it('states BORN and DIED with a mark that is drawn, not typed', () => {
    // `▲`/`▼` are in no face `src/fonts` ships, and in no upstream face
    // either — Google's `latin` range stops before Geometric Shapes. The two
    // rows carried them as the first character of a LABEL, which meant the
    // one part of this panel encoding a direction was set in whatever the
    // reader's machine had. The direction is a mark now, and the words keep
    // saying it, which is why the marks stay out of the a11y tree.
    const { container } = render(<CellsPanel stats={stats} churn={churn} reducedMotion />);
    const t = container.textContent ?? '';
    expect(t).toContain('BORN');
    expect(t).toContain('DIED');
    expect(t).not.toMatch(/[\u25B2\u25BC]/);
    expect(Array.from(container.querySelectorAll('[data-direction-mark]'))
      .map((mark) => mark.getAttribute('data-direction-mark')))
      .toEqual(['up', 'down']);
    expect(container.querySelectorAll('[data-direction-mark][aria-hidden="true"]').length)
      .toBe(2);
  });

  describe('before the first block: no measurement is not zero (report A, 2)', () => {
    const rgb = (hex: string) => {
      const h = hex.replace('#', '');
      return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
    };
    const hero = (root: HTMLElement) => root.querySelector('[data-cell-churn-hero]') as HTMLElement;

    it('prints the dash in dim, with no breathe and no glow, where a rate would stand', () => {
      // Motion on — the breathe is what is being withheld, not what reduced
      // motion already takes away.
      const { container } = render(<CellsPanel stats={stats} churn={null} />);
      const h = hero(container);
      expect(h.dataset.cellChurnHero).toBe('unmeasured');
      expect(h.textContent).toBe('—');
      expect(h.style.color).toBe(rgb(HUD_COLORS.dim));
      expect(h.style.animation).toBe('');
      expect(h.style.textShadow).toBe('');
      // The hero keeps the room of the reading it will hold, so NET/BLK does
      // not jump when the first block swaps the dash for a number.
      expect(h.style.minWidth).toBe('3.14ch');
      expect(container.textContent).not.toContain('+0.0');
    });

    it('prints the dash on both flow rows, over empty tracks, and no figure anywhere in the reading', () => {
      const { container } = render(<CellsPanel stats={stats} churn={null} reducedMotion />);
      const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-direction-mark]'))
        .map((mark) => mark.closest('div') as HTMLElement);
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        const spans = Array.from(row.children) as HTMLElement[];
        const value = spans[spans.length - 1];
        expect(value.textContent).toBe('—');
        expect(value.style.color).toBe(rgb(HUD_COLORS.dim));
        const fill = spans[1].firstElementChild as HTMLElement;
        expect(fill.style.width).toBe('0%');
      }
      // The hero's row (dash + NET/BLK) and both flow rows: not one figure.
      const metabolism = [hero(container).parentElement!, ...rows].map((el) => el.textContent).join(' ');
      expect(metabolism).toBe('—NET/BLK BORN— DIED—');
      expect(metabolism).not.toMatch(/\d/);
    });

    it('gives the hero back its ink, its breathe and its glow once a rate exists', () => {
      const { container } = render(<CellsPanel stats={stats} churn={churn} />);
      const h = hero(container);
      expect(h.dataset.cellChurnHero).toBe('measured');
      expect(h.textContent).toBe('+0.5');
      expect(h.style.color).toBe(rgb(HUD_COLORS.nominal));
      expect(h.style.animation).toContain('cknerv-hud-breathe');
      expect(h.style.textShadow).not.toBe('');
      // …in the same room the dash stood in (U-15): the box is the wider
      // signed form's at every reading, so the first number lands in place.
      expect(h.style.minWidth).toBe('3.14ch');
    });
  });

  describe('a change of sign holds its place (U-15)', () => {
    const hero = (root: HTMLElement) => root.querySelector('[data-cell-churn-hero]') as HTMLElement;

    it('reserves the wider signed form, and grows only with an integer digit', () => {
      expect(['—', '+0.0', '-0.0', '+9.9', '-9.9'].map(cellChurnHeroMinWidth))
        .toEqual(['3.14ch', '3.14ch', '3.14ch', '3.14ch', '3.14ch']);
      expect(['+12.3', '-12.3', '+10.0'].map(cellChurnHeroMinWidth))
        .toEqual(['4.14ch', '4.14ch', '4.14ch']);
      expect(cellChurnHeroMinWidth('-123.4')).toBe('5.14ch');
    });

    it('gives a falling reading the room of a rising one, so NET/BLK does not move', () => {
      const rising = hero(render(<CellsPanel stats={stats} churn={{ bornPerBlock: 3, spentPerBlock: 1, netPerBlock: 2 }} />).container);
      const risingRoom = rising.style.minWidth;
      cleanup();
      const falling = hero(render(<CellsPanel stats={stats} churn={{ bornPerBlock: 1, spentPerBlock: 3, netPerBlock: -2 }} />).container);
      expect(falling.textContent).toBe('-2.0');
      expect(rising.textContent).toBe('+2.0');
      expect(falling.style.minWidth).toBe(risingRoom);
      expect(falling.style.minWidth).toBe('3.14ch');
    });
  });

  it('has no Umbrella octagon (no svg path)', () => {
    const { container } = render(<CellsPanel stats={stats} churn={churn} reducedMotion />);
    expect(container.querySelectorAll('path').length).toBe(0);
  });
});
