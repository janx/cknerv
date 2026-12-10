import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginBootRequest,
  completeBootRequest,
  getBootSequence,
  markBootViewPresented,
  resetBootSequenceForTest,
} from '@cknerv/ui/boot';
import type { CellGalaxySnapshot, ChainEntry } from '@cknerv/types';
import { BOOT_SHELL_DETAIL_ID, BOOT_SHELL_ID, BOOT_SHELL_PHASE_ID, installBootShellReadout } from '../src/boot-shell';
import { bootstrap, type StartupDependencies } from '../src/startup';

const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/** The shipped document: the inert root, the shell and its inline script. */
function installShippedShell(): void {
  const parsed = new DOMParser().parseFromString(INDEX_HTML, 'text/html');
  document.body.innerHTML = parsed.body.innerHTML;
  const script = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)?.[1] ?? '';
  // eslint-disable-next-line no-new-func
  new Function(script)();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const chainResponse = {
  revision: 3,
  chain: {} as ChainEntry,
  chain_nodes: [],
  peers: [],
};
const cellsResponse = {
  revision: 4,
  snapshot: {} as CellGalaxySnapshot,
};

function baseDependencies(events: string[]): StartupDependencies {
  return {
    fetchChain: vi.fn(async () => { events.push('fetch-chain'); return chainResponse; }),
    fetchCells: vi.fn(async () => { events.push('fetch-cells'); return cellsResponse; }),
    loadView: vi.fn(async () => {
      events.push('load-view');
      return { kind: 'app' as const, Component: () => null };
    }),
    loadReactDom: vi.fn(async () => {
      events.push('load-react-dom');
      return {
        createRoot: () => ({ render: () => { events.push('render'); } }),
      };
    }),
    loadCellField: vi.fn(async () => {
      events.push('load-cell-field');
      return { installCellFieldHook: () => { events.push('install-cell-field'); } };
    }),
    loadDiagnostics: vi.fn(async () => {
      events.push('load-diagnostics');
      return { installPulseStatsHook: () => { events.push('install-diagnostics'); } };
    }),
    now: () => 10,
    search: '',
    root: () => document.createElement('div'),
  };
}

beforeEach(() => {
  resetBootSequenceForTest();
});

describe('startup module and snapshot handoff', () => {
  it('starts both requests before loaders and waits for every dependency before render', async () => {
    const events: string[] = [];
    const chain = deferred<typeof chainResponse>();
    const cells = deferred<typeof cellsResponse>();
    const view = deferred<{ kind: 'app'; Component: React.ComponentType<never> }>();
    const reactDom = deferred<Awaited<ReturnType<StartupDependencies['loadReactDom']>>>();
    const dependencies = baseDependencies(events);
    dependencies.fetchChain = vi.fn(() => { events.push('fetch-chain'); return chain.promise; });
    dependencies.fetchCells = vi.fn(() => { events.push('fetch-cells'); return cells.promise; });
    dependencies.loadView = vi.fn(() => {
      events.push('load-view');
      return view.promise as ReturnType<StartupDependencies['loadView']>;
    });
    dependencies.loadReactDom = vi.fn(() => {
      events.push('load-react-dom');
      return reactDom.promise;
    });

    const boot = bootstrap(dependencies);
    expect(events.slice(0, 2)).toEqual(['fetch-chain', 'fetch-cells']);
    expect(events).not.toContain('render');
    chain.resolve(chainResponse);
    cells.resolve(cellsResponse);
    await Promise.resolve();
    expect(events).not.toContain('render');
    view.resolve({ kind: 'app', Component: () => null });
    reactDom.resolve({ createRoot: () => ({ render: () => { events.push('render'); } }) });
    await boot;

    expect(events.indexOf('install-cell-field')).toBeLessThan(events.indexOf('render'));
    expect(events.indexOf('install-diagnostics')).toBeLessThan(events.indexOf('render'));
    expect(getBootSequence().modules?.every((module) => module.state === 'ready')).toBe(true);
  });

  it('records a rejected view chunk separately and never creates a root', async () => {
    const events: string[] = [];
    const dependencies = baseDependencies(events);
    dependencies.loadView = vi.fn(async () => { throw new Error('view chunk unavailable'); });

    await expect(bootstrap(dependencies)).rejects.toThrow('view chunk unavailable');
    expect(events).not.toContain('render');
    expect(getBootSequence().modules?.find((module) => module.id === 'view')).toMatchObject({
      state: 'failed',
      detail: 'view chunk unavailable',
    });
  });

  it('installs diagnostics after a snapshot failure', async () => {
    const events: string[] = [];
    const diagnostics = deferred<{ installPulseStatsHook(): void }>();
    const dependencies = baseDependencies(events);
    dependencies.fetchCells = vi.fn(async () => { throw new Error('cells unavailable'); });
    dependencies.loadDiagnostics = vi.fn(() => diagnostics.promise);

    const boot = bootstrap(dependencies);
    await expect(boot).rejects.toThrow('cells unavailable');
    diagnostics.resolve({ installPulseStatsHook: () => { events.push('install-diagnostics'); } });
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toContain('install-diagnostics');
    expect(getBootSequence().modules?.find((module) => module.id === 'diagnostics')?.state)
      .toBe('ready');
  });
});

