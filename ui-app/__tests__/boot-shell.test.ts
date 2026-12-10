import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginBootPhase,
  beginBootModule,
  beginBootRequest,
  completeBootModule,
  completeBootPhase,
  completeBootRequest,
  failBootModule,
  failBootPhase,
  getBootSequence,
  HUD_LABEL_FACE,
  HUD_MOTION,
  markBootViewPreparing,
  markBootViewPresented,
  reportBootRequestProgress,
  reportBootRequestResponse,
  resetBootSequenceForTest,
} from '@cknerv/ui';
import { bootPresentation, OPTIONAL_BOOT_MODULES } from '../src/boot-presentation';
import {
  BOOT_SHELL_DETAIL_ID,
  BOOT_SHELL_ID,
  BOOT_SHELL_PHASE_ID,
  BOOT_SHELL_RELOAD_ID,
  chargeBootFault,
  installBootShellReadout,
  reportBootFailure,
  SHELL_FACE_WAIT_MS,
  SHELL_LEAVE_FACE,
  shellFaceWait,
  showBootShellFault,
} from '../src/boot-shell';
import { BOOT_FACES, bootFaceTags } from '../vite-boot-faces';
import identity from '../../packages/ui/src/brandIdentity.json';

const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const HUD_THEME = readFileSync(
  resolve(process.cwd(), '../packages/ui/src/components/hud/hudTheme.ts'),
  'utf8',
);
const token = (name: string) => new RegExp(`${name}: '(#[0-9A-Fa-f]{6})'`)
  .exec(HUD_THEME)?.[1];

function installMarkup(): void {
  document.body.innerHTML = `
    <div id="root" inert><button id="app-action">APP</button></div>
    <div id="${BOOT_SHELL_ID}" data-state="preparing">
      <span id="${BOOT_SHELL_PHASE_ID}"></span>
      <span id="${BOOT_SHELL_DETAIL_ID}"></span>
      <div><i id="cknerv-startup-progress"></i></div>
      <div id="cknerv-startup-error" hidden></div>
      <button id="${BOOT_SHELL_RELOAD_ID}" hidden>RELOAD</button>
      <span id="cknerv-startup-diagnostics"></span>
    </div>`;
}

beforeEach(() => {
  resetBootSequenceForTest();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.__cknervBootTakeover;
  delete window.__cknervBootFault;
  delete window.__cknervBootCleanup;
});

