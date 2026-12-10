import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CELL_ACCENT_VAR,
  CellChipAge,
  CellConstellationLeaders,
  CellNameChip,
  CellReticle,
  chipAgeReserve,
} from '../../../src/components/hud/CellConstellationMarks';
import { HUD_CLOCK_TICK_MS, resetHudClockForTest } from '../../../src/components/hud/hudClock';
import { formatAge, formatAgeTierChars } from '../../../src/components/hud/cellFormat';
import {
  commitConstellationFrame,
  createCellConstellationHandles,
} from '../../../src/components/hud/cellConstellationFrame';
import type { ConstellationSlot } from '../../../src/derives/cellConstellation.derive';
import { CELL_CARD_ACCENT, HUD_MOTION, HUD_THEME_STYLE_ID, injectHudTheme, rgba } from '../../../src/components/hud/hudTheme';
import { RAILS_1180 } from '../../fixtures/cellConstellationMatrix';

afterEach(cleanup);

describe('CellConstellationLeaders', () => {
  it('covers the stage with a masked, non-interactive path layer', () => {
    const handles = createCellConstellationHandles();
    const { container } = render(
      <CellConstellationLeaders handles={handles} slots={['analysis', 'specimen', 'reader']} />,
    );
    const svg = container.querySelector('svg[data-cell-constellation-leaders="true"]');
    expect(svg?.getAttribute('width')).toBe('100%');
    expect(svg?.getAttribute('height')).toBe('100%');
    expect((svg as SVGElement).style.pointerEvents).toBe('none');
    expect(container.querySelector('[data-cell-constellation-mask-cuts="true"]')).not.toBeNull();
    expect(container.querySelectorAll('path')).toHaveLength(6);
    expect(container.querySelectorAll('[data-cell-leader-label]')).toHaveLength(3);
    for (const slot of ['analysis', 'specimen', 'reader']) {
      expect(container.querySelectorAll(`[data-cell-leader-label="${slot}"]`)).toHaveLength(1);
    }
  });

  it('removes the path and label when a module closes', () => {
    const handles = createCellConstellationHandles();
    const { container, rerender } = render(
      <CellConstellationLeaders handles={handles} slots={['analysis', 'specimen']} />,
    );
    rerender(<CellConstellationLeaders handles={handles} slots={['specimen']} />);
    expect(container.querySelector('[data-cell-leader="analysis"]')).toBeNull();
    expect(container.querySelector('[data-cell-leader-label="analysis"]')).toBeNull();
    expect(container.querySelectorAll('[data-cell-leader="specimen"]')).toHaveLength(1);
  });
});

