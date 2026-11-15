import React from 'react';
import type { CellGalaxySnapshot, ChainEntry, ChainNode, Peer } from '@cknerv/types';
import {
  beginBootModule,
  completeBootModule,
  failBootModule,
  markBootViewPreparing,
  type BootModuleId,
} from '@cknerv/ui/boot';
import {
  QUALITY_PRESETS,
  setAdaptiveQuality,
  setQualityMode,
} from '@cknerv/ui/quality';
import { chargeBootFault, showBootShellFault } from './boot-shell';
import { fetchCellsSnapshot, fetchChainSnapshot } from './connect';
import { resolveVisualReviewRoute, type VisualReviewRoute } from './visual-review-route';
import {
  resolveAutoStartupQuality,
  resolveQualityOverride,
  shouldApplyAutoStartupQuality,
} from './render-quality';

interface AppViewProps {
  initialChain: ChainEntry;
  initialChainNodes: ChainNode[];
  initialPeers: Peer[];
  initialChainRevision: number;
  initialCells: CellGalaxySnapshot;
  initialCellsRevision: number;
}
/** A view's own face for a render error the boot shell is no longer there to
 *  carry (`StartupErrorBoundary`). It travels with the view's chunk, never
 *  through an import here: the notice wears the HUD theme, and this module is
 *  the bootstrap entry, which must not load it. */
type FaultNotice = React.ComponentType<{ message: string }>;
type LoadedView =
  | { kind: 'app'; Component: React.ComponentType<AppViewProps>; FaultNotice: FaultNotice }
  | {
    kind: 'review';
    Component: React.ComponentType<{ snapshot: CellGalaxySnapshot }>;
    FaultNotice: FaultNotice;
  };
/** What a review Lab's chunk exports: the Lab, and the page's fault face. */
interface ReviewModule {
  default: React.ComponentType<{ snapshot: CellGalaxySnapshot }>;
  RenderFaultNotice: FaultNotice;
}
interface ReactDomClient {
  createRoot(container: Element | DocumentFragment): { render(children: React.ReactNode): void };
}
interface CellFieldModule { installCellFieldHook(search?: string): void }
interface DiagnosticsModule { installPulseStatsHook(): void }

export interface StartupDependencies {
  fetchChain: typeof fetchChainSnapshot;
  fetchCells: typeof fetchCellsSnapshot;
  loadView(route: VisualReviewRoute | null): Promise<LoadedView>;
  loadReactDom(): Promise<ReactDomClient>;
  loadCellField(): Promise<CellFieldModule>;
  loadDiagnostics(): Promise<DiagnosticsModule>;
  now(): number;
  search: string;
  root(): HTMLElement;
}

function reviewView(module: ReviewModule): LoadedView {
  return { kind: 'review', Component: module.default, FaultNotice: module.RenderFaultNotice };
}

async function defaultLoadView(route: VisualReviewRoute | null): Promise<LoadedView> {
  switch (route) {
    case 'protocol-event':
      return reviewView(await import('./ProtocolEventLab'));
    case 'cell-proof':
      return reviewView(await import('./CellIdentityProofLab'));
    case 'cell-relic':
      return reviewView(await import('./CellRelicLab'));
    case 'cell-form':
      return reviewView(await import('./CellFormLab'));
    default: {
      const app = await import('./App');
      return { kind: 'app', Component: app.default, FaultNotice: app.RenderFaultNotice };
    }
  }
}

function defaults(): StartupDependencies {
  return {
    fetchChain: fetchChainSnapshot,
    fetchCells: fetchCellsSnapshot,
    loadView: defaultLoadView,
    loadReactDom: () => import('react-dom/client'),
    loadCellField: () => import('./cell-field-hook'),
    loadDiagnostics: () => import('./pulse-stats-hook'),
    now: () => performance.now(),
    search: window.location.search,
    root: () => {
      const root = document.getElementById('root');
      if (!root) throw new Error('startup root is missing');
      return root;
    },
  };
}

async function observedModule<T>(
  id: BootModuleId,
  load: () => Promise<T>,
  now: () => number,
  install?: (module: T) => void,
): Promise<T> {
  beginBootModule(id, now());
  try {
    const module = await load();
    install?.(module);
    completeBootModule(id, now());
    return module;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    failBootModule(id, now(), detail);
    throw error;
  }
}

