import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';
import {
  DiamondMark,
  Gauge,
  HudPanel,
  PanelHeader,
  PlateFact,
  PlateReadoutRow,
  PLATE_ROW_HOT_WASH_ALPHA,
  PLATE_ROW_SELECTED_WASH_ALPHA,
  ReadoutHeader,
  StatRow,
  STAT_ROW_HEIGHT_PX,
  STAT_ROW_LIFTED_HEIGHT_PX,
} from '../../../src/components/hud/primitives';
import { HUD_MOTION } from '../../../src/components/hud/hudTheme';
import { clippedTitle, titleWhenClipped } from '../../../src/components/hud/primitives';

afterEach(cleanup);

describe('hud primitives', () => {
  it('HudPanel renders children inside a positioned box', () => {
    const { container } = render(<HudPanel><span>x</span></HudPanel>);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.position).toBe('absolute');
    expect(box.textContent).toContain('x');
  });
  it('PanelHeader shows english + cjk + index', () => {
    const { container } = render(<PanelHeader en="Network" cjk="网络" idx="NET-02" />);
    expect(container.textContent).toContain('Network');
    expect(container.textContent).toContain('网络');
    expect(container.textContent).toContain('NET-02');
  });
  it('StatRow shows label + value', () => {
    const { container } = render(<StatRow label="Peers">47</StatRow>);
    expect(container.textContent).toContain('Peers');
    expect(container.textContent).toContain('47');
  });
  it('StatRow stands at the rail rhythm, and taller by the rung it lifts', () => {
    // A plain row is the rhythm; a lifted one is the rhythm plus the ascent its
    // numeral adds, so the row underneath keeps its 17 px of baseline. Rendered
    // rather than read off the constant: what has to be true is that the prop
    // reaches the box.
    const plain = render(<StatRow label="Peers">47</StatRow>);
    expect((plain.container.firstElementChild as HTMLElement).style.height)
      .toBe(`${STAT_ROW_HEIGHT_PX}px`);
    cleanup();
    for (const [rung, height] of Object.entries(STAT_ROW_LIFTED_HEIGHT_PX)) {
      const { container } = render(
        <StatRow label="Tip" lifted={rung as keyof typeof STAT_ROW_LIFTED_HEIGHT_PX}>47</StatRow>,
      );
      const box = container.firstElementChild as HTMLElement;
      expect(box.style.height, rung).toBe(`${height}px`);
      expect(box.dataset.hudStatLift, rung).toBe(rung);
      cleanup();
    }
  });
  it('Gauge fills to the ratio percentage', () => {
    const { container } = render(<Gauge ratio={0.5} color="#27FF5A" />);
    const fill = container.querySelector('[data-fill]') as HTMLElement;
    expect(fill.style.width).toBe('50%');
  });
  it('Gauge clamps out-of-range ratios to 100%', () => {
    const { container } = render(<Gauge ratio={2} color="#27FF5A" />);
    expect((container.querySelector('[data-fill]') as HTMLElement).style.width).toBe('100%');
  });
  it('ReadoutHeader presents domain and freshness without source provenance', () => {
    const { container } = render(
      <ReadoutHeader title="TX HORIZON" meta="AS OF #100" accent="#20F0FF" stale />,
    );
    expect(container.querySelector('[data-readout-title]')?.textContent).toBe('TX HORIZON');
    expect(container.querySelector('[data-readout-meta]')?.textContent).toBe('· AS OF #100');
    expect(container.querySelector('[data-readout-stale]')?.textContent).toBe('· STALE');
    expect(container.textContent).not.toContain('INDEXED');
  });
  it('DiamondMark draws one shape, four fills and a halo sized to itself', () => {
    // The mark eleven sites were cutting by hand. What is pinned is the part a
    // call site can no longer get wrong: the rotation, which never reaches a
    // caller, and the fill, which was the same shape spelled four ways.
    const { container } = render(
      <>
        <DiamondMark color="#20F0FF" size={4} />
        <DiamondMark color="#20F0FF" fill="ground" centered="both" />
        <DiamondMark color="#20F0FF" fill="wash" glow={false} />
        <DiamondMark color="#20F0FF" fill="solid" attrs={{ 'data-probe': 'yes' }} />
      </>,
    );
    const marks = Array.from(container.querySelectorAll<HTMLElement>('[data-diamond-mark]'));
    expect(marks.map((mark) => mark.dataset.diamondMark))
      .toEqual(['none', 'ground', 'wash', 'solid']);
    for (const mark of marks) expect(mark.style.transform).toContain('rotate(45deg)');
    expect(marks[1].style.transform).toBe('translate(-50%, -50%) rotate(45deg)');
    // …the halo grows with the mark rather than being chosen per site, and a
    // mark asked for none has none.
    expect(marks[0].style.boxShadow).toContain('0 0 6px');
    expect(marks[2].style.boxShadow).toBe('');
    // …and a site's own hooks survive the primitive.
    expect(marks[3].getAttribute('data-probe')).toBe('yes');
  });
});

