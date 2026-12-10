// T16 (R6, D-4, D-5): one scroll gauge wherever a scroller cannot be avoided —
// 14 px edge fades, a 1 px gutter line and a diamond at the scroll position, in
// the surface's accent, the native bar hidden under it. The state is written on
// the viewport from the scroll event, never through a render. The route ledger
// drew it first and keeps rendering exactly as it did.
import { useRef, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('leva', () => ({
  useControls: () => [{ quality: 'auto' }, vi.fn()],
}));

import {
  SCROLL_GAUGE_EDGE_EPSILON_PX,
  ScrollGauge,
  scrollGaugeState,
  syncScrollGauge,
  useScrollGauge,
} from '../../../src/components/hud/ScrollGauge';
import { PlatePage } from '../../../src/components/hud/PlatePages';
import PanelSheet from '../../../src/components/hud/PanelSheet';
import StatusStrip from '../../../src/components/hud/StatusStrip';
import { ROUTE_LEDGER_SCROLL_GAUGE_NAMES } from '../../../src/components/hud/ConsensusIdentityPlate';
import { RAIL_PANE_ACCENT, RailPane } from '../../../src/components/hud/railPane';
import ConstellationPanel from '../../../src/components/hud/ConstellationPanel';
import { createCellConstellationHandles } from '../../../src/components/hud/cellConstellationFrame';
import {
  HUD_COLORS,
  SCROLL_GAUGE,
  injectHudTheme,
  rgba,
  scrollGaugeRules,
} from '../../../src/components/hud/hudTheme';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.getElementById('cknerv-hud-theme')?.remove();
});

/** jsdom lays nothing out: hand a scroller the three numbers a browser would. */
function lay(scroller: HTMLElement, { clientHeight, scrollHeight, scrollTop = 0 }: {
  clientHeight: number; scrollHeight: number; scrollTop?: number;
}) {
  Object.defineProperties(scroller, {
    clientHeight: { configurable: true, value: clientHeight },
    scrollHeight: { configurable: true, value: scrollHeight },
    scrollTop: { configurable: true, writable: true, value: scrollTop },
  });
}

const stateOf = (viewport: Element) => ({
  scrollable: viewport.getAttribute('data-scrollable'),
  before: viewport.getAttribute('data-scroll-before'),
  after: viewport.getAttribute('data-scroll-after'),
  progress: (viewport as HTMLElement).style.getPropertyValue('--scroll-progress'),
});

describe('scrollGaugeState — what the gauge shows', () => {
  it.each<[string, number, number, number, ReturnType<typeof scrollGaugeState>]>([
    ['at the top', 0, 300, 100, { scrollable: true, before: false, after: true, progress: 0 }],
    ['in the middle', 100, 300, 100, { scrollable: true, before: true, after: true, progress: 0.5 }],
    ['at the end', 200, 300, 100, { scrollable: true, before: true, after: false, progress: 1 }],
    ['not scrollable (it fits)', 0, 124, 124, { scrollable: false, before: false, after: false, progress: 0 }],
    ['not scrollable (a subpixel of overflow)', 0, 124.6, 124, { scrollable: false, before: false, after: false, progress: 0 }],
    ['pulled past the top (a rubber band)', -30, 300, 100, { scrollable: true, before: false, after: true, progress: 0 }],
    ['pulled past the end', 260, 300, 100, { scrollable: true, before: true, after: false, progress: 1 }],
  ])('%s', (_where, top, height, client, expected) => {
    expect(scrollGaugeState(top, height, client)).toEqual(expected);
  });

  it('reads an edge within its pixel of tolerance as reached', () => {
    expect(SCROLL_GAUGE_EDGE_EPSILON_PX).toBe(1);
    expect(scrollGaugeState(0.5, 300, 100).before).toBe(false);
    expect(scrollGaugeState(199.5, 300, 100).after).toBe(false);
  });
});