describe('a render error has a face', () => {
  // The boundary at the root of the tree has two faces for a render error:
  // the static boot shell while it stands, and the view's own notice once the
  // shell is gone. The second used to be `null` — a blank stage-ground page
  // with no word and no way back but the browser's own reload.
  const FAULT = 'the view broke';

  /** The view's face for a fault, as the view chunk hands it over. A stand-in:
   *  what it looks like is `StageNotice`'s business, not the boundary's. */
  function FaultNotice({ message }: { message: string }) {
    return (
      <div role="alert" data-test-fault-notice>
        {message}
        <button type="button">RELOAD</button>
      </div>
    );
  }

  /** A view that renders until the test breaks it. */
  let breakView: (() => void) | null = null;
  function BreakableView() {
    const [broken, setBroken] = React.useState(false);
    breakView = () => { setBroken(true); };
    if (broken) throw new Error(FAULT);
    return <div data-test-view>VIEW</div>;
  }
  function ThrowingView(): React.ReactElement {
    throw new Error(FAULT);
  }

  function mountedDependencies(
    Component: React.ComponentType<never>,
  ): StartupDependencies {
    const dependencies = baseDependencies([]);
    dependencies.loadView = vi.fn(async () => ({
      kind: 'app' as const,
      Component,
      FaultNotice,
    })) as unknown as StartupDependencies['loadView'];
    dependencies.loadReactDom = () => import('react-dom/client');
    dependencies.root = () => document.getElementById('root')!;
    return dependencies;
  }

  const root = () => document.getElementById('root')!;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let stopReadout: (() => void) | null = null;

  beforeEach(() => {
    breakView = null;
    // React reports every caught error on the console, and jsdom reports the
    // throw again; the boundary's own report is asserted where it matters.
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  });

  afterEach(async () => {
    stopReadout?.();
    stopReadout = null;
    window.__cknervBootCleanup?.();
    delete window.__cknervBootTakeover;
    delete window.__cknervBootFault;
    delete window.__cknervBootCleanup;
    await act(async () => { document.body.innerHTML = ''; });
    consoleError.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('leaves the fault to the shell while the shell stands', async () => {
    installShippedShell();
    stopReadout = installBootShellReadout(() => 0);

    await act(async () => { await bootstrap(mountedDependencies(ThrowingView)); });

    // Today's behaviour: the shell is the face, and the root under it is empty.
    expect(root().innerHTML).toBe('');
    const shell = document.getElementById(BOOT_SHELL_ID)!;
    expect(shell.dataset.state).toBe('failed');
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('UNABLE TO LOAD CKNERV');
    expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe(FAULT);
    expect(getBootSequence().phases.some((phase) => (
      phase.state === 'failed' && phase.detail === FAULT
    ))).toBe(true);
  });

  it('shows the view\'s own notice once the shell is gone, and says why on the console', async () => {
    installShippedShell();
    stopReadout = installBootShellReadout(() => 0);
    await act(async () => { await bootstrap(mountedDependencies(BreakableView)); });
    expect(root().querySelector('[data-test-view]')).not.toBeNull();

    // The shell fades on presentation — under reduced motion too, since T9 —
    // and is removed when its fade ends; its cleanup takes `__cknervBootFault`
    // with it.
    act(() => { markBootViewPresented('populated'); });
    const shell = document.getElementById(BOOT_SHELL_ID)!;
    expect(shell.dataset.state).toBe('leaving');
    act(() => { shell.dispatchEvent(new Event('transitionend')); });
    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
    expect(window.__cknervBootFault).toBeUndefined();

    act(() => { breakView!(); });

    const notice = root().querySelector('[role="alert"]');
    expect(notice, root().innerHTML).not.toBeNull();
    expect(notice?.textContent).toContain(FAULT);
    expect(notice?.querySelector('button')?.textContent).toBe('RELOAD');
    expect(root().querySelector('[data-test-view]')).toBeNull();
    // The error and where in the tree it came from.
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('cknerv'),
      expect.objectContaining({ message: FAULT }),
      expect.stringContaining('BreakableView'),
    );
  });

  it('does not hand the fault to a shell that is already leaving', async () => {
    // The shell stays connected for its fade after presentation, and the next
    // readout paint puts it back to `leaving` and removes it: a fault it
    // "took" in that window is gone with it.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    installShippedShell();
    stopReadout = installBootShellReadout(() => 0);
    await act(async () => { await bootstrap(mountedDependencies(BreakableView)); });
    act(() => { markBootViewPresented('populated'); });
    expect(document.getElementById(BOOT_SHELL_ID)?.dataset.state).toBe('leaving');

    act(() => { breakView!(); });
    act(() => { vi.advanceTimersByTime(600); });

    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
    const notice = root().querySelector('[role="alert"]');
    expect(notice, root().innerHTML).not.toBeNull();
    expect(notice?.textContent).toContain(FAULT);
  });

  it('still shows a face when reporting the fault throws', async () => {
    installShippedShell();
    stopReadout = installBootShellReadout(() => 0);
    await act(async () => { await bootstrap(mountedDependencies(BreakableView)); });
    // A reporter that throws must not carry the error past the boundary:
    // there is no boundary above it, and React would unmount the root.
    window.__cknervBootFault = () => { throw new Error('shell unavailable'); };

    act(() => { breakView!(); });

    const notice = root().querySelector('[role="alert"]');
    expect(notice, root().innerHTML).not.toBeNull();
    expect(notice?.textContent).toContain(FAULT);
  });
});

describe('diagnostics cannot fail the boot', () => {
  // `cell-field` and `diagnostics` are hooks a live verification reads, not
  // parts of the page. They are awaited before the first render so they are
  // installed by it, and a chunk of theirs that does not arrive used to be the
  // whole boot's failure: `UNABLE TO LOAD CKNERV` for a page that had
  // everything it needed.
  const UNAVAILABLE = 'chunk unavailable';
  let stopReadout: (() => void) | null = null;
  let consoleWarn: ReturnType<typeof vi.spyOn>;

  /** The two fetchers record their requests as the real ones do, so the
   *  shell reads a boot whose data arrived. */
  function recordedDependencies(events: string[]): StartupDependencies {
    const dependencies = baseDependencies(events);
    dependencies.fetchChain = vi.fn(async () => {
      completeBootRequest('chain', beginBootRequest('chain', 'chain-json', 1), 2);
      return chainResponse;
    });
    dependencies.fetchCells = vi.fn(async () => {
      completeBootRequest('cells', beginBootRequest('cells', 'cells-binary', 1), 2);
      return cellsResponse;
    });
    return dependencies;
  }

  beforeEach(() => {
    consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    installShippedShell();
    stopReadout = installBootShellReadout(() => 3);
  });

  afterEach(() => {
    stopReadout?.();
    stopReadout = null;
    window.__cknervBootCleanup?.();
    delete window.__cknervBootTakeover;
    delete window.__cknervBootFault;
    delete window.__cknervBootCleanup;
    document.body.innerHTML = '';
    consoleWarn.mockRestore();
    vi.unstubAllGlobals();
  });

  it.each([
    ['diagnostics', 'install-cell-field', 'DIAGNOSTICS FAILED'],
    ['cell-field', 'install-diagnostics', 'CELL-FIELD FAILED'],
  ] as const)('boots past a %s hook that did not load', async (id, otherInstall, ledger) => {
    const events: string[] = [];
    const dependencies = recordedDependencies(events);
    const fail = vi.fn(async () => { throw new Error(`${id} ${UNAVAILABLE}`); });
    if (id === 'diagnostics') dependencies.loadDiagnostics = fail;
    else dependencies.loadCellField = fail;

    await expect(bootstrap(dependencies)).resolves.toBeUndefined();

    // The page mounts, and the hook that did load is still installed first.
    expect(events).toContain('render');
    expect(events.indexOf(otherInstall)).toBeLessThan(events.indexOf('render'));
    // The failure is the hook's: on the ledger, and said once on the console.
    expect(getBootSequence().modules?.find((module) => module.id === id)).toMatchObject({
      state: 'failed',
      detail: `${id} ${UNAVAILABLE}`,
    });
    expect(consoleWarn).toHaveBeenCalledOnce();
    expect(consoleWarn.mock.calls[0].join(' ')).toContain(id);
    // …and not the page's: no fault charged, and the shell goes on preparing
    // the view, with the hook named only in its DETAILS.
    expect(getBootSequence().phases.every((phase) => phase.state !== 'failed')).toBe(true);
    const shell = document.getElementById(BOOT_SHELL_ID)!;
    expect(shell.dataset.state).toBe('view');
    expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('PREPARING THE VIEW');
    expect(document.getElementById('cknerv-startup-diagnostics')?.textContent).toContain(ledger);
  });

  it('still fails on a required module, and leaves no optional rejection unhandled', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const events: string[] = [];
      const dependencies = recordedDependencies(events);
      const diagnostics = deferred<{ installPulseStatsHook(): void }>();
      dependencies.loadReactDom = vi.fn(async () => { throw new Error('react-dom chunk unavailable'); });
      dependencies.loadDiagnostics = vi.fn(() => diagnostics.promise);

      await expect(bootstrap(dependencies)).rejects.toThrow('react-dom chunk unavailable');
      // The optional hook gives up only after the boot already has.
      diagnostics.reject(new Error(`diagnostics ${UNAVAILABLE}`));
      await new Promise((settle) => { setTimeout(settle, 0); });

      expect(unhandled).not.toHaveBeenCalled();
      expect(events).not.toContain('render');
      expect(document.getElementById(BOOT_SHELL_PHASE_ID)?.textContent).toBe('UNABLE TO LOAD CKNERV');
      expect(document.getElementById(BOOT_SHELL_DETAIL_ID)?.textContent).toBe('react-dom chunk unavailable');
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