describe('static startup document', () => {
  const shipped = new DOMParser().parseFromString(INDEX_HTML, 'text/html');

  it('ships a complete shell beside the inert React root', () => {
    const root = shipped.getElementById('root')!;
    const shell = shipped.getElementById(BOOT_SHELL_ID)!;
    expect(root.contains(shell)).toBe(false);
    expect(root.hasAttribute('inert')).toBe(true);
    expect(shell.textContent).toContain('CKNERV');
    expect(shell.textContent).toContain('In the cells we share, the world’s mind unfolds.');
    expect(shipped.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('PREPARING CKNERV');
    expect(shipped.querySelector('noscript')?.textContent).toContain('REQUIRES JAVASCRIPT');
  });

  it('preserves viewport, chrome, favicon, title, and share metadata', () => {
    const meta = (selector: string) => shipped.querySelector(selector)?.getAttribute('content');
    expect(meta('meta[name="viewport"]')).toBe('width=device-width, initial-scale=1, viewport-fit=cover');
    expect(meta('meta[name="theme-color"]')?.toLowerCase()).toBe(token('stageGround')?.toLowerCase());
    expect(shipped.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.svg');
    expect(shipped.querySelector('link[rel="icon"]')?.getAttribute('type')).toBe('image/svg+xml');
    expect(shipped.title).toBe('CKNERV');
    expect(shipped.title).toBe(shipped.title.toUpperCase());
    expect(meta('meta[name="description"]')).toContain('local-first');
    expect(meta('meta[property="og:image"]')).toBe('https://cknerv.web5.info/social-preview.png');
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image');
  });

  it('uses the existing HUD palette and bundled font families', () => {
    for (const name of ['stageGround', 'cellRose', 'ink', 'legendInk', 'dim', 'danger']) {
      expect(INDEX_HTML.toLowerCase()).toContain(String(token(name)).toLowerCase());
    }
    expect(INDEX_HTML).toContain('#1AD1FF');
    expect(INDEX_HTML).toContain("font-family:'Saira'");
    expect(INDEX_HTML).toContain("font-family:'Share Tech Mono'");
    expect(INDEX_HTML).not.toContain('#d9fbff');
    expect(INDEX_HTML).not.toContain('#ff5b5b');
  });

  it('owns pre-bundle slow/error/reload paths and preserves the current URL', () => {
    expect(INDEX_HTML).toContain('setTimeout(waiting,8000)');
    expect(INDEX_HTML).toContain('setTimeout(reloadable,30000)');
    expect(INDEX_HTML).toContain("location.reload()");
    expect(INDEX_HTML).toContain('__cknervBootFault');
    expect(INDEX_HTML).toContain("tagName==='SCRIPT'");
  });

  it('sizes the stage by the viewport a browser leaves, not the one it would leave with no chrome', () => {
    // Measured on an 11" iPad Air in landscape Safari (iPadOS 26): `100vh`
    // 763px, `100dvh` 688px, `env(safe-area-inset-top)` 0. At `vh` the canvas
    // is laid out 75px past the bottom of the screen. A toolbar is not an
    // inset, so no amount of `env()` arithmetic can find those pixels — only
    // the dynamic unit knows they are gone.
    expect(INDEX_HTML).toContain('#root { width:100vw; height:100dvh; }');
    expect(INDEX_HTML).not.toContain('height:100vh');
  });

  it('has reduced-motion and narrow/landscape layouts', () => {
    expect(INDEX_HTML).toContain('prefers-reduced-motion:reduce');
    expect(INDEX_HTML).toContain('max-width:480px');
    expect(INDEX_HTML).toContain('orientation:landscape');
    expect(INDEX_HTML).toContain('[data-state="failed"] .boot-progress');
  });

  it('keeps waiting and failure recovery readable and scrollable in short landscape viewports', () => {
    expect(INDEX_HTML).toContain('#cknerv-startup:is([data-state="waiting"],[data-state="failed"]) .cknerv-startup-readout');
    expect(INDEX_HTML).toContain('max-height:calc(100dvh - 148px)');
    expect(INDEX_HTML).toContain('overflow-y:auto');
    expect(INDEX_HTML).toContain('.cknerv-startup-diagnostics summary { cursor:pointer; color:#7C8794; font-size:11px;');
    expect(INDEX_HTML).toContain('@media (pointer:coarse) { #cknerv-startup-reload { min-width:64px; min-height:44px;');
  });

  it('preloads exactly the faces used by the shell', () => {
    const tags = bootFaceTags(BOOT_FACES.map((face) => `/assets/${face.file}`));
    const preloads = tags.filter((tag) => tag.tag === 'link');
    expect(preloads).toHaveLength(BOOT_FACES.length);
    for (const preload of preloads) {
      expect(preload.attrs).toMatchObject({ rel: 'preload', as: 'font', type: 'font/woff2' });
      expect(preload.attrs).toHaveProperty('crossorigin');
      expect(preload.injectTo).toBe('head');
    }
    const css = String(tags.find((tag) => tag.tag === 'style')?.children);
    expect(css.match(/font-display:optional/g)).toHaveLength(BOOT_FACES.length);
    for (const face of BOOT_FACES) {
      expect(css).toContain(`font-family:'${face.family}'`);
      expect(css).toContain(`url("/assets/${face.file}")`);
      expect(HUD_THEME).toContain(face.file.replace('.woff2', ''));
    }
  });

  it('keeps the favicon in the HUD palette and the mobile safe-area contract', () => {
    const favicon = readFileSync(resolve(process.cwd(), 'public/favicon.svg'), 'utf8');
    expect(favicon.toLowerCase()).toContain(String(token('stageGround')).toLowerCase());
    expect(favicon.toLowerCase()).toContain('#1ad1ff');
    expect(favicon).not.toMatch(/<text\b/);
    for (const path of Object.values(identity.favicon)) expect(favicon).toContain(path);
    expect(readFileSync(resolve(process.cwd(), 'src/Jukebox.tsx'), 'utf8'))
      .toContain('env(safe-area-inset-');
  });

  it('keeps the inline first-paint mark and copy synced with the browser identity source', () => {
    expect(INDEX_HTML).toContain(identity.slogan);
    expect(INDEX_HTML).toContain(identity.colors.cell);
    expect(INDEX_HTML).toContain(identity.colors.peer);
    for (const path of Object.values(identity.full)) expect(INDEX_HTML).toContain(path);
  });

  it('reserves one readout footprint for waiting, details, and reload', () => {
    expect(INDEX_HTML).toContain('.cknerv-startup-readout { flex:none; height:142px;');
    expect(INDEX_HTML).toContain('#cknerv-startup-detail { min-height:18px;');
  });
});

describe('observed presentation', () => {
  it('tracks each cells attempt instead of retaining the failed binary count', () => {
    const binary = beginBootRequest('cells', 'cells-binary', 0);
    reportBootRequestResponse('cells', binary, 2, 1_000);
    reportBootRequestProgress('cells', binary, 3, 1_000);
    // A JSON fallback is a fresh request, so its zero is the honest display.
    const json = beginBootRequest('cells', 'cells-json', 4);
    reportBootRequestResponse('cells', json, 5, null);
    const state = bootPresentation(getBootSequence(), 5);
    expect(state.heading).toBe('WAITING FOR CELLS');
    expect(state.detail).toBe('');
    expect(state.cells.progress).toBeNull();
    expect(state.cells.indeterminate).toBe(true);
    expect(state.chain.state).toBe('pending');
  });

  it('uses activity time for waiting and withdraws the warning on progress', () => {
    const chain = beginBootRequest('chain', 'chain-json', 100);
    reportBootRequestResponse('chain', chain, 200, null);
    expect(bootPresentation(getBootSequence(), 8_199).state).toBe('receiving');
    expect(bootPresentation(getBootSequence(), 8_200).state).toBe('waiting');
    expect(bootPresentation(getBootSequence(), 30_200).showReload).toBe(true);
    reportBootRequestProgress('chain', chain, 30_201, 1);
    expect(bootPresentation(getBootSequence(), 30_202).state).toBe('receiving');
  });

  it('names chain-only waiting after cells complete', () => {
    const chain = beginBootRequest('chain', 'chain-json', 0);
    const cells = beginBootRequest('cells', 'cells-binary', 0);
    reportBootRequestResponse('cells', cells, 1, 4);
    reportBootRequestProgress('cells', cells, 2, 4);
    completeBootRequest('cells', cells, 3);
    expect(bootPresentation(getBootSequence(), 4).heading).toContain('WAITING FOR NETWORK');
    completeBootRequest('chain', chain, 5);
    markBootViewPreparing(6);
    expect(bootPresentation(getBootSequence(), 6).heading).toBe('PREPARING THE VIEW');
  });

  it('uses the module start clock after snapshots finish and exposes reload at 30 seconds', () => {
    const chain = beginBootRequest('chain', 'chain-json', 0);
    const cells = beginBootRequest('cells', 'cells-binary', 0);
    completeBootRequest('chain', chain, 2);
    completeBootRequest('cells', cells, 2);
    beginBootModule('view', 3);
    expect(bootPresentation(getBootSequence(), 30_002).showReload).toBe(false);
    expect(bootPresentation(getBootSequence(), 30_003)).toMatchObject({
      state: 'waiting',
      heading: 'STILL PREPARING THE VIEW',
      showReload: true,
    });
  });

  it('attributes a chunk failure to its module and makes reload available immediately', () => {
    beginBootModule('react-dom', 1);
    failBootModule('react-dom', 2, 'react-dom chunk unavailable');
    expect(bootPresentation(getBootSequence(), 2)).toMatchObject({
      state: 'failed',
      detail: 'react-dom chunk unavailable',
      showReload: true,
    });
  });

  it('does not call a boot failed for a diagnostics hook that did not load', () => {
    // The page boots without the hook (`startup.tsx`), so the shell may not
    // say UNABLE TO LOAD CKNERV and offer RELOAD over a view on its way.
    const chain = beginBootRequest('chain', 'chain-json', 0);
    const cells = beginBootRequest('cells', 'cells-binary', 0);
    completeBootRequest('chain', chain, 1);
    completeBootRequest('cells', cells, 1);
    for (const id of ['view', 'react-dom', 'cell-field', 'diagnostics'] as const) beginBootModule(id, 1);
    completeBootModule('view', 2);
    completeBootModule('react-dom', 2);
    failBootModule('cell-field', 2, 'cell-field chunk unavailable');
    failBootModule('diagnostics', 2, 'diagnostics chunk unavailable');
    expect(bootPresentation(getBootSequence(), 3)).toMatchObject({
      state: 'view',
      heading: 'PREPARING THE VIEW',
      showReload: false,
    });
    expect([...OPTIONAL_BOOT_MODULES].sort()).toEqual(['cell-field', 'diagnostics']);
  });

  it('keeps the two request meshes independent and leaves the center open until presentation', () => {
    const chain = beginBootRequest('chain', 'chain-json', 0);
    const cells = beginBootRequest('cells', 'cells-binary', 0);
    reportBootRequestResponse('chain', chain, 1, 200);
    reportBootRequestProgress('chain', chain, 2, 50);
    reportBootRequestResponse('cells', cells, 1, 100);
    reportBootRequestProgress('cells', cells, 2, 100);
    completeBootRequest('cells', cells, 3);
    const state = bootPresentation(getBootSequence(), 3);
    expect(state.cells).toMatchObject({ state: 'done', progress: 1, indeterminate: false });
    expect(state.chain).toMatchObject({ state: 'active', progress: 0.25, indeterminate: false });

  });
});

describe('startup shell lifecycle', () => {
  it('survives React mounting and is removed once after an actual presentation signal', () => {
    vi.useFakeTimers();
    installMarkup();
    const cleanup = vi.fn();
    window.__cknervBootCleanup = cleanup;
    const stop = installBootShellReadout(() => 0);
    const shell = document.getElementById(BOOT_SHELL_ID)!;
    shell.insertAdjacentHTML('beforeend', '<svg><g data-boot-mesh="cells"></g><g data-boot-mesh="chain"></g></svg>');
    document.getElementById('root')!.replaceChildren(document.createElement('canvas'));
    expect(document.getElementById(BOOT_SHELL_ID)).not.toBeNull();
    expect(shell.dataset.center).toBe('open');
    markBootViewPresented('populated');
    expect(shell.dataset.center).toBe('lit');
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).toBe('leaving');
    markBootViewPresented('populated');
    vi.advanceTimersByTime(600);
    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(false);
    expect(cleanup).toHaveBeenCalledOnce();
    stop();
  });

  it('does not rewrite the live region on timer-only paints', () => {
    vi.useFakeTimers();
    installMarkup();
    installBootShellReadout(() => 0);
    const heading = document.getElementById(BOOT_SHELL_PHASE_ID)!;
    const observer = new MutationObserver(() => undefined);
    observer.observe(heading, { childList: true, characterData: true, subtree: true });
    vi.advanceTimersByTime(1_500);
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
  });

  it('keeps attempt diagnostics out of the changing live status', () => {
    installMarkup();
    installBootShellReadout(() => 1);
    beginBootRequest('cells', 'cells-json', 1);
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('WAITING FOR CELLS');
    expect(document.getElementById('cknerv-startup-diagnostics')?.textContent)
      .toContain('CELLS #1 CELLS-JSON REQUESTING');
  });

  it('fades under reduced motion too, because a fade is not a loop', () => {
    // It used to be removed in one frame for a visitor who asked for less
    // motion — the largest transition in the application played as a cut,
    // while every card under it may fade (`MOTION_POLICY`). The loops stop
    // (`index.html`); the fade runs.
    vi.useFakeTimers();
    vi.mocked(matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    installMarkup();
    installBootShellReadout(() => 0);
    markBootViewPresented('empty');
    const shell = document.getElementById(BOOT_SHELL_ID);
    expect(shell).not.toBeNull();
    expect(shell?.dataset.state).toBe('leaving');
    expect(getBootSequence().shell).toBe('standing');
    shell!.dispatchEvent(new Event('transitionend'));
    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
    expect(getBootSequence().shell).toBe('gone');
  });

  it('keeps the layer\'s fade out of the reduced-motion rule, and the loops in it', () => {
    const reduced = /@media \(prefers-reduced-motion:reduce\) \{(.*)\}\s*$/m.exec(INDEX_HTML)?.[1] ?? '';
    expect(reduced).toContain('.cknerv-startup-center-halo,.boot-progress { animation:none!important;');
    expect(reduced).not.toContain('#cknerv-startup');
    expect(INDEX_HTML).toContain('transition:opacity 400ms ease;');
  });

  it('tells the record the layer stands from install until it has left the document', () => {
    vi.useFakeTimers();
    installMarkup();
    expect(getBootSequence().shell).toBe('none');
    installBootShellReadout(() => 0);
    expect(getBootSequence().shell).toBe('standing');
    markBootViewPresented('populated');
    // Leaving is not gone: the count-off waits through the whole fade.
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).toBe('leaving');
    expect(getBootSequence().shell).toBe('standing');
    vi.advanceTimersByTime(600);
    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
    expect(getBootSequence().shell).toBe('gone');
  });

  it('claims nothing for a page with no startup layer', () => {
    document.body.innerHTML = '<div id="root"></div>';
    installBootShellReadout(() => 0);
    expect(getBootSequence().shell).toBe('none');
  });

  it('says nothing over the handoff: the status line is cleared as the fade begins', () => {
    vi.useFakeTimers();
    installMarkup();
    installBootShellReadout(() => 0);
    const chain = beginBootRequest('chain', 'chain-json', 0);
    const cells = beginBootRequest('cells', 'cells-binary', 0);
    completeBootRequest('chain', chain, 1);
    completeBootRequest('cells', cells, 1);
    markBootViewPreparing(1);
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('PREPARING THE VIEW');
    markBootViewPresented('populated');
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).toBe('leaving');
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('');
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('');
  });

  it('charges the first unfinished diagnostic phase without overwriting an earlier fault', () => {
    completeBootPhase('instrument');
    beginBootPhase('snapshot');
    expect(chargeBootFault('cells snapshot: 503')).toBe('snapshot');
    expect(getBootSequence().phases.find((phase) => phase.id === 'snapshot'))
      .toMatchObject({ state: 'failed', detail: 'cells snapshot: 503' });
    failBootPhase('snapshot', 'second description');
    expect(getBootSequence().phases.find((phase) => phase.id === 'snapshot')?.detail)
      .toBe('cells snapshot: 503');
  });

  it('charges a bootstrap failure to the boot unless a required module already carries it', () => {
    installMarkup();
    const stop = installBootShellReadout(() => 0);
    completeBootPhase('instrument');
    beginBootModule('diagnostics', 1);
    failBootModule('diagnostics', 2, 'diagnostics chunk unavailable');
    // A failure that wrote nothing of its own (no request, no required
    // module): the diagnostics hook on the ledger is not its cause, so the
    // fault is charged and is what the shell goes on saying.
    reportBootFailure(new Error('startup root is missing'));
    expect(getBootSequence().phases.find((phase) => phase.state === 'failed'))
      .toMatchObject({ id: 'snapshot', detail: 'startup root is missing' });
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).toBe('failed');
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('startup root is missing');

    // A required module that failed is its own cause: nothing more is charged.
    resetBootSequenceForTest();
    completeBootPhase('instrument');
    beginBootModule('view', 1);
    failBootModule('view', 2, 'view chunk unavailable');
    reportBootFailure(new Error('view chunk unavailable'));
    expect(getBootSequence().phases.some((phase) => phase.state === 'failed')).toBe(false);
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('view chunk unavailable');
    stop();
  });

  it('passes fault text to the static shell and reports when it is unavailable', () => {
    expect(showBootShellFault('anything')).toBe(false);
    const fault = vi.fn(() => true);
    window.__cknervBootFault = fault;
    expect(showBootShellFault('cells snapshot: 503')).toBe(true);
    expect(fault).toHaveBeenCalledWith('cells snapshot: 503');
  });

  it('uses text-only inline failure UI and removes every early global on cleanup', () => {
    vi.useFakeTimers();
    const parsed = new DOMParser().parseFromString(INDEX_HTML, 'text/html');
    document.body.innerHTML = parsed.body.innerHTML;
    const script = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)?.[1] ?? '';
    // eslint-disable-next-line no-new-func
    new Function(script)();
    expect(showBootShellFault('<b>broken</b>')).toBe(true);
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.getAttribute('role')).toBe('alert');
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('<b>broken</b>');
    expect(document.querySelector('#cknerv-startup-detail b')).toBeNull();
    window.__cknervBootCleanup?.();
    expect(window.__cknervBootTakeover).toBeUndefined();
    expect(window.__cknervBootFault).toBeUndefined();
    expect(window.__cknervBootCleanup).toBeUndefined();
  });

  it('declines a fault while the shell is leaving, and leaves it leaving', () => {
    // The readout would put a `failed` shell back to `leaving` on its next
    // paint and remove it: a fault taken in the fade is a fault nobody sees.
    vi.useFakeTimers();
    const parsed = new DOMParser().parseFromString(INDEX_HTML, 'text/html');
    document.body.innerHTML = parsed.body.innerHTML;
    const script = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)?.[1] ?? '';
    // eslint-disable-next-line no-new-func
    new Function(script)();
    const shell = document.getElementById(BOOT_SHELL_ID)!;
    shell.dataset.state = 'leaving';
    expect(showBootShellFault('the view broke')).toBe(false);
    expect(shell.dataset.state).toBe('leaving');
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('');
    window.__cknervBootCleanup?.();
  });
});