function Harness({ enabled = true, onRender, children }: { enabled?: boolean; onRender?: () => void; children?: ReactNode }) {
  onRender?.();
  const ref = useRef<HTMLDivElement>(null);
  useScrollGauge(ref, { enabled });
  return (
    <div data-scroll-gauge-viewport="true" data-testid="viewport">
      <div ref={ref} data-testid="scroller">{children}</div>
      <ScrollGauge />
    </div>
  );
}

describe('useScrollGauge — the state on the viewport, from the scroller', () => {
  it('writes top / middle / end / not scrollable from the scroll event itself', () => {
    const { getByTestId } = render(<Harness />);
    const scroller = getByTestId('scroller');
    const viewport = getByTestId('viewport');
    // jsdom: nothing to scroll until the browser's numbers are handed over.
    expect(stateOf(viewport)).toEqual({ scrollable: 'false', before: 'false', after: 'false', progress: '0.00%' });
    lay(scroller, { clientHeight: 124, scrollHeight: 191 });
    fireEvent.scroll(scroller);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'false', after: 'true', progress: '0.00%' });
    scroller.scrollTop = 33.5;
    fireEvent.scroll(scroller);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'true', progress: '50.00%' });
    scroller.scrollTop = 67;
    fireEvent.scroll(scroller);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'false', progress: '100.00%' });
    lay(scroller, { clientHeight: 124, scrollHeight: 124 });
    fireEvent(window, new Event('resize'));
    expect(stateOf(viewport)).toEqual({ scrollable: 'false', before: 'false', after: 'false', progress: '0.00%' });
  });

  it('moves the diamond without a render per scroll event', () => {
    const onRender = vi.fn();
    const { getByTestId } = render(<Harness onRender={onRender} />);
    const scroller = getByTestId('scroller');
    lay(scroller, { clientHeight: 100, scrollHeight: 400 });
    const renders = onRender.mock.calls.length;
    for (let top = 0; top <= 300; top += 10) {
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    }
    expect(stateOf(getByTestId('viewport')).progress).toBe('100.00%');
    expect(onRender.mock.calls.length).toBe(renders);
  });

  it('re-reads after a render of its owner (a page turned, content replaced)', () => {
    const { getByTestId, rerender } = render(<Harness><p>one</p></Harness>);
    const scroller = getByTestId('scroller');
    lay(scroller, { clientHeight: 100, scrollHeight: 100 });
    rerender(<Harness><p>one</p><p>two</p></Harness>);
    expect(stateOf(getByTestId('viewport')).scrollable).toBe('false');
    lay(scroller, { clientHeight: 100, scrollHeight: 260, scrollTop: 0 });
    rerender(<Harness><p>one</p><p>two</p><p>three</p></Harness>);
    expect(stateOf(getByTestId('viewport'))).toMatchObject({ scrollable: 'true', after: 'true' });
  });

  it('a scroller promised never to scroll writes nothing, and one that stops being gauged is left inert', () => {
    const { getByTestId, rerender } = render(<Harness enabled={false} />);
    expect(getByTestId('viewport').hasAttribute('data-scrollable')).toBe(false);
    const scroller = getByTestId('scroller');
    lay(scroller, { clientHeight: 100, scrollHeight: 300, scrollTop: 100 });
    rerender(<Harness />);
    expect(stateOf(getByTestId('viewport'))).toMatchObject({ scrollable: 'true', before: 'true' });
    rerender(<Harness enabled={false} />);
    expect(stateOf(getByTestId('viewport'))).toEqual({ scrollable: 'false', before: 'false', after: 'false', progress: '0.00%' });
    fireEvent.scroll(scroller);
    expect(stateOf(getByTestId('viewport')).scrollable).toBe('false');
  });

  it('draws two fades and a gutter with its diamond, all hidden from assistive technology', () => {
    const { getByTestId } = render(<Harness />);
    const viewport = getByTestId('viewport');
    const edges = viewport.querySelectorAll(`.${SCROLL_GAUGE.edge}`);
    expect(Array.from(edges).map((edge) => edge.getAttribute('data-scroll-gauge-edge'))).toEqual(['before', 'after']);
    const position = viewport.querySelector(`.${SCROLL_GAUGE.position}`)!;
    expect(position.parentElement).toBe(viewport);
    expect(position.querySelector(`.${SCROLL_GAUGE.marker}`)).not.toBeNull();
    for (const part of [...Array.from(edges), position]) {
      expect(part.getAttribute('aria-hidden')).toBe('true');
      expect(part.textContent).toBe('');
    }
  });
});