describe('a wash that can fade', () => {
  const ACCENT = '#1AD1FF';
  /** A pointer that hovers, as `PlateFact` asks for one. */
  const enter = (row: HTMLElement, pointerType = 'mouse') => {
    const event = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    fireEvent(row, event);
  };
  const leave = (row: HTMLElement) => fireEvent(row, new MouseEvent('pointerout', { bubbles: true }));

  const rows = [
    {
      name: 'PlateReadoutRow',
      draw: (selected: boolean) => (
        <PlateReadoutRow accent={ACCENT} label="LINK" value="LIVE" onActivate={() => {}} selected={selected} />
      ),
    },
    {
      name: 'PlateFact',
      draw: (selected: boolean) => (
        <PlateFact accent={ACCENT} label="LOCK" value="UNLISTED" onActivate={() => {}} selected={selected} />
      ),
    },
  ];

  it.each(rows)('$name keeps its gradient standing in a child and moves only its opacity', ({ draw }) => {
    const { container, rerender } = render(draw(false));
    const row = container.querySelector('button') as HTMLElement;
    const washes = row.querySelectorAll<HTMLElement>('[data-hud-wash]');
    expect(washes).toHaveLength(1);
    const wash = washes[0];

    // One gradient, standing at full strength in the row's accent…
    expect(wash.style.background).toContain('linear-gradient(90deg,');
    expect(wash.style.background).toContain('88%');
    // …and its weight is the state: none at rest, half under a pointer, all of it pressed.
    expect(Number(wash.style.opacity)).toBe(0);
    enter(row);
    expect(Number(wash.style.opacity)).toBe(PLATE_ROW_HOT_WASH_ALPHA);
    leave(row);
    expect(Number(wash.style.opacity)).toBe(0);
    rerender(draw(true));
    expect(Number(wash.style.opacity)).toBe(PLATE_ROW_SELECTED_WASH_ALPHA);
    // The same child across every state: a wash that re-mounted could not ease.
    expect(row.querySelector('[data-hud-wash]')).toBe(wash);

    // Opacity is what eases, on the state-change rung.
    expect(wash.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    // …and nothing on the row still asks a gradient to transition.
    expect(row.style.background).toBe('transparent');
    expect(row.style.transition).not.toMatch(/(?<![\w-])background(?![\w-])/);
    // The rail and the label ease with it.
    expect(row.style.transition).toContain(`border-color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    const label = row.querySelector('[data-hud-fact-label]') as HTMLElement;
    expect(label.style.transition).toBe(`color ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
  });

  it.each(rows)('$name\'s wash takes no room, no hit and no ink from the row', ({ draw }) => {
    const { container } = render(draw(true));
    const row = container.querySelector('button') as HTMLElement;
    const wash = row.querySelector('[data-hud-wash]') as HTMLElement;
    // Out of flow and filling the row, so the row measures what it measured.
    expect(wash.style.position).toBe('absolute');
    expect([wash.style.top, wash.style.right, wash.style.bottom, wash.style.left]).toEqual(['0px', '0px', '0px', '0px']);
    // Pointer-inert, so the row's hit box is the row's.
    expect(wash.style.pointerEvents).toBe('none');
    // Under the row's ink: behind the content, inside a stacking context the
    // row owns, so it can never drop beneath the plate.
    expect(wash.style.zIndex).toBe('-1');
    expect(row.style.position).toBe('relative');
    expect(row.style.isolation).toBe('isolate');
    expect(wash.getAttribute('aria-hidden')).toBe('true');
    expect(wash.textContent).toBe('');
  });
});

// B-3 (T32): a native tooltip over text already printed in full repeats it on
// top of whatever is under the pointer — over the Cell card, the braid.
describe('a title only where the text is clipped (B-3)', () => {
  it('names the text only when its box is narrower than the text', () => {
    expect(clippedTitle(120, 120, 'LIVE')).toBeUndefined();
    expect(clippedTitle(119, 120, 'LIVE')).toBeUndefined();
    expect(clippedTitle(121, 120, 'LIVE')).toBe('LIVE');
    expect(clippedTitle(400, 120, null)).toBeUndefined();
    expect(clippedTitle(400, 120, '')).toBeUndefined();
  });

  it('writes the title on the element when a pointer enters a clipped box, and takes it back when the text fits', () => {
    const { container } = render(<span {...titleWhenClipped('0x7c7c…7c7c:0')}>0x7c7c…7c7c:0</span>);
    const span = container.firstElementChild as HTMLElement;
    const widths = { scroll: 240, client: 120 };
    Object.defineProperty(span, 'scrollWidth', { get: () => widths.scroll, configurable: true });
    Object.defineProperty(span, 'clientWidth', { get: () => widths.client, configurable: true });
    expect(span.hasAttribute('title')).toBe(false);
    fireEvent.pointerEnter(span);
    expect(span.getAttribute('title')).toBe('0x7c7c…7c7c:0');
    widths.scroll = 120;
    fireEvent.pointerLeave(span);
    fireEvent.pointerEnter(span);
    expect(span.hasAttribute('title')).toBe(false);
  });
});