describe('the shell waits for the label face, never past a reveal (report E, E-8)', () => {
  /** jsdom has no `FontFaceSet`; one is planted per test and taken away. */
  const plant = (fonts: Pick<FontFaceSet, 'check' | 'load'>) => {
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
  };
  const pending = () => {
    const hold: { land: () => void; fail: () => void } = { land: () => {}, fail: () => {} };
    const fonts = {
      check: vi.fn(() => false),
      load: vi.fn(() => new Promise<FontFace[]>((resolve, reject) => {
        hold.land = () => resolve([]);
        hold.fail = () => reject(new Error('offline'));
      })),
    };
    return { fonts, hold };
  };
  const presentOnShell = () => {
    installMarkup();
    installBootShellReadout(() => 0);
    markBootViewPresented('populated');
    return document.getElementById(BOOT_SHELL_ID)!;
  };
  afterEach(() => { delete (document as { fonts?: unknown }).fonts; });

  it('spells the face and the cap as the theme does', () => {
    // The entry chunk cannot import the theme; the twin holds it to it.
    expect(SHELL_LEAVE_FACE).toBe(HUD_LABEL_FACE);
    expect(SHELL_FACE_WAIT_MS).toBe(HUD_MOTION.reveal);
  });

  it('leaves at once with the face already in, or nothing to ask', () => {
    expect(shellFaceWait(undefined)).toBeNull();
    expect(shellFaceWait(null)).toBeNull();
    const loaded = { check: vi.fn(() => true), load: vi.fn() };
    expect(shellFaceWait(loaded)).toBeNull();
    expect(loaded.check).toHaveBeenCalledWith(SHELL_LEAVE_FACE);
    expect(loaded.load).not.toHaveBeenCalled();
    expect(shellFaceWait({ check: () => { throw new SyntaxError('bad query'); }, load: vi.fn() })).toBeNull();
  });

  it('holds the leave until the face lands', async () => {
    vi.useFakeTimers();
    const { fonts, hold } = pending();
    plant(fonts);
    const shell = presentOnShell();
    expect(fonts.load).toHaveBeenCalledWith(SHELL_LEAVE_FACE);
    expect(shell.dataset.center).toBe('lit');
    expect(shell.dataset.state).not.toBe('leaving');
    await vi.advanceTimersByTimeAsync(SHELL_FACE_WAIT_MS / 2);
    expect(shell.dataset.state).not.toBe('leaving');
    hold.land();
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.dataset.state).toBe('leaving');
    expect(getBootSequence().shell).toBe('standing');
  });

  it('never holds it past one reveal when the face does not come', async () => {
    vi.useFakeTimers();
    const { fonts } = pending();
    plant(fonts);
    const shell = presentOnShell();
    await vi.advanceTimersByTimeAsync(SHELL_FACE_WAIT_MS - 1);
    expect(shell.dataset.state).not.toBe('leaving');
    await vi.advanceTimersByTimeAsync(1);
    expect(shell.dataset.state).toBe('leaving');
  });

  it('lets a load that rejects, or a set that throws, release it at once', async () => {
    vi.useFakeTimers();
    const { fonts, hold } = pending();
    plant(fonts);
    const shell = presentOnShell();
    hold.fail();
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.dataset.state).toBe('leaving');

    resetBootSequenceForTest();
    plant({ check: () => false, load: () => { throw new Error('refused'); } });
    const second = presentOnShell();
    await vi.advanceTimersByTimeAsync(0);
    expect(second.dataset.state).toBe('leaving');
  });

  it('takes no fault once the view is presented, even while the face holds the leave', () => {
    vi.useFakeTimers();
    const { fonts } = pending();
    plant(fonts);
    installMarkup();
    window.__cknervBootFault = vi.fn(() => true);
    installBootShellReadout(() => 0);
    markBootViewPresented('populated');
    // Not leaving yet — the face holds it — and still the view owns its faults.
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).not.toBe('leaving');
    expect(window.__cknervBootFault).toBeUndefined();
    expect(showBootShellFault('the view broke')).toBe(false);
  });
});