describe('the rule set — one geometry, worn twice', () => {
  it('draws the generic gauge in the viewport\'s accent, over its edge, and hides the native bar under it', () => {
    injectHudTheme(document);
    const css = document.getElementById('cknerv-hud-theme')!.textContent!;
    expect(css).toContain('.cknerv-scroll-gauge-edge{position:absolute;left:0;right:9px;z-index:2;height:14px;pointer-events:none;opacity:0}');
    expect(css).toContain(`.cknerv-scroll-gauge-edge-before{top:0;background:linear-gradient(180deg,${rgba(HUD_COLORS.stageGround, 0.98)},${rgba(HUD_COLORS.stageGround, 0)})`);
    expect(css).toContain('.cknerv-scroll-gauge-position{position:absolute;top:3px;right:4px;bottom:3px;z-index:3;width:4px;border-right:1px solid color-mix(in srgb,var(--scroll-accent,#20F0FF) 18%,transparent)');
    expect(css).toContain('.cknerv-scroll-gauge-marker{position:absolute;left:100%;top:var(--scroll-progress,0%);width:4px;height:4px;');
    expect(css).toContain('[data-scroll-gauge-viewport][data-scrollable="true"] > .cknerv-scroll-gauge-position{opacity:1}');
    expect(css).toContain('[data-scroll-gauge-viewport][data-scroll-before="true"] > .cknerv-scroll-gauge-edge-before{opacity:1}');
    expect(css).toContain('[data-scroll-gauge-viewport][data-scroll-after="true"] > .cknerv-scroll-gauge-edge-after{opacity:1}');
    expect(css).toContain('.cknerv-scroll-gauge-scroller{scrollbar-width:none}');
    expect(css).toContain('.cknerv-scroll-gauge-scroller::-webkit-scrollbar{display:none}');
    expect(css).toContain('@media (prefers-reduced-motion:reduce){.cknerv-scroll-gauge-edge{transition:none}}');
    // One affordance: nothing the gauge wears paints a native bar.
    const gaugeRules = css.split('\n').filter((line) => line.includes('cknerv-scroll-gauge'));
    expect(gaugeRules.length).toBeGreaterThan(8);
    for (const rule of gaugeRules) expect(rule).not.toMatch(/scrollbar-color|scrollbar-width:thin/);
  });

  it('renders the route ledger\'s gauge exactly as it was: its names, its inks, its rules byte for byte', () => {
    // The ledger's state names, as its stylesheet and its tests read them.
    expect(ROUTE_LEDGER_SCROLL_GAUGE_NAMES).toEqual({
      scrollable: 'data-memory-evidence-route-scrollable',
      before: 'data-memory-evidence-route-scroll-before',
      after: 'data-memory-evidence-route-scroll-after',
      progress: '--route-ledger-scroll-progress',
    });
    injectHudTheme(document);
    const css = document.getElementById('cknerv-hud-theme')!.textContent!;
    // The five rules as they stood in `hudTheme.ts` before the gauge was lifted
    // out of them (captured at f2cb1f84, written out here as the pin).
    const before = [
      '.cknerv-memory-route-scroll-edge{position:absolute;left:0;right:9px;z-index:2;height:14px;pointer-events:none;opacity:0}',
      '.cknerv-memory-route-scroll-edge-before{top:0;background:linear-gradient(180deg,rgba(2,3,10,0.98),rgba(2,3,10,0));box-shadow:inset 0 1px 0 rgba(32,240,255,0.14)}',
      '.cknerv-memory-route-scroll-edge-after{bottom:0;background:linear-gradient(0deg,rgba(2,3,10,0.98),rgba(2,3,10,0));box-shadow:inset 0 -1px 0 rgba(32,240,255,0.14)}',
      '.cknerv-memory-route-scroll-position{position:absolute;top:3px;right:4px;bottom:3px;z-index:3;width:4px;border-right:1px solid rgba(32,240,255,0.18);pointer-events:none;opacity:0}',
      '.cknerv-memory-route-scroll-position-marker{position:absolute;left:100%;top:var(--route-ledger-scroll-progress,0%);width:4px;height:4px;border:1px solid rgba(201,248,255,0.88);background:#000000;box-shadow:0 0 6px rgba(32,240,255,0.72);transform:translate(-50%,-50%) rotate(45deg)}',
    ].join('\n');
    expect(css).toContain(before);
    expect(css).toContain(
      '@media (max-width:1100px){.cknerv-memory-route-ledger{position:static;width:auto;max-height:100px;margin:4px 4px 2px 0;overflow:hidden}'
      + '.cknerv-memory-route-ledger-scroll{overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(32,240,255,0.28) transparent;padding-right:8px}'
      + '.cknerv-memory-route-ledger-viewport[data-memory-evidence-route-scrollable="true"] .cknerv-memory-route-scroll-position{opacity:1}'
      + '.cknerv-memory-route-ledger-viewport[data-memory-evidence-route-scroll-before="true"] .cknerv-memory-route-scroll-edge-before{opacity:1}'
      + '.cknerv-memory-route-ledger-viewport[data-memory-evidence-route-scroll-after="true"] .cknerv-memory-route-scroll-edge-after{opacity:1}'
      + '.cknerv-memory-route-connector,.cknerv-memory-route-connector-tail{display:none}}',
    );
  });

  it('writes the ledger\'s state under its own names, as the ledger did', () => {
    const viewport = document.createElement('div');
    const scroller = document.createElement('div');
    viewport.append(scroller);
    lay(scroller, { clientHeight: 72, scrollHeight: 147, scrollTop: 37.5 });
    syncScrollGauge(scroller, viewport, ROUTE_LEDGER_SCROLL_GAUGE_NAMES);
    expect(viewport.getAttribute('data-memory-evidence-route-scrollable')).toBe('true');
    expect(viewport.getAttribute('data-memory-evidence-route-scroll-before')).toBe('true');
    expect(viewport.getAttribute('data-memory-evidence-route-scroll-after')).toBe('true');
    expect(viewport.style.getPropertyValue('--route-ledger-scroll-progress')).toBe('50.00%');
    expect(viewport.hasAttribute('data-scrollable')).toBe(false);
  });

  it('is one generator: the same scope in, the same rules out', () => {
    const scope = {
      viewport: '.v', combinator: ' > ' as const, edge: '.e', edgeBefore: '.eb', edgeAfter: '.ea', position: '.p', marker: '.m',
      scrollable: 'data-s', before: 'data-b', after: 'data-a', progress: '--p',
      ink: { edgeLine: 'red', line: 'green', marker: 'blue', glow: 'gold' },
    };
    const rules = scrollGaugeRules(scope);
    expect(rules.states).toBe('.v[data-s="true"] > .p{opacity:1}.v[data-b="true"] > .eb{opacity:1}.v[data-a="true"] > .ea{opacity:1}');
    expect(rules.dress).toContain('.m{position:absolute;left:100%;top:var(--p,0%);');
    expect(rules.dress).toContain('border-right:1px solid green');
  });
});

