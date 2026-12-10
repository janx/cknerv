import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  DiamondMark,
  Gauge,
  HudPanel,
  PanelHeader,
  PlateFact,
  PlateReadoutRow,
  PLATE_ROW_GAP_PX,
  PLATE_ROW_HOT_WASH_ALPHA,
  PLATE_ROW_SELECTED_WASH_ALPHA,
  ReadoutHeader,
  StatRow,
  STAT_ROW_HEIGHT_PX,
  STAT_ROW_LIFTED_HEIGHT_PX,
} from '../../../src/components/hud/primitives';
import { HUD_CONTROL_FILTER_TRANSITION, HUD_COPY_CONTROL_CLASS, HUD_COPY_WORD_CLASS, HUD_MOTION } from '../../../src/components/hud/hudTheme';
import { clippedTitle, copyControlLabel, CopyText, selectionHeldIn, titleWhenClipped } from '../../../src/components/hud/primitives';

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

// B-2 (T33, D-10): a reader can take a value away. The press copies the WHOLE
// value — the printed one is shortened — and the label says what it did for a
// hold, in a box that never changes; the row is a real control, and a press
// that ends a drag-select takes nothing.
describe('a value a reader can take away (B-2)', () => {
  const FULL = '0x5c8f1a7e3b2d4c6e8f0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a';
  const writeText = vi.fn<(text: string) => Promise<void>>();
  beforeEach(() => {
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function copyRow(copy: string | null = FULL) {
    const view = render(
      <PlateReadoutRow
        accent="#1ad1ff"
        label="OWNER"
        value="0x5c8f1a7e…c3d4e5f6a"
        title={FULL}
        copy={copy}
        rowAttributes={{ 'data-row': 'owner' }}
      />,
    );
    const row = view.container.querySelector<HTMLElement>('[data-row="owner"]')!;
    const label = row.querySelector<HTMLElement>('[data-hud-fact-label]')!;
    const word = label.querySelector<HTMLElement>('[data-hud-copy-word]')!;
    return { ...view, row, label, word };
  }

  it('is a control a keyboard reaches, named for the whole value it copies', () => {
    const { row } = copyRow();
    expect(row.tagName).toBe('DIV');
    expect(row.getAttribute('role')).toBe('button');
    expect(row.tabIndex).toBe(0);
    expect(row.getAttribute('aria-label')).toBe(`Copy owner: ${FULL}`);
    expect(row.getAttribute('aria-label')).toBe(copyControlLabel('OWNER', FULL));
    // The focus ring and the press are the HUD's, opted into by class; the
    // row's own transition keeps the press's ease beside the rail's.
    expect(row.classList.contains(HUD_COPY_CONTROL_CLASS)).toBe(true);
    expect(row.style.transition).toContain(HUD_CONTROL_FILTER_TRANSITION);
    expect(row.style.cursor).toBe('pointer');
    // …and the facts' wash, standing, last.
    expect(row.lastElementChild?.getAttribute('data-hud-wash')).toBe('true');
  });

  it('puts the whole value on the clipboard, and its label reads COPIED for a hold, then returns', async () => {
    vi.useFakeTimers();
    const { row, word } = copyRow();
    const before = word;
    expect(word.getAttribute('data-hud-copy-word')).toBe('rest');
    // At rest the answer is not in the text: the reservation is the sheet's.
    expect(row.textContent).toBe('OWNER0x5c8f1a7e…c3d4e5f6a');
    expect(word.classList.contains(HUD_COPY_WORD_CLASS)).toBe(true);
    await act(async () => { fireEvent.click(row); });
    expect(writeText).toHaveBeenCalledWith(FULL);
    expect(row.getAttribute('data-hud-copy')).toBe('COPIED');
    expect(word.getAttribute('data-hud-copy-word')).toBe('COPIED');
    const [rest, said] = Array.from(word.children) as HTMLElement[];
    expect(rest.textContent).toBe('OWNER');
    expect(rest.style.opacity).toBe('0');
    expect(said.textContent).toBe('COPIED');
    expect(said.style.opacity).toBe('1');
    // One cell, crossed in ink on flip: the two words share a grid area.
    expect(rest.style.gridArea).toBe(said.style.gridArea);
    expect(said.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.hold); });
    expect(row.getAttribute('data-hud-copy')).toBe('ready');
    expect(rest.style.opacity).toBe('1');
    expect(said.style.opacity).toBe('0');
    // The same element throughout: nothing was replaced to say it.
    expect(row.querySelector('[data-hud-copy-word]')).toBe(before);
  });

  it('says BLOCKED where the browser refuses, on the same label', async () => {
    writeText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    const { row, word } = copyRow();
    await act(async () => { fireEvent.click(row); });
    expect(word.getAttribute('data-hud-copy-word')).toBe('BLOCKED');
    expect(word.querySelector('[data-hud-copy-said]')?.textContent).toBe('BLOCKED');
  });

  it('copies on Enter and on Space, and Space scrolls nothing', async () => {
    const { row } = copyRow();
    await act(async () => { fireEvent.keyDown(row, { key: 'Enter' }); });
    expect(writeText).toHaveBeenCalledTimes(1);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    await act(async () => { row.dispatchEvent(space); });
    expect(space.defaultPrevented).toBe(true);
    expect(writeText).toHaveBeenCalledTimes(2);
    // A held key is one press.
    await act(async () => { fireEvent.keyDown(row, { key: 'Enter', repeat: true }); });
    expect(writeText).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.keyDown(row, { key: 'a' }); });
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it('copies nothing on the press that ends a drag-select inside the row', async () => {
    const { row } = copyRow();
    const text = row.querySelector('[data-hud-fact-label]')!.nextElementSibling!.firstChild!;
    const held = { isCollapsed: false, rangeCount: 1, anchorNode: text, focusNode: text } as unknown as Selection;
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue(held);
    await act(async () => { fireEvent.click(row); });
    expect(writeText).not.toHaveBeenCalled();
    // A collapsed selection (a plain click) copies.
    spy.mockReturnValue({ ...held, isCollapsed: true } as unknown as Selection);
    await act(async () => { fireEvent.click(row); });
    expect(writeText).toHaveBeenCalledWith(FULL);
  });

  it('reads a selection as held only when it is not collapsed and ends inside', () => {
    const host = document.createElement('div');
    const inner = document.createTextNode('0xab');
    host.appendChild(inner);
    const outside = document.createTextNode('elsewhere');
    const sel = (over: Partial<Selection>) => ({ isCollapsed: false, rangeCount: 1, anchorNode: null, focusNode: null, ...over }) as Selection;
    expect(selectionHeldIn(null, host)).toBe(false);
    expect(selectionHeldIn(sel({ isCollapsed: true, anchorNode: inner, focusNode: inner }), host)).toBe(false);
    expect(selectionHeldIn(sel({ rangeCount: 0, anchorNode: inner }), host)).toBe(false);
    expect(selectionHeldIn(sel({ anchorNode: outside, focusNode: outside }), host)).toBe(false);
    expect(selectionHeldIn(sel({ anchorNode: outside, focusNode: inner }), host)).toBe(true);
    expect(selectionHeldIn(sel({ anchorNode: inner, focusNode: outside }), host)).toBe(true);
  });

  it('is the same element, not pressable and copying nothing, while its value cannot be read yet', async () => {
    const { row, rerender } = copyRow(null);
    expect(row.getAttribute('role')).toBeNull();
    expect(row.hasAttribute('tabindex')).toBe(false);
    expect(row.getAttribute('data-hud-copy-row')).toBe('held');
    expect(row.classList.contains(HUD_COPY_CONTROL_CLASS)).toBe(false);
    await act(async () => { fireEvent.click(row); });
    expect(writeText).not.toHaveBeenCalled();
    const valueBefore = row.querySelector('[data-hud-fact-label]')!.nextElementSibling;
    rerender(
      <PlateReadoutRow accent="#1ad1ff" label="OWNER" value="0x5c8f1a7e…c3d4e5f6a" title={FULL} copy={FULL} rowAttributes={{ 'data-row': 'owner' }} />,
    );
    const armed = document.querySelector<HTMLElement>('[data-row="owner"]')!;
    // Armed by attributes on the element that was there — the value a walk is
    // lighting is never re-mounted at full ink.
    expect(armed).toBe(row);
    expect(armed.querySelector('[data-hud-fact-label]')!.nextElementSibling).toBe(valueBefore);
    expect(armed.getAttribute('role')).toBe('button');
  });

  it('lights its rail and wash for a mouse and a keyboard, never for a finger', () => {
    const { row } = copyRow();
    const wash = () => (row.lastElementChild as HTMLElement).style.opacity;
    // jsdom has no PointerEvent: a MouseEvent carrying the pointer's type.
    const enter = (pointerType: string) => {
      const event = new MouseEvent('pointerover', { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      fireEvent(row, event);
    };
    enter('touch');
    expect(wash()).toBe('0');
    fireEvent(row, new MouseEvent('pointerout', { bubbles: true }));
    enter('mouse');
    expect(wash()).toBe(String(PLATE_ROW_HOT_WASH_ALPHA));
    expect(row.style.borderLeft).toContain('rgb(26, 209, 255)');
  });

  it('names a value only when the measure clips it, and never repeats a value printed whole', () => {
    const { container } = render(<PlateReadoutRow accent="#1ad1ff" label="VERSION" value="0.201.0" valueAttributes={{ 'data-v': '1' }} />);
    const value = container.querySelector<HTMLElement>('[data-v]')!;
    expect(value.hasAttribute('title')).toBe(false);
    Object.defineProperty(value, 'scrollWidth', { get: () => 240, configurable: true });
    Object.defineProperty(value, 'clientWidth', { get: () => 120, configurable: true });
    fireEvent.pointerEnter(value);
    expect(value.getAttribute('title')).toBe('0.201.0');
  });

  it('copies a line that is not a row, saying it where the value was printed', async () => {
    const { container } = render(<span>PEER // <CopyText value="QmWhole0123" what="peer id">Whole012</CopyText></span>);
    const control = container.querySelector<HTMLElement>('[role="button"]')!;
    expect(control.getAttribute('aria-label')).toBe('Copy peer id: QmWhole0123');
    expect(control.className).toContain(HUD_COPY_CONTROL_CLASS);
    await act(async () => { fireEvent.click(control); });
    expect(writeText).toHaveBeenCalledWith('QmWhole0123');
    expect(control.querySelector('[data-hud-copy-said]')?.textContent).toBe('COPIED');
    // Unarmed, it is the printed text and nothing more.
    const bare = render(<CopyText value={undefined} what="peer id">Whole012</CopyText>);
    expect(bare.container.firstElementChild?.getAttribute('role')).toBeNull();
    expect(bare.container.textContent).toBe('Whole012');
  });
});

// U-42 (batch H, G-b): a copy row's label cell is as wide as `BLOCKED`, so the
// answer moves nothing — and a mark set after the CELL stood further off a
// short word than on the rows beside it (KEY 25 px, PAYOUT 7 px). The mark
// rides inside the cell, after its word, one row gap off it on every row; it
// crosses with the word under the answer.
describe('a mark stands by its word (U-42)', () => {
  const MARK = <span data-test-mark>◇</span>;
  afterEach(() => { vi.useRealTimers(); });

  /** The mark's wrapper, and the text it follows. */
  function markOf(row: Element) {
    const mark = row.querySelector<HTMLElement>('[data-test-mark]')!.parentElement!;
    return { mark, before: mark.previousSibling };
  }

  it('stands one row gap after its word, on a plain row and on a copy row alike', () => {
    const plain = render(<PlateReadoutRow accent="#1ad1ff" label="HASHRATE" value="≈ 85.69 PH/s" mark={MARK} rowAttributes={{ 'data-row': 'plain' }} />);
    const copy = render(<PlateReadoutRow accent="#1ad1ff" label="KEY" value="0xfc20…dfd9" copy="0xfc20a8c8" mark={MARK} rowAttributes={{ 'data-row': 'copy' }} />);
    for (const [view, word] of [[plain, 'HASHRATE'], [copy, 'KEY']] as const) {
      const row = view.container.firstElementChild!;
      const { mark, before } = markOf(row);
      // Directly after the word's own text — nothing between them but the gap.
      expect(before?.nodeType).toBe(Node.TEXT_NODE);
      expect(before?.textContent).toBe(word);
      expect(mark.style.marginLeft).toBe(`${PLATE_ROW_GAP_PX}px`);
      // Inside the label's cell, never after it.
      const label = row.firstElementChild!.firstElementChild!;
      expect(label.contains(mark)).toBe(true);
      expect(label.nextElementSibling?.contains(mark) ?? false).toBe(false);
    }
    // On the copy row the cell that reserves the answer holds the word AND the
    // mark: the reservation stands after both, not between them.
    const copyRow = copy.container.firstElementChild!;
    const cell = copyRow.querySelector<HTMLElement>('[data-hud-copy-word]')!;
    expect(cell.contains(markOf(copyRow).mark)).toBe(true);
  });

  it('crosses with its word under the answer, and the row moves nothing', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { container } = render(<PlateReadoutRow accent="#1ad1ff" label="KEY" value="0xfc20…dfd9" copy="0xfc20a8c8" mark={MARK} rowAttributes={{ 'data-row': 'copy' }} />);
    const row = container.firstElementChild as HTMLElement;
    const { mark } = markOf(row);
    const restWord = mark.parentElement as HTMLElement;
    const value = row.firstElementChild!.lastElementChild;
    expect(restWord.style.opacity).toBe('1');
    await act(async () => { fireEvent.click(row); });
    expect(writeText).toHaveBeenCalledWith('0xfc20a8c8');
    expect(row.querySelector('[data-hud-copy-said]')?.textContent).toBe('COPIED');
    // The word and its mark fade together; nothing is re-mounted or re-laid.
    expect(restWord.style.opacity).toBe('0');
    expect(markOf(row).mark).toBe(mark);
    expect(row.firstElementChild!.lastElementChild).toBe(value);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.hold); });
    expect(restWord.style.opacity).toBe('1');
  });
});