describe('installed as an application', () => {
  const MANIFEST = JSON.parse(readFileSync(
    resolve(process.cwd(), 'public/manifest.webmanifest'),
    'utf8',
  ));

  it('asks for the whole screen, which is the point of it on a tablet', () => {
    // Standalone is what makes the floating browser chrome — the surface that
    // covered the entire top bar on an 11" iPad — simply not be there.
    expect(MANIFEST.display).toBe('standalone');
    expect(INDEX_HTML).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    // iOS reads `display` from the manifest since 16.4 and the meta before
    // it; `mobile-web-app-capable` is the standard's own spelling.
    expect(INDEX_HTML).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(INDEX_HTML).toContain('name="mobile-web-app-capable" content="yes"');
  });

  it('takes the status bar over the page, which the safe area now pays for', () => {
    // `black-translucent` is only safe because the HUD frame stands inside
    // `env(safe-area-inset-*)` and every box inside it measures against the
    // same insets. Without that this line would hide the top bar again.
    expect(INDEX_HTML).toContain(
      'name="apple-mobile-web-app-status-bar-style" content="black-translucent"',
    );
    expect(INDEX_HTML).toContain('viewport-fit=cover');
  });

  it('carries one identity, and a PNG because iOS accepts no SVG icon', () => {
    expect(MANIFEST.name).toBe(identity.name);
    expect(MANIFEST.description).toBe(identity.slogan);
    expect(MANIFEST.background_color).toBe(identity.colors.ground);
    expect(MANIFEST.theme_color).toBe(identity.colors.ground);
    // The theme colour the document already declares and the manifest's must
    // be the same near-black, or the shell paints one and the page the other.
    expect(INDEX_HTML).toContain(
      `<meta name="theme-color" content="${identity.colors.ground.toLowerCase()}" />`,
    );
    expect(INDEX_HTML).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
    const sizes = MANIFEST.icons.map((icon: { sizes: string }) => icon.sizes);
    expect(sizes).toContain('180x180');
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
  });
});