describe('the gauge on every phone scroller', () => {
  it('a plate page that may scroll wears it over its own box, in the plate\'s accent, and takes no room', () => {
    const { container } = render(
      <div style={{ height: 124 }}>
        <PlatePage id="dossier" scroll="auto" accent={HUD_COLORS.peerWire}><p>reading</p></PlatePage>
      </div>,
    );
    const page = container.querySelector<HTMLElement>('[data-plate-page="dossier"]')!;
    const viewport = page.parentElement!;
    expect(viewport.getAttribute('data-plate-page-viewport')).toBe('dossier');
    expect(viewport.getAttribute('data-scroll-gauge-viewport')).toBe('true');
    expect(viewport.style.getPropertyValue('--scroll-accent')).toBe(HUD_COLORS.peerWire);
    expect(viewport.style.position).toBe('relative');
    expect(viewport.style.height).toBe('100%');
    // The page is the scroller it always was, its native bar hidden.
    expect(page.classList.contains(SCROLL_GAUGE.scroller)).toBe(true);
    expect(page.style.overflowY).toBe('auto');
    expect(page.style.height).toBe('100%');
    expect(page.style.padding).toBe('');
    expect(page.style.width).toBe('');
    // The gauge's parts are the viewport's, beside the page — not in its flow.
    expect(Array.from(viewport.children).map((child) => child.getAttribute('data-plate-page') ?? child.className))
      .toEqual(['dossier', `${SCROLL_GAUGE.edge} ${SCROLL_GAUGE.edgeBefore}`, `${SCROLL_GAUGE.edge} ${SCROLL_GAUGE.edgeAfter}`, SCROLL_GAUGE.position]);
    lay(page, { clientHeight: 124, scrollHeight: 191, scrollTop: 67 });
    fireEvent.scroll(page);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'false', progress: '100.00%' });
  });

  it('a page that fits wears none of it, in the same viewport (a page that changes between the two keeps its element)', () => {
    const { container, rerender } = render(<PlatePage id="link" scroll="none"><p>six facts</p></PlatePage>);
    const page = container.querySelector<HTMLElement>('[data-plate-page="link"]')!;
    const viewport = page.parentElement!;
    expect(viewport.hasAttribute('data-scroll-gauge-viewport')).toBe(false);
    expect(viewport.querySelector(`.${SCROLL_GAUGE.position}`)).toBeNull();
    expect(page.classList.contains(SCROLL_GAUGE.scroller)).toBe(false);
    expect(page.style.overflowY).toBe('hidden');
    rerender(<PlatePage id="link" scroll="auto"><p>six facts</p></PlatePage>);
    expect(container.querySelector('[data-plate-page="link"]')).toBe(page);
    expect(viewport.querySelector(`.${SCROLL_GAUGE.position}`)).not.toBeNull();
  });

  it('a sheet\'s body wears it in the sheet\'s accent; MENU scrolls through the same body', () => {
    const { container } = render(
      <PanelSheet
        id="menu"
        dock="right"
        top={44}
        floor={0}
        describe={() => ({ label: 'MENU', closeTitle: 'Close MENU', accent: HUD_COLORS.cyanWire })}
        onClose={() => {}}
        reducedMotion
      >
        {() => <div role="menu" data-phone-menu>rows</div>}
      </PanelSheet>,
    );
    const body = container.querySelector<HTMLElement>('[data-phone-sheet-body]')!;
    const viewport = body.parentElement!;
    expect(viewport.hasAttribute('data-phone-sheet-viewport')).toBe(true);
    expect(viewport.getAttribute('data-scroll-gauge-viewport')).toBe('true');
    expect(viewport.style.getPropertyValue('--scroll-accent')).toBe(HUD_COLORS.cyanWire);
    expect(body.classList.contains(SCROLL_GAUGE.scroller)).toBe(true);
    expect(body.style.overflowY).toBe('auto');
    expect(body.contains(container.querySelector('[data-phone-menu]'))).toBe(true);
    expect(viewport.querySelector(`:scope > .${SCROLL_GAUGE.position}`)).not.toBeNull();
    // GL·08 on its side: 304 px of panel in a 292 px body.
    lay(body, { clientHeight: 292, scrollHeight: 304 });
    fireEvent.scroll(body);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'false', after: 'true', progress: '0.00%' });
    body.scrollTop = 12;
    fireEvent.scroll(body);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'false', progress: '100.00%' });
  });

  it('the desktop PANELS menu wears it only when it overflows, on a box laid exactly over the menu', () => {
    vi.stubGlobal('innerWidth', 900);
    vi.stubGlobal('innerHeight', 520);
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function measured(this: HTMLElement) {
      if (!this.hasAttribute('data-panel-visibility-control')) return original.call(this);
      return { x: 192, y: 4, left: 192, top: 4, right: 270, bottom: 26, width: 78, height: 22, toJSON: () => ({}) } as DOMRect;
    };
    try {
      const panels = [
        { id: 'chain', code: 'CKB·01', label: 'COMMON KNOWLEDGE BASE', visible: true, defaultVisible: true },
        { id: 'pulse', code: 'ECG·04', label: 'PULSE', visible: true, defaultVisible: true },
      ];
      const { container } = render(<StatusStrip panelControls={panels} onPanelVisibilityChange={() => {}} compact />);
      fireEvent.click(container.querySelector('[data-panel-visibility-toggle]') as HTMLElement);
      const menu = container.querySelector<HTMLElement>('[data-panel-visibility-menu]')!;
      const gauge = container.querySelector<HTMLElement>('[data-panel-visibility-menu-gauge]')!;
      expect(menu.classList.contains(SCROLL_GAUGE.scroller)).toBe(true);
      expect(gauge.getAttribute('data-scroll-gauge-viewport')).toBe('true');
      expect(gauge.getAttribute('aria-hidden')).toBe('true');
      expect(gauge.style.pointerEvents).toBe('none');
      // The menu's own box: its placement, and its cap for a height.
      expect(gauge.style.top).toBe(menu.style.top);
      expect(gauge.style.left).toBe(menu.style.left);
      expect(gauge.style.width).toBe(menu.style.width);
      expect(gauge.style.height).toBe(menu.style.maxHeight);
      expect(gauge.style.getPropertyValue('--scroll-accent')).toBe(HUD_COLORS.orange);
      // A menu that fits shows nothing.
      lay(menu, { clientHeight: 180, scrollHeight: 180 });
      fireEvent.scroll(menu);
      expect(stateOf(gauge).scrollable).toBe('false');
      // One that overflows does.
      lay(menu, { clientHeight: 300, scrollHeight: 405, scrollTop: 0 });
      act(() => { fireEvent.scroll(menu); });
      expect(stateOf(gauge)).toEqual({ scrollable: 'true', before: 'false', after: 'true', progress: '0.00%' });
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });
});

