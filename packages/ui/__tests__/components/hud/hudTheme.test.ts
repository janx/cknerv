import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAGED_LIGHT_KEYFRAME } from '../../../src/components/hud/CellDetailPanel';
import { REVEAL_GHOST_OPACITY } from '../../../src/components/hud/primitives';
import { HUD_COLORS, HUD_CONTROL_FILTER_TRANSITION, HUD_FONTS, HUD_LABEL_FACE, HUD_LABEL_FACE_BOLD, HUD_LABEL_FACES_STYLE_ID, HUD_MOTION, injectHudTheme, HUD_THEME_STYLE_ID, primeHudLabelFace, rgba, warmHudFaceAtIdle } from '../../../src/components/hud/hudTheme';

describe('hudTheme', () => {
  beforeEach(() => { document.getElementById(HUD_THEME_STYLE_ID)?.remove(); });

  it('exposes the locked palette + fonts', () => {
    expect(HUD_COLORS.orange).toBe('#FF9830');
    expect(HUD_COLORS.peerWire).toBe('#1AD1FF');
    expect(HUD_COLORS.nominal).toBe('#27FF5A');
    expect(HUD_COLORS.danger).toBe('#FF3030');
    expect(HUD_FONTS.cjk).toMatch(/^'Huiwen-mincho'/);
    expect(HUD_FONTS.cjk).toContain('Noto Serif CJK SC');
  });

  it('rgba() expands a palette hex to an rgba() string (byte-identical to the old literals)', () => {
    expect(rgba(HUD_COLORS.nominal, 0.06)).toBe('rgba(39,255,90,0.06)');
    expect(rgba(HUD_COLORS.nominal, 0.22)).toBe('rgba(39,255,90,0.22)');
    expect(rgba(HUD_COLORS.danger, 0)).toBe('rgba(255,48,48,0)');
  });

  it('gives a panel under a transparent card window a class rule to dim by', () => {
    // The mark is written from OUTSIDE React — the card's frame decides which
    // panel is standing under its CELL SCAN hole — so the opacity cannot be an
    // inline style: the next HUD render would take it straight back off.
    injectHudTheme(document);
    const css = document.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';

    expect(css).toContain('[data-hud-occlusion="true"][data-hud-dim="true"]{opacity:.25}');
    expect(css).toContain(`[data-hud-occlusion="true"]{transition:opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}}`);
    // …and the ease is motion, so it answers to the OS setting like the rest.
    expect(css).toContain('@media (prefers-reduced-motion:reduce){[data-hud-occlusion="true"]{transition:none}}');
  });

  it('asks hover only of a pointer that can hover, and answers a press on the down-stroke', () => {
    injectHudTheme(document);
    const css = document.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';

    // Both pointer brightenings live in one `(hover: hover)` block, which a
    // touch screen answers no: the tapped control does not stay lit.
    expect(css).toContain(
      '@media (hover:hover){.cknerv-hud-control-button:not(:disabled):hover{filter:brightness(1.35)}'
      + `.cknerv-hud-link:hover{color:${HUD_COLORS.cyanInk};text-decoration-color:currentColor}}`,
    );
    // The press is outside it, brighter than hover, and eases both ways on the
    // class itself.
    expect(css).toContain('\n.cknerv-hud-control-button:not(:disabled):active{filter:brightness(1.6)}');
    expect(HUD_CONTROL_FILTER_TRANSITION).toBe(`filter ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    expect(css).toContain(`\n.cknerv-hud-control-button{transition:${HUD_CONTROL_FILTER_TRANSITION}}`);
    expect(css.indexOf(':active{')).toBeGreaterThan(css.indexOf('@media (hover:hover)'));
    // A keyboard's focus still lights a link wherever it is.
    expect(css).toContain(`\n.cknerv-hud-link:focus-visible{color:${HUD_COLORS.cyanInk};text-decoration-color:currentColor}`);
    // …and no button is a zoom or a callout under a finger.
    expect(css).toContain('\nbutton{touch-action:manipulation;-webkit-touch-callout:none}');
  });

  it('injects a single idempotent <style> with font imports + css vars', () => {
    injectHudTheme(document);
    injectHudTheme(document);
    const els = document.querySelectorAll(`#${HUD_THEME_STYLE_ID}`);
    expect(els.length).toBe(1);
    const css = els[0].textContent ?? '';
    expect(css).toContain('@font-face');
    expect(css).toContain("font-family:'Huiwen-mincho'");
    expect(css).not.toContain("font-family:'Cknerv-dao-serif'");
    // The in-scene labels name these two families in inline fontFamily stacks
    // (CellGalaxy, ConsensusMemoryMarkers, ConsensusRouteHopMarker,
    // hud/ConsensusMemory). Unregistered they fall silently through to
    // ui-monospace on any machine without the face installed locally.
    expect(css).toContain("font-family:'JetBrains Mono Local';font-weight:400");
    expect(css).toContain("font-family:'Orbitron Local';font-weight:400 500");
    expect(css).toContain('--hud-orange:#FF9830');
    // The two card ENTER keyframes are gone (C8): one fade on the chassis
    // replaced a body slide, a frame fade and a dot pop, so neither the card
    // nor its tether declares a keyframe any more.
    expect(css).not.toContain('cknerv-cell-detail-anchor-enter');
    expect(css).not.toContain('cknerv-cell-consensus-enter');
    expect(css).toContain('@keyframes cknerv-cell-specimen-sweep');
    expect(css).toContain('transform:translate3d(0,100%,0)');
    expect(css).not.toContain('100%{top:91%');
    expect(css).toContain('@keyframes cknerv-route-hop-lock-pulse');
    expect(css).toContain('var(--route-hop-pulse-color');
    expect(css).toContain('.cknerv-hud-control-button:focus-visible');
    expect(css).toContain('.cknerv-cell-display-track:focus-within');
    expect(css).not.toContain('.cknerv-cell-inspection-scroll');
    expect(css).toContain(
      '@media (max-width:1100px){.cknerv-top-bar-action-label{display:none}',
    );
    expect(css).toContain(
      '@media (max-width:380px){.cknerv-cell-display-label,.cknerv-quality-label,.cknerv-panel-toggle-label{display:none}',
    );
    expect(css).toContain('.cknerv-memory-route-ledger');
    expect(css).toContain('max-height:100px');
    expect(css).toContain(
      '.cknerv-memory-route-ledger-scroll{overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain',
    );
    expect(css).toContain('.cknerv-memory-route-scroll-edge-before');
    expect(css).toContain(
      '.cknerv-memory-route-ledger-viewport{position:relative;display:flex;flex:1 1 auto;min-height:0}',
    );
    expect(css).toContain(
      '.cknerv-memory-route-ledger-scroll{position:relative;flex:1 1 auto',
    );
    expect(css).toContain('top:var(--route-ledger-scroll-progress,0%)');
    expect(css).toContain(
      '[data-memory-evidence-route-scrollable="true"] .cknerv-memory-route-scroll-position{opacity:1}',
    );
    expect(css).toContain(
      '[data-memory-evidence-route-scroll-after="true"] .cknerv-memory-route-scroll-edge-after{opacity:1}',
    );
    expect(css).toContain('@media (min-width:1101px) and (max-width:1373px)');
    expect(css).toContain('(min-width:1374px) and (max-height:860px)');
    expect(css).toContain('@media (max-width:1100px)');
    expect(css).not.toContain('@import');
    expect(css).not.toContain('fontsapi.zeoseven.com');
  });

  // The comment above the keyframes counts them, and names each one's reason;
  // a seventh added without a sentence there is how the count starts lying.
  it('registers the six keyframes its comment counts, the sixth lighting from the ghost', () => {
    injectHudTheme(document);
    const css = document.getElementById(HUD_THEME_STYLE_ID)?.textContent ?? '';
    expect(css.match(/@keyframes /g)).toHaveLength(6);
    const source = readFileSync(resolve(__dirname, '../../../src/components/hud/hudTheme.ts'), 'utf8');
    expect(source).toContain('THE SIX KEYFRAMES');
    const light = css.match(/@keyframes cknerv-hud-light\{from\{opacity:([\d.]+)\}\}/);
    expect(light).not.toBeNull();
    // From the ghost every staged reveal rests at, and nowhere else.
    expect(Number(light?.[1])).toBe(REVEAL_GHOST_OPACITY);
    expect(STAGED_LIGHT_KEYFRAME).toBe('cknerv-hud-light');
  });
});

describe('the label face, on time (report E, E-8)', () => {
  /** jsdom has no `FontFaceSet` and no idle callbacks: both are planted for
   *  the test and taken away after it. */
  const plant = (load: (query: string) => Promise<unknown>) => {
    const fonts = { load: vi.fn(load) };
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    return fonts;
  };
  afterEach(() => {
    delete (document as { fonts?: unknown }).fonts;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.getElementById(HUD_THEME_STYLE_ID)?.remove();
    document.getElementById(HUD_LABEL_FACES_STYLE_ID)?.remove();
  });

  it('asks for the face every stat-row label is set in, by the family HUD_FONTS.tech names first', () => {
    const family = HUD_FONTS.tech.split(',')[0].trim();
    expect(family).toBe("'Chakra Petch'");
    expect(HUD_LABEL_FACE).toBe(`500 9px ${family}`);
    expect(HUD_LABEL_FACE_BOLD).toBe(`700 9px ${family}`);
  });

  it('puts the label face in and starts the 500 — and nothing else of the theme', () => {
    const fonts = plant(() => Promise.resolve([]));
    primeHudLabelFace(document);
    const faces = document.getElementById(HUD_LABEL_FACES_STYLE_ID)?.textContent ?? '';
    expect(faces.match(/@font-face/g)).toHaveLength(2);
    expect(faces).toContain("font-family:'Chakra Petch';font-weight:500;");
    expect(faces).toContain("font-family:'Chakra Petch';font-weight:700;");
    // The shell's own boot faces are re-declared by the theme with `swap`;
    // in while the shell stands, they override its `optional` and re-set its
    // wordmark mid-wait. The theme waits for the HUD.
    expect(faces).not.toContain("'Saira'");
    expect(document.getElementById(HUD_THEME_STYLE_ID)).toBeNull();
    expect(fonts.load.mock.calls).toEqual([[HUD_LABEL_FACE]]);
  });

  it('declares the label face once when the theme follows the early rules', () => {
    plant(() => Promise.resolve([]));
    primeHudLabelFace(document);
    injectHudTheme(document);
    const chakra = Array.from(document.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('')
      .match(/@font-face\{font-family:'Chakra Petch'/g);
    expect(chakra).toHaveLength(2);
    expect(document.getElementById(HUD_THEME_STYLE_ID)?.textContent).toContain("font-family:'Saira'");
    // …and a theme that stands already needs no early rules at all.
    document.getElementById(HUD_LABEL_FACES_STYLE_ID)?.remove();
    primeHudLabelFace(document);
    expect(document.getElementById(HUD_LABEL_FACES_STYLE_ID)).toBeNull();
  });

  it('never lets a face that cannot load become a fault', async () => {
    plant(() => Promise.reject(new Error('offline')));
    expect(() => primeHudLabelFace(document)).not.toThrow();
    await Promise.resolve();
    plant(() => { throw new Error('a set that refuses the query'); });
    expect(() => primeHudLabelFace(document)).not.toThrow();
    // …and with no FontFaceSet at all, the rules still go in.
    delete (document as { fonts?: unknown }).fonts;
    document.getElementById(HUD_LABEL_FACES_STYLE_ID)?.remove();
    primeHudLabelFace(document);
    expect(document.getElementById(HUD_LABEL_FACES_STYLE_ID)).not.toBeNull();
  });

  it('warms the 700 at the next idle moment, bounded by hold, and can be called off', () => {
    const fonts = plant(() => Promise.resolve([]));
    let idle: (() => void) | null = null;
    const request = vi.fn((callback: () => void) => { idle = callback; return 7; });
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', request);
    vi.stubGlobal('cancelIdleCallback', cancel);
    const stop = warmHudFaceAtIdle(document);
    expect(request).toHaveBeenCalledWith(expect.any(Function), { timeout: HUD_MOTION.hold });
    expect(fonts.load).not.toHaveBeenCalled();
    idle!();
    expect(fonts.load.mock.calls).toEqual([[HUD_LABEL_FACE_BOLD]]);
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('warms a linger from now where idle callbacks do not exist, and not at all with no FontFaceSet', () => {
    vi.useFakeTimers();
    const fonts = plant(() => Promise.resolve([]));
    warmHudFaceAtIdle(document);
    vi.advanceTimersByTime(HUD_MOTION.linger - 1);
    expect(fonts.load).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fonts.load.mock.calls).toEqual([[HUD_LABEL_FACE_BOLD]]);

    delete (document as { fonts?: unknown }).fonts;
    const stop = warmHudFaceAtIdle(document);
    vi.advanceTimersByTime(HUD_MOTION.hold);
    expect(() => stop()).not.toThrow();
  });
});