describe('a leader that is only a fallback says so', () => {
  function wired(slots: readonly ConstellationSlot[]) {
    const handles = createCellConstellationHandles();
    for (const [slot, height] of [
      ['analysis', 717], ['specimen', 314], ['reader', 340],
    ] as const) {
      if (!slots.includes(slot)) continue;
      handles.panels[slot].host = document.createElement('div');
      handles.panels[slot].present = true;
      handles.panels[slot].height = height;
    }
    handles.root = document.createElement('div');
    handles.reticle = document.createElement('div');
    handles.chip = document.createElement('div');
    return handles;
  }
  const SLOTS: readonly ConstellationSlot[] = ['analysis', 'specimen', 'reader'];
  const degradedMarks = (container: HTMLElement) => SLOTS.map((slot) =>
    container.querySelector(`[data-cell-leader="${slot}"]`)
      ?.getAttribute('data-cell-leader-degraded'));

  it('marks the leaders the router could not draw, and only those', () => {
    // 1180 x 663 with the measured iPad rails, the Cell at 0.22 of the width:
    // the reticle stands over the left rail and no route leaves it. Every plate
    // still gets its seat and its line — dashed, because the line is a fallback.
    const handles = wired(SLOTS);
    const { container } = render(
      <CellConstellationLeaders handles={handles} slots={SLOTS} />,
    );
    commitConstellationFrame(
      handles, 1180 * 0.22, 663 * 0.25, 1180, 663, 104, 14, RAILS_1180, 1,
    );

    expect(handles.lastLayout?.status).not.toBe('unavailable');
    expect(handles.lastLayout?.leaders).toBe('degraded');
    expect(handles.root?.dataset.cellConstellationLeaders).toBe('degraded');
    expect(degradedMarks(container)).toContain('true');
    for (const slot of SLOTS) {
      const placement = handles.lastLayout?.placements.find((panel) => panel.slot === slot);
      expect(
        container.querySelector(`[data-cell-leader="${slot}"]`)
          ?.getAttribute('data-cell-leader-degraded'),
        slot,
      ).toBe(placement?.route?.degraded ? 'true' : 'false');
    }
  });

  it('leaves a routed leader unmarked, and the same group solid', () => {
    const handles = wired(SLOTS);
    const { container } = render(
      <CellConstellationLeaders handles={handles} slots={SLOTS} />,
    );
    commitConstellationFrame(handles, 960, 540, 1920, 1080, 104, 14, [], 1);

    expect(handles.lastLayout?.leaders).toBe('clean');
    expect(handles.root?.dataset.cellConstellationLeaders).toBe('clean');
    expect(degradedMarks(container)).toEqual(['false', 'false', 'false']);
  });

  it('dashes only the rose stroke of a fallback, in the sheet and not in a render', () => {
    // The dash is one rule keyed on the attribute the writer sets, so switching
    // it never touches React. The near-black stroke beneath stays solid.
    injectHudTheme(document);
    const sheet = document.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';
    expect(sheet).toContain(
      '[data-cell-leader-degraded="true"] [data-cell-leader-stroke="over"]{stroke-dasharray:4 3}',
    );
    expect(sheet).not.toContain('[data-cell-leader-stroke="under"]{stroke-dasharray');
  });
});