export async function bootstrap(overrides: Partial<StartupDependencies> = {}): Promise<void> {
  const dependencies = { ...defaults(), ...overrides };
  const reviewRoute = resolveVisualReviewRoute(dependencies.search);
  const qualityOverride = resolveQualityOverride(dependencies.search);
  if (qualityOverride) {
    setQualityMode(qualityOverride);
  } else if (shouldApplyAutoStartupQuality(reviewRoute !== null, dependencies.search)) {
    setAdaptiveQuality(resolveAutoStartupQuality(
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio,
      QUALITY_PRESETS.high.maxDpr,
    ));
  }

  // These calls execute through their first await and put both requests on the
  // wire before any heavyweight module loader below is invoked.
  const chainPromise = dependencies.fetchChain();
  const cellsPromise = dependencies.fetchCells();
  const viewPromise = observedModule('view', () => dependencies.loadView(reviewRoute), dependencies.now);
  const reactDomPromise = observedModule('react-dom', dependencies.loadReactDom, dependencies.now);
  const cellFieldPromise = observedModule(
    'cell-field',
    dependencies.loadCellField,
    dependencies.now,
    (module) => module.installCellFieldHook(dependencies.search),
  );
  // Installs even if data fails: nothing here can cancel the import or its
  // install callback.
  const diagnosticsPromise = observedModule(
    'diagnostics',
    dependencies.loadDiagnostics,
    dependencies.now,
    (module) => module.installPulseStatsHook(),
  );
  // The two hooks are diagnostics, not the page (`OPTIONAL_BOOT_MODULES`).
  // They are awaited before the first render, because the live verification
  // recipes read them from the first frame, but a chunk of theirs that does
  // not arrive is not a failed boot: `observedModule` has put it on the ledger
  // (`DIAGNOSTICS FAILED` in the shell's DETAILS), it is said once here, and
  // the page boots without it. Settled and warned the moment both are, so a
  // required failure that ends the boot first leaves no rejection unobserved.
  const optional = [['cell-field', cellFieldPromise], ['diagnostics', diagnosticsPromise]] as const;
  const optionalModules = Promise.allSettled(optional.map(([, promise]) => promise))
    .then((outcomes) => {
      outcomes.forEach((outcome, index) => {
        if (outcome.status === 'fulfilled') return;
        console.warn(
          `cknerv: the ${optional[index][0]} boot module did not load; booting without it`,
          outcome.reason,
        );
      });
    });

  const [chainResp, cellsResp, view, reactDom] = await Promise.all([
    chainPromise,
    cellsPromise,
    viewPromise,
    reactDomPromise,
  ]);
  await optionalModules;
  const root = reactDom.createRoot(dependencies.root());
  markBootViewPreparing(dependencies.now());
  root.render(
    <React.StrictMode>
      <StartupErrorBoundary FaultNotice={view.FaultNotice}>
        {view.kind === 'review' ? (
          <view.Component snapshot={cellsResp.snapshot} />
        ) : (
          <view.Component
            initialChain={chainResp.chain}
            initialChainNodes={chainResp.chain_nodes ?? []}
            initialPeers={chainResp.peers ?? []}
            initialChainRevision={chainResp.revision}
            initialCells={cellsResp.snapshot}
            initialCellsRevision={cellsResp.revision}
          />
        )}
      </StartupErrorBoundary>
    </React.StrictMode>,
  );
}

function renderFaultMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  return text || 'The view could not be rendered.';
}

interface StartupErrorBoundaryState {
  /** The fault's text; `null` while the view renders. */
  message: string | null;
  /** Whether the static boot shell took the fault: `null` until
   *  `componentDidCatch` has asked it. */
  shellShows: boolean | null;
}

/**
 * The root of the tree, and the one place a render error lands.
 *
 * It has two faces for a fault and picks by asking the static shell. While
 * the shell stands, the shell says it (`UNABLE TO LOAD CKNERV`, its own
 * RELOAD) and this renders nothing under it. Once the view was presented the
 * shell is fading out or gone (`__cknervBootCleanup` takes its fault hook with
 * it), it declines, and this renders the view's own notice instead: a
 * stage-ground page with no word on it was the alternative.
 *
 * `render` and `getDerivedStateFromError` stay pure (StrictMode runs them
 * twice); the asking is done once, in `componentDidCatch`, and the answer
 * re-renders before the browser paints. Nothing in `componentDidCatch` may
 * throw: an error out of it goes past this boundary, and there is none above
 * it — React would unmount the root and leave the blank page this exists to
 * prevent.
 */
class StartupErrorBoundary extends React.Component<
  React.PropsWithChildren<{ FaultNotice: FaultNotice }>,
  StartupErrorBoundaryState
> {
  state: StartupErrorBoundaryState = { message: null, shellShows: null };

  static getDerivedStateFromError(error: unknown): Partial<StartupErrorBoundaryState> {
    return { message: renderFaultMessage(error) };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    const message = renderFaultMessage(error);
    try {
      console.error('cknerv: the view stopped rendering', error, info.componentStack ?? '');
    } catch { /* a console that throws has nothing more to tell */ }
    try {
      chargeBootFault(message);
    } catch { /* the record is a reading, not the face */ }
    let shellShows = false;
    try {
      shellShows = showBootShellFault(message);
    } catch { /* a shell that cannot take it has not */ }
    this.setState({ shellShows });
  }

  render(): React.ReactNode {
    const { message, shellShows } = this.state;
    if (message === null) return this.props.children;
    const { FaultNotice } = this.props;
    return shellShows === false ? <FaultNotice message={message} /> : null;
  }
}