// T35 (B-4): the desktop's scrollers wear the same gauge — the rails' panes
// (CKB·01, STAGE·07, RENDER·08, DAO·05, the narrow mesh rail) in the rails'
// orange, and the Cell register when the band caps it in the plate's accent.
// The native bars and the register's static foot fade go; the gauge stands over
// the scroller's right edge and takes no width from the pane.
describe('the gauge on the desktop\'s scrollers', () => {
  it('stands every rail pane in a gauge viewport, its parts over the scroller, the native bar hidden', () => {
    const { container } = render(<RailPane attributes={{ 'data-hud-panel': 'dao' }}><div style={{ height: 900 }}>DAO</div></RailPane>);
    const viewport = container.querySelector<HTMLElement>('[data-hud-panel="dao"]')!;
    const scroller = viewport.querySelector<HTMLElement>(':scope > [data-hud-pane-scroller]')!;
    expect(viewport.hasAttribute(SCROLL_GAUGE.viewport)).toBe(true);
    expect(viewport.style.getPropertyValue(SCROLL_GAUGE.accent)).toBe(RAIL_PANE_ACCENT);
    expect(RAIL_PANE_ACCENT).toBe(HUD_COLORS.orange);
    expect(scroller.classList.contains(SCROLL_GAUGE.scroller)).toBe(true);
    expect(scroller.style.scrollbarWidth ?? '').toBe('');
    expect(scroller.style.getPropertyValue('scrollbar-color')).toBe('');
    // The gauge's three parts are the viewport's own children, after the scroller.
    expect(Array.from(viewport.children).slice(1).map((part) => part.getAttribute('data-scroll-gauge-edge') ?? part.getAttribute('data-scroll-gauge-position')))
      .toEqual(['before', 'after', 'true']);
  });

  it('follows the pane\'s scroll: nothing to show at rest, the edges and the diamond once it overflows', () => {
    const { container } = render(<RailPane attributes={{ 'data-hud-panel': 'chain' }}><div>CKB</div></RailPane>);
    const viewport = container.querySelector<HTMLElement>('[data-hud-panel="chain"]')!;
    const scroller = viewport.querySelector<HTMLElement>('[data-hud-pane-scroller]')!;
    expect(stateOf(viewport).scrollable).toBe('false');
    lay(scroller, { clientHeight: 300, scrollHeight: 900, scrollTop: 0 });
    fireEvent.scroll(scroller);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'false', after: 'true', progress: '0.00%' });
    scroller.scrollTop = 600;
    fireEvent.scroll(scroller);
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'false', progress: '100.00%' });
  });

  it('dresses the capped Cell register in the plate\'s accent, its foot fade the gauge\'s after edge', () => {
    const accent = HUD_COLORS.cellRose;
    const { container } = render(
      <ConstellationPanel slot="analysis" handles={createCellConstellationHandles()} title="CKBYTES ANALYSIS" closeTitle="Close CKBYTES ANALYSIS" accent={accent} onClose={() => {}}>
        <div>REGISTER</div>
      </ConstellationPanel>,
    );
    const viewport = container.querySelector<HTMLElement>('[data-cell-panel-viewport="analysis"]')!;
    const scroller = viewport.querySelector<HTMLElement>(':scope > [data-cell-panel-scroller="analysis"]')!;
    expect(viewport.hasAttribute(SCROLL_GAUGE.viewport)).toBe(true);
    expect(viewport.style.getPropertyValue(SCROLL_GAUGE.accent)).toBe(accent);
    expect(scroller.classList.contains(SCROLL_GAUGE.scroller)).toBe(true);
    const fade = container.querySelector<HTMLElement>('[data-cell-panel-fade="analysis"]')!;
    expect(fade.getAttribute('data-scroll-gauge-edge')).toBe('after');
    expect(fade.parentElement).toBe(viewport);
    expect(fade.style.background).toBe('');
    lay(scroller, { clientHeight: 200, scrollHeight: 500, scrollTop: 300 });
    fireEvent.scroll(scroller);
    // At the end of the scroll there is nothing below: the foot fade stands down.
    expect(stateOf(viewport)).toEqual({ scrollable: 'true', before: 'true', after: 'false', progress: '100.00%' });
  });

  it('leaves a phone\'s plates to their own pages, and a stage-sized plate as it was', () => {
    const paged = render(
      <ConstellationPanel slot="analysis" handles={createCellConstellationHandles()} title="CKBYTES ANALYSIS" closeTitle="Close CKBYTES ANALYSIS" pageTags={<span>FACTS</span>} onClose={() => {}}>
        <div>PAGE</div>
      </ConstellationPanel>,
    );
    expect(paged.container.querySelector(`[${SCROLL_GAUGE.viewport}]`)).toBeNull();
    expect(paged.container.querySelector('[data-scroll-gauge-edge]')).toBeNull();
    cleanup();
    const staged = render(
      <ConstellationPanel slot="analysis" handles={createCellConstellationHandles()} title="CKBYTES ANALYSIS" closeTitle="Close CKBYTES ANALYSIS" sizedBy="stage" onClose={() => {}}>
        <div>BODY</div>
      </ConstellationPanel>,
    );
    expect(staged.container.querySelector('[data-scroll-gauge-edge]')).toBeNull();
    expect(staged.container.querySelector<HTMLElement>('[data-cell-panel-scroller]')!.style.overflowY).toBe('auto');
  });

  it('paints no native bar on the desktop\'s scrollers, and no static fade', () => {
    injectHudTheme(document);
    const css = document.getElementById('cknerv-hud-theme')?.textContent ?? '';
    for (const scroller of ['cknerv-chain-panel-scroll', 'cknerv-mesh-rail-scroll', 'cknerv-constellation-scroller']) {
      expect(css, scroller).not.toContain(`${scroller}::-webkit-scrollbar`);
    }
    const capped = css.split('\n').find((rule) => rule.startsWith('[data-cell-panel-capped="true"] .cknerv-constellation-scroller{')) ?? '';
    expect(capped).toContain('overflow-y:auto');
    expect(capped).not.toMatch(/scrollbar-(width|color)/);
    expect(css).not.toContain('[data-cell-panel-fade]');
  });
});