// The chip's AGE (report B, B-12): taken once at selection, it read `AGE 7S`
// beside a lit LIVE lamp two minutes later. A leaf on the HUD clock now, in a
// box that keeps the widest age of its tier, so the chip — an obstacle the
// constellation walks around — keeps one width while the second turns. jsdom
// lays nothing out: the box is read where it is written, its reserve.
describe('the chip\'s AGE ticks, in a box that does not', () => {
  afterEach(() => {
    resetHudClockForTest();
    vi.useRealTimers();
  });

  function chipBornSecondsAgo(seconds: number) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    const born = Date.now() - seconds * 1000;
    const view = render(
      <CellNameChip
        handles={createCellConstellationHandles()}
        id="6035592446766614"
        outpoint="0xf874…0433371c#0"
        live
        lifetime={<CellChipAge bornAtMs={born} />}
        onClose={() => {}}
      />,
    );
    const age = () => view.container.querySelector<HTMLElement>('[data-cell-chip-age]')!;
    const tick = () => act(() => { vi.advanceTimersByTime(HUD_CLOCK_TICK_MS); });
    return { age, tick };
  }

  it('reserves the widest age of its tier: one ch and one tracking per character after AGE', () => {
    expect(chipAgeReserve(3)).toBe('calc(7 * (1ch + 0.9px))');      // AGE 59S
    expect(chipAgeReserve(7)).toBe('calc(11 * (1ch + 0.9px))');     // AGE 59M 59S
  });

  it('ticks with the clock, and keeps its box for the whole minute', () => {
    const { age, tick } = chipBornSecondsAgo(7);
    expect(age().textContent).toBe('AGE 7S');
    const reserve = age().style.minWidth;
    const reserves = new Set<string>();
    for (let second = 8; second <= 59; second += 1) {
      tick();
      expect(age().textContent).toBe(`AGE ${second}S`);
      reserves.add(age().style.minWidth);
    }
    // `7S` to `59S` grew a character and the box did not.
    expect([...reserves]).toEqual([reserve]);
    // …and it grows once, at the turn into the minutes, then holds again.
    tick();
    expect(age().textContent).toBe('AGE 1M 00S');
    const minutes = age().style.minWidth;
    expect(minutes).not.toBe(reserve);
    for (let second = 1; second <= 30; second += 1) tick();
    expect(age().textContent).toBe('AGE 1M 30S');
    expect(age().style.minWidth).toBe(minutes);
  });

  // U-19: the chip says how long the Cell STOOD. A spent Cell's span ends at its
  // death, and a count still running beside the dark lamp would say otherwise.
  it('stops a spent Cell\'s age at its death: one text, in its tier\'s room, through a minute of the clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    const death = Date.now() - 90_000;
    const born = death - (34 * 60 + 9) * 1000;
    const view = render(
      <CellNameChip
        handles={createCellConstellationHandles()}
        id="6035592446766614"
        outpoint="0xf874…0433371c#0"
        live={false}
        lifetime={<CellChipAge bornAtMs={born} deathAtMs={death} />}
        onClose={() => {}}
      />,
    );
    const age = () => view.container.querySelector<HTMLElement>('[data-cell-chip-age]')!;
    expect(age().textContent).toBe(`AGE ${formatAge(born, death)}`);
    expect(age().textContent).toBe('AGE 34M 09S');
    expect(age().style.minWidth).toBe(chipAgeReserve(formatAgeTierChars(born, death)));
    const texts = new Set<string>();
    for (let second = 1; second <= 60; second += 1) {
      act(() => { vi.advanceTimersByTime(HUD_CLOCK_TICK_MS); });
      texts.add(age().textContent ?? '');
    }
    expect([...texts]).toEqual(['AGE 34M 09S']);
  });

  it('lets a live Cell\'s age run, whatever a spent one does', () => {
    const { age, tick } = chipBornSecondsAgo(70);
    expect(age().textContent).toBe('AGE 1M 10S');
    tick();
    expect(age().textContent).toBe('AGE 1M 11S');
  });

  it('stands inside the state line, so the chip\'s own items keep the rules they had', () => {
    const { age } = chipBornSecondsAgo(7);
    const chip = age().closest<HTMLElement>('[data-cell-name-chip]')!;
    // The reserve is the leaf's, one level in: no item of the chip itself
    // gains a measure (the phone's rule — only the outpoint gives way).
    expect(age().parentElement?.parentElement).toBe(chip);
    for (const item of Array.from(chip.children) as HTMLElement[]) expect(item.style.minWidth).toBe('');
  });
});

// B-2 (T33): the chip's outpoint copies whole, and says so in a box reserved
// at its own width — the chip is an obstacle the walk measures.
describe('the chip\'s outpoint a reader takes away', () => {
  it('copies the whole outpoint, keeps its title, and answers in the same box', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const whole = `0x${'f8'.repeat(32)}#0`;
    const { container } = render(
      <CellNameChip
        handles={createCellConstellationHandles()}
        id="6035592446766614"
        outpoint="0xf8f8f8…f8f8f8f8#0"
        outpointWhole={whole}
        live
        lifetime="AGE 2H 03M"
        onClose={() => {}}
      />,
    );
    const control = container.querySelector<HTMLElement>('[data-cell-name-chip] > [role="button"]')!;
    expect(control.getAttribute('title')).toBe('0xf8f8f8…f8f8f8f8#0');
    expect(control.getAttribute('aria-label')).toBe(`Copy outpoint: ${whole}`);
    const word = control.querySelector('[data-hud-copy-word]');
    await act(async () => { fireEvent.click(control); });
    expect(writeText).toHaveBeenCalledWith(whole);
    expect(control.querySelector('[data-hud-copy-word]')).toBe(word);
    expect(word?.getAttribute('data-hud-copy-word')).toBe('COPIED');
  });
});

// T37 (M-5, D-7): a selected fact reaches the stage. The overlay root writes
// the fact's colour once (`--cell-accent` and its alphas); the analysis leader
// — stroke, dot, tag — and the reticle read it and cross on `flip`; the other
// leaders stay rose.
describe('a selected fact reaches the stage (T37)', () => {
  const fade = (property: string) => `${property} ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`;

  it('names the root\'s variables, falling back to the rose the marks wear at rest', () => {
    expect(CELL_ACCENT_VAR).toEqual({
      accent: `var(--cell-accent, ${CELL_CARD_ACCENT})`,
      line: `var(--cell-accent-line, ${rgba(CELL_CARD_ACCENT, 0.72)})`,
      chip: `var(--cell-accent-chip, ${rgba(CELL_CARD_ACCENT, 0.4)})`,
      glow: `var(--cell-accent-glow, ${rgba(CELL_CARD_ACCENT, 0.35)})`,
    });
  });

  it('dresses the analysis leader, its dot and its tag in the fact\'s colour, and leaves the others rose', () => {
    const handles = createCellConstellationHandles();
    const { container } = render(
      <CellConstellationLeaders handles={handles} slots={['analysis', 'specimen', 'reader']} />,
    );
    const over = (slot: string) => container.querySelector<SVGPathElement>(`[data-cell-leader="${slot}"] [data-cell-leader-stroke="over"]`)!;
    const dot = (slot: string) => container.querySelector<SVGCircleElement>(`[data-cell-leader="${slot}"] circle`)!;
    const tag = (slot: string) => container.querySelector<HTMLElement>(`[data-cell-leader-label="${slot}"]`)!;
    expect(over('analysis').style.stroke).toBe(CELL_ACCENT_VAR.line);
    expect(over('analysis').style.transition).toBe(fade('stroke'));
    expect(dot('analysis').style.fill).toBe(CELL_ACCENT_VAR.accent);
    expect(dot('analysis').style.transition).toBe(fade('fill'));
    expect(tag('analysis').style.color).toBe(CELL_ACCENT_VAR.accent);
    expect(tag('analysis').style.border).toContain(CELL_ACCENT_VAR.chip);
    expect(tag('analysis').style.transition).toBe(`${fade('border-color')}, ${fade('color')}`);
    // The presentation attributes stay the rose a reader with no root sees.
    expect(over('analysis').getAttribute('stroke')).toBe(rgba(CELL_CARD_ACCENT, 0.72));
    for (const slot of ['specimen', 'reader']) {
      expect(over(slot).getAttribute('style'), slot).toBeNull();
      expect(dot(slot).getAttribute('style'), slot).toBeNull();
      expect(over(slot).getAttribute('stroke'), slot).toBe(rgba(CELL_CARD_ACCENT, 0.72));
      expect(tag(slot).style.color, slot).not.toContain('var(');
    }
  });

  it('dresses the reticle\'s brackets and glow in it, crossing on flip', () => {
    const handles = createCellConstellationHandles();
    const { container } = render(<CellReticle handles={handles} />);
    const reticle = container.querySelector<HTMLElement>('[data-cell-selection-reticle]')!;
    const brackets = Array.from(reticle.children) as HTMLElement[];
    expect(brackets).toHaveLength(4);
    for (const bracket of brackets) {
      const edges = [bracket.style.borderTop, bracket.style.borderBottom, bracket.style.borderLeft, bracket.style.borderRight].filter(Boolean);
      expect(edges).toHaveLength(2);
      for (const edge of edges) expect(edge).toContain(CELL_ACCENT_VAR.accent);
      expect(bracket.style.transition).toBe(fade('border-color'));
    }
    expect(reticle.style.filter).toContain(CELL_ACCENT_VAR.glow);
    expect(reticle.style.transition).toBe(fade('filter'));
  });
});
