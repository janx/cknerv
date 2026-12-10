import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emptyScriptCensus } from '@cknerv/cache';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  beginBootPhase,
  completeBootPhase,
  failBootPhase,
  getBootSequence,
  beginBootRequest,
  markBootShellGone,
  markBootShellStanding,
  markBootViewPresented,
  reportBootRequestProgress,
  reportBootRequestResponse,
  resetBootSequenceForTest,
  type BootPhaseId,
} from '../../../src/boot/bootSequence';
import {
  HUD_COLORS,
  HUD_LABEL_FACE_BOLD,
  HUD_MOTION,
  rgba,
  viewportMinusSafeArea,
} from '../../../src/components/hud/hudTheme';
import { LIVE, publishReducedMotion } from '../../../src/tweaks/liveTweaks';
import { REVEAL_GHOST_OPACITY } from '../../../src/components/hud/primitives';
import type { StreamHealthChannels } from '../../../src/derives/streamHealth.derive';
import type {
  ChainEntry,
  ChainNode,
  DaoStateRecord,
  EnrichmentSourceStatus,
  NetworkAtlasRecord,
  Peer,
} from '@cknerv/types';

// How often the watch was asked. The decision itself is the real one — this
// counts the asking, which is what a 1 Hz interval does whether or not there
// is anything to observe.
const stageSamples = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../../src/boot/stageCompose', async (importOriginal) => {
  const original = await importOriginal<
    typeof import('../../../src/boot/stageCompose')
  >();
  return {
    ...original,
    sampleStageCompose: (
      ...args: Parameters<typeof original.sampleStageCompose>
    ) => {
      stageSamples.count += 1;
      return original.sampleStageCompose(...args);
    },
  };
});

// The embedded portrait spins a real WebGL context — stub it in jsdom.
vi.mock('../../../src/components/hud/CellNucleusPortrait', () => ({
  default: ({ cell, traceReadout, traceResponseRef, traceEvidenceFocusSourceId, onIdentityProofRead }: {
    cell: { content_hash: string };
    traceReadout?: { stage: string } | null;
    traceResponseRef?: { current: unknown };
    traceEvidenceFocusSourceId?: number | null;
    onIdentityProofRead?: (
      kind: 'address' | 'content' | 'anchor',
    ) => void;
  }) => (
    <div
      data-testid="portrait"
      data-hash={cell.content_hash}
      data-trace-stage={traceReadout?.stage ?? ''}
      data-response-ref={traceResponseRef ? 'true' : 'false'}
      data-evidence-focus-source={traceEvidenceFocusSourceId ?? ''}
    >
      <button
        type="button"
        data-testid="content-address-read-resolved"
        onClick={() => onIdentityProofRead?.('content')}
      />
    </div>
  ),
  SCAN_PERIOD_S: 4.2,
}));

import { measureHudOcclusionRectsForTest } from '../../../src/components/hudOcclusion';
import HudOverlay, {
  chainPanelHeadPx,
  RAILS_COLLAPSE_HOLE_PX,
  RAILS_COLLAPSE_MAX_WIDTH_PX,
  RAILS_FULL_WIDTH_PX,
} from '../../../src/components/hud/HudOverlay';
import {
  STATUS_STRIP_FOLD_ESTIMATE_MAX_WIDTH_PX,
} from '../../../src/components/hud/useStatusStripFold';
import type { CellsStats } from '../../../src/derives/cellsStats.derive';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.getBoundingClientRect = RECT_ORIGINAL;
  // jsdom keeps `clientWidth` on `Element.prototype`; `stubStripBoxes` adds an
  // own property to `HTMLElement.prototype`, and deleting it uncovers the real
  // one again. A no-op for every test that never stubbed.
  delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
  vi.useRealTimers();
  resetBootSequenceForTest();
});

/** The page, at a width. Every `max-width: N` rule the HUD runs — the rails'
 *  two, the phone's, and the strip's fold ESTIMATE — is answered from this one
 *  number, so a test says how wide the page is rather than listing the queries
 *  it happens to expect. It replaced a set of `query.includes('max-width:
 *  1280px')` stubs that named a breakpoint which no longer exists.
 *
 *  ⚠️ It drives the strip through the ESTIMATE, because jsdom lays nothing out
 *  and a fold with no boxes to read is no evidence (D-6). The one test that is
 *  about the measurement stubs the boxes too. */
const viewport = (width: number) => {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return {
      matches: max ? width <= Number(max[1]) : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
};

/** The fold's two boxes, answered by the attribute each wears: the probe's
 *  border box is what the row WANTS, and the overlay root's `clientWidth` (it
 *  carries `data-hud-boot`) is the room it HAS. `render` makes both elements,
 *  so there is no instance to stub before the layout effect reads them — it
 *  has to be the prototype, and `afterEach` above puts it back. */
const RECT_ORIGINAL = HTMLElement.prototype.getBoundingClientRect;
let stripWant = 0;
let stripAvailable = 0;
const stubStripBoxes = (want: number, available: number) => {
  stripWant = want;
  stripAvailable = available;
  HTMLElement.prototype.getBoundingClientRect = function measured(this: HTMLElement) {
    const width = this.hasAttribute('data-status-probe') ? stripWant : 0;
    return {
      width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-hud-boot') ? stripAvailable : 0;
    },
  });
};

// ——— The page's boot record ————————————————————————————————
// It is a module store, and importing it starts it RUNNING — which is correct
// for a page and inconvenient for a test file, because a running record takes
// the top slot away from the stream banner and the replay plate (see the
// arbitration suite at the bottom). Every test that is not about the boot
// readout is therefore explicit about standing on the far side of that
// handover: the HUD as a visitor finds it once the page has come up.
const BOOT_RECORD_PHASES: readonly Exclude<BootPhaseId, 'seeding'>[] = [
  'instrument', 'snapshot', 'decode', 'gl', 'first_light', 'fabric', 'data_plane',
];
const finishBootRecord = () => {
  for (const id of BOOT_RECORD_PHASES) completeBootPhase(id);
};
beforeEach(() => { resetBootSequenceForTest(); finishBootRecord(); publishReducedMotion(false); });

// ——— Boot count-off helpers —————————————————————————————————
/** One module's beat of the boot count-off — a rung of the motion ladder
 *  since E1, not a number of the ritual's own. */
const BOOT_BEAT_MS = HUD_MOTION.flip;
/** Comfortably past the longest possible ritual, for tests that want the HUD
 *  as the user finds it a second in rather than mid-count. */
const BOOT_SETTLED_MS = 1_200;
const BOOT_GHOST = String(REVEAL_GHOST_OPACITY);
const wrapper = (root: HTMLElement, id: string) =>
  root.querySelector(`[data-hud-panel="${id}"]`) as HTMLElement;
/** Advance the fake clock in whole beats, flushing React between each. The
 *  ritual re-arms itself from an effect, so the next beat only exists once the
 *  previous one has rendered — one big `advanceTimersByTime` would count once
 *  and then sit there looking finished. */
const tick = (ms: number) => {
  for (let left = ms; left > 0; left -= BOOT_BEAT_MS) {
    act(() => { vi.advanceTimersByTime(Math.min(left, BOOT_BEAT_MS)); });
  }
};

const chain: ChainEntry = {
  tip: 16204887, recent_blocks: [], recent_tx_hashes: [], total_blocks: 4217, total_txs: 9338,
  mempool: { pending: 312, proposed: 64, orphan: 0, total_tx_size: 0, total_tx_cycles: 0, min_fee_rate: 0 },
  epoch: { number: 11042, index: 842, length: 1800 }, median_time_ms: 0, difficulty: '0x0',
  chain_name: 'ckb', reorgs: 0, recent_block_intervals_ms: [8000], recent_block_tx_counts: [2], recent_block_sizes: [500],
  ibd: false, best_known_block: 16204887,
  producers: [], producer_window: [], producer_window_blocks: 0,
};
const peers: Peer[] = [{ node_id: 'n', addr: 'a', direction: 'outbound', version: '0.201.0', latency_ms: 84, best_known: 16204887, connected_ms: 1000 }];
const localNode: ChainNode = { id: 'ckb:local', label: 'local', is_miner: false, version: '0.201.0', connections: 47 };
const cellsStats: CellsStats = { born: 28431, live: 19204, dead: 9227, byKind: { wallet: 11302, dex: 4118, cf: 2401, ckbloom: 1383, generic: 0 }, capacityShannons: 0, inView: 19204, dataBearing: 0, byLock: { sighash: 0, multisig: 0, acp: 0, omnilock: 0, other: 0 }, byAsset: { native: 0, sudt: 0, xudt: 0, dao: 0, spore: 0, other: 0, object: 0, identity: 0 }, scripts: emptyScriptCensus() };
const enrichmentSource: EnrichmentSourceStatus = {
  source: 'ckbadger',
  status: 'ready',
  capabilities: ['dao_state'],
  validated_anchor: { block: 100, hash: '0xblock100' },
};
const networkAtlas: NetworkAtlasRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  updated_at_ms: Date.now(),
  crawl_round: 7,
  crawl_finished_at_s: 1_700_000_000,
  candidate_peers: 1290,
  last_round_reachable: 9,
  foreign_peers: 1,
  exhausted_candidates: 1280,
  verified_unavailable_peers: 1195,
  verified_retained_peers: 1204,
  new_verified_peers: 3,
  indexed_peers: 1204,
  countries: [{ label: 'SG', count: 800 }, { label: 'US', count: 404 }],
  versions: [{ label: '0.119.0', count: 900 }, { label: '0.118.0', count: 304 }],
};
const daoState: DaoStateRecord = {
  source: 'ckbadger',
  as_of: { block: 100, hash: '0xblock100' },
  statistics_block: 99,
  updated_at_ms: Date.now(),
  total_deposited_shannons: '837703738002110308',
  total_depositors: 16_740,
  active_deposits: 22_659,
  pending_withdrawal_shannons: '77523020877862416',
  unclaimed_compensation_shannons: '81345902996799859',
  estimated_apc_bps: 201,
};

describe('HudOverlay', () => {
  it('publishes camera framing during layout and holds it through boot and enrichment', () => {
    viewport(1920);
    resetBootSequenceForTest();
    let panelTop = 78;
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const leftRail = this.hasAttribute('data-hud-left-rail');
      const rightRail = this.classList.contains('cknerv-mesh-rail');
      if (!root && !leftRail && !rightRail) return RECT_ORIGINAL.call(this);
      const left = root ? 0 : leftRail ? 14 : 1574;
      const top = root ? 0 : panelTop;
      const width = root ? 1920 : leftRail ? 370 : 332;
      const height = root ? 1080 : 500;
      return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() {} };
    };
    const onCameraFrame = vi.fn();
    const props = { chain, peers, localNode, cellsStats, onCameraFrame };
    const { rerender } = render(<HudOverlay {...props} />);
    expect(getBootSequence().active).toBe(true);
    expect(onCameraFrame).toHaveBeenCalledWith({
      width: 1920, height: 1080, hole: { left: 384, right: 1574 },
    });
    panelTop = 48;
    act(() => { finishBootRecord(); });
    rerender(<HudOverlay {...props} enrichmentSource={enrichmentSource} daoState={daoState} networkAtlas={networkAtlas} />);
    expect(onCameraFrame).toHaveBeenCalledTimes(1);
  });

  it('hands the camera the bar\'s bottom as the top of the hole', () => {
    // The visible strip, never the hidden probe: the frame reads the box of
    // the bar a reader sees, and the fit keeps the galaxy under it.
    viewport(1920);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const leftRail = this.hasAttribute('data-hud-left-rail');
      const rightRail = this.classList.contains('cknerv-mesh-rail');
      const bar = this.classList.contains('cknerv-status-strip');
      if (!root && !leftRail && !rightRail && !bar) return RECT_ORIGINAL.call(this);
      const left = root || bar ? 0 : leftRail ? 14 : 1574;
      const top = root || bar ? 0 : 48;
      const width = root || bar ? 1920 : leftRail ? 370 : 332;
      const height = root ? 1080 : bar ? 36 : 500;
      return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() {} };
    };
    const onCameraFrame = vi.fn();
    render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onCameraFrame={onCameraFrame} />);
    expect(onCameraFrame).toHaveBeenCalledTimes(1);
    expect(onCameraFrame).toHaveBeenCalledWith({
      width: 1920, height: 1080, hole: { left: 384, right: 1574, top: 36, bottom: 1080 },
    });
  });

  it('states the camera\'s frame in the box of the host the canvas fills, not the inset root\'s', () => {
    // The overlay is mounted beside the Canvas, in the Canvas's own host, so
    // that host — this root's parent — is the stage. A wide page with 24 px
    // insets top and bottom: the root stands between them, the canvas does not.
    viewport(1920);
    const host = document.createElement('div');
    host.setAttribute('data-stage-host', '');
    document.body.appendChild(host);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const stage = this.hasAttribute('data-stage-host');
      const root = this.hasAttribute('data-hud-boot');
      const leftRail = this.hasAttribute('data-hud-left-rail');
      const rightRail = this.classList.contains('cknerv-mesh-rail');
      const bar = this.classList.contains('cknerv-status-strip');
      if (!stage && !root && !leftRail && !rightRail && !bar) return RECT_ORIGINAL.call(this);
      const left = stage || root || bar ? 0 : leftRail ? 14 : 1574;
      const top = stage ? 0 : root || bar ? 24 : 72;
      const width = stage || root || bar ? 1920 : leftRail ? 370 : 332;
      const height = stage ? 1080 : root ? 1036 : bar ? 36 : 500;
      return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON() {} } as DOMRect;
    };
    const onCameraFrame = vi.fn();
    render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onCameraFrame={onCameraFrame} />,
      { container: host },
    );
    expect(onCameraFrame).toHaveBeenCalledWith({
      width: 1920, height: 1080, hole: { left: 384, right: 1574, top: 60, bottom: 1060 },
    });
    host.remove();
  });

  it('measures the camera\'s frame again once a rail switched off has left it (T42)', () => {
    // A panel switched off stands in its rail for its flip exit (T27). The
    // frame used to be read only when the reader's choice changed — while the
    // leaving rail still stood — so a rail that emptied never re-fitted the
    // camera. It is read again when the leaving is over.
    vi.useFakeTimers();
    viewport(1920);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const leftRail = this.hasAttribute('data-hud-left-rail');
      const rightRail = this.classList.contains('cknerv-mesh-rail');
      if (!root && !leftRail && !rightRail) return RECT_ORIGINAL.call(this);
      const left = root ? 0 : leftRail ? 14 : 1574;
      const width = root ? 1920 : leftRail ? 370 : 332;
      const height = root ? 1080 : 500;
      return { x: left, y: 48, left, top: 48, width, height, right: left + width, bottom: 48 + height, toJSON() {} };
    };
    const onCameraFrame = vi.fn();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onCameraFrame={onCameraFrame} />,
    );
    act(() => { vi.advanceTimersByTime(BOOT_SETTLED_MS); });
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 384, right: 1574 } });
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'CELL MESH panel' }));
    // Both still stand, fading: the hole is the one they leave behind them.
    expect(container.querySelector('.cknerv-mesh-rail')).not.toBeNull();
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 384, right: 1574 } });
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    // Gone: the stage reaches the page's right edge, and the camera is told.
    expect(container.querySelector('.cknerv-mesh-rail')).toBeNull();
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 384, right: 1920 } });
    // …and back: an arrival is laid out in the render that asks for it.
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 384, right: 1574 } });
  });

  it('measures nothing again when a rail panel leaves because its data went, and still does when the reader switches it off (I-a3)', () => {
    // DAO·05 stands only while its record validates, so it can leave by DATA.
    // The camera's frame answers the viewport and the reader's own panel
    // layout, never data (`docs/canvas-rendering.md`): a panel that leaves
    // because its record went is no input, as one that arrives by data never
    // was. Here it is the left rail's last panel, so a re-measure would empty
    // the rail out of the camera's frame.
    vi.useFakeTimers();
    viewport(1920);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const leftRail = this.hasAttribute('data-hud-left-rail');
      const rightRail = this.classList.contains('cknerv-mesh-rail');
      if (!root && !leftRail && !rightRail) return RECT_ORIGINAL.call(this);
      const left = root ? 0 : leftRail ? 14 : 1574;
      const width = root ? 1920 : leftRail ? 370 : 332;
      const height = root ? 1080 : 500;
      return { x: left, y: 48, left, top: 48, width, height, right: left + width, bottom: 48 + height, toJSON() {} };
    };
    const onCameraFrame = vi.fn();
    const props = { chain, peers, localNode, cellsStats, onCameraFrame };
    const { container, getByRole, rerender } = render(
      <HudOverlay {...props} enrichmentSource={enrichmentSource} daoState={daoState} />,
    );
    tick(BOOT_SETTLED_MS);
    const leftRail = () => container.querySelector('[data-hud-left-rail]');
    // The reader leaves DAO·05 alone in the left rail.
    fireEvent.click(getByRole('button', { name: /^Configure HUD panels,/ }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'COMMON KNOWLEDGE BASE panel' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PULSE panel' }));
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(wrapper(container, 'dao')).not.toBeNull();
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 384, right: 1574 } });
    const measured = onCameraFrame.mock.calls.length;

    // The record goes: DAO·05 leaves by data and the left rail empties — and
    // the camera's frame is not read again, during the exit or after it.
    rerender(<HudOverlay {...props} />);
    expect(wrapper(container, 'dao').getAttribute('data-presence')).toBe('leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(leftRail()).toBeNull();
    expect(onCameraFrame).toHaveBeenCalledTimes(measured);
    // …nor when it comes back by data.
    rerender(<HudOverlay {...props} enrichmentSource={enrichmentSource} daoState={daoState} />);
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(leftRail()).not.toBeNull();
    expect(onCameraFrame).toHaveBeenCalledTimes(measured);

    // The reader switches it off: once it has left, the camera is told.
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'NERVOS DAO panel' }));
    expect(wrapper(container, 'dao').getAttribute('data-presence')).toBe('leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(leftRail()).toBeNull();
    expect(onCameraFrame).toHaveBeenLastCalledWith({ width: 1920, height: 1080, hole: { left: 0, right: 1574 } });
  });

  it('mounts a non-interactive overlay containing every panel', () => {
    // Past the boot count-off: this test is about the HUD the user settles
    // into, not the half-second in which it lights itself up.
    vi.useFakeTimers();
    const { container } = render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    tick(BOOT_SETTLED_MS);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.pointerEvents).toBe('none');
    expect(root.style.userSelect).toBe('none');
    const t = container.textContent ?? '';
    expect(t).toContain('CKNERV');       // status strip
    expect(t).toContain('COMMON KNOWLEDGE BASE'); // readout
    expect(t).toContain('PULSE');                 // ecg
    expect(t).toContain('PEER MESH');    // peer mesh
    expect(t).toContain('CELL MESH');    // cell mesh
    const leftRail = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const chainCluster = container.querySelector('[data-hud-chain-cluster]') as HTMLElement;
    const chainScroll = container.querySelector('[data-chain-panel-scroll]') as HTMLElement;
    const pulse = container.querySelector('[data-hud-pulse-anchor]') as HTMLElement;
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;
    expect(leftRail.textContent).toContain('COMMON KNOWLEDGE BASE');
    expect(leftRail.textContent).not.toContain('STAGE SAMPLE');
    expect(leftRail.textContent).toContain('PULSE');
    expect(leftRail.style.flexDirection).toBe('column');
    expect(leftRail.style.bottom).toBe('14px');
    expect(chainCluster.style.flexDirection).toBe('row');
    expect(chainCluster.style.flex).toBe('1 1 auto');
    expect(chainCluster.style.pointerEvents).toBe('none');
    // T34a: the panel stands in a pane — a viewport in the cluster's row and
    // a scroller inside it — and neither takes the pointer by its own style:
    // the pane captures only while it overflows (the sheet's rule, keyed on
    // the overflow reading its gauge shows), and the panel's ground is the
    // stage's.
    const chainPane = wrapper(container, 'chain');
    expect(chainPane.hasAttribute('data-hud-pane')).toBe(true);
    expect(chainPane.style.flex).toBe('0 0 auto');
    expect(chainPane.style.maxHeight).toBe('100%');
    expect(chainScroll.parentElement).toBe(chainPane);
    expect(chainScroll.hasAttribute('data-hud-pane-scroller')).toBe(true);
    expect(chainScroll.style.overflowY).toBe('auto');
    expect(chainPane.style.pointerEvents).toBe('');
    expect(chainScroll.style.pointerEvents).toBe('');
    expect(leftRail.hasAttribute('data-hud-rail')).toBe(true);
    expect(meshRail.hasAttribute('data-hud-rail')).toBe(true);
    // The bottom stack (DAO over PULSE) is what pins to the rail's floor now.
    expect((container.querySelector('[data-hud-bottom-stack]') as HTMLElement)
      .style.marginTop).toBe('auto');
    expect((pulse.firstElementChild as HTMLElement).style.width)
      .toMatch(/340px.*58px/);
    expect(meshRail.textContent).not.toContain('STAGE SAMPLE');
    expect(meshRail.style.top).toBe('48px');
    expect(meshRail.style.bottom).toBe('');
  });

  it('stands the frame inside the safe area and leaves the ground full bleed', () => {
    // A page that asked for `viewport-fit=cover` is handed the parts of the
    // screen a system surface is sitting on, and iPadOS 26 Safari floats its
    // toolbar over exactly the band the status strip lives in — measured
    // 2026-09-09, ~33 px of a 36 px row, every HUD control inside it.
    //
    // Pinned at the SOURCE, not through `style.top`: jsdom's CSS parser drops
    // `env()` outright (the property comes back empty), so a rendered
    // assertion here would pass just as happily on `inset: 0`. Comments are
    // stripped first — the paragraph above `ROOT_STYLE` quotes both the
    // property names and the `inset: 0` it replaced.
    const stripComments = (text: string) => text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    const overlay = stripComments(readFileSync(
      resolve(process.cwd(), 'src/components/hud/HudOverlay.tsx'), 'utf8',
    ));
    const rootStyle = /const ROOT_STYLE: CSSProperties = \{[\s\S]*?\n\};/.exec(overlay)?.[0] ?? '';
    expect(rootStyle).toBeTruthy();
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      expect(rootStyle).toContain(`${side}: 'env(safe-area-inset-${side}, 0px)'`);
    }
    expect(rootStyle).not.toContain('inset: 0');
    // …and the asymmetry is the point: the card layer keeps the whole
    // viewport, because a card is placed at its cell's PROJECTED screen
    // position and an inset layer would slide every one of them off its
    // anchor. The canvas keeps it for the same reason a floor does.
    const inspection = stripComments(readFileSync(
      resolve(process.cwd(), 'src/components/sceneInspection.tsx'), 'utf8',
    ));
    const cardLayer = /export const INSPECTION_LAYER_STYLE: CSSProperties = \{[\s\S]*?\n\};/
      .exec(inspection)?.[0] ?? '';
    expect(cardLayer).toBeTruthy();
    expect(cardLayer).toContain('inset: 0');
    expect(cardLayer).not.toContain('safe-area');
  });

  it('rules the whole overlay with scan lines that blend against nothing', () => {
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    const scan = root.firstElementChild as HTMLElement;
    expect(scan.style.background).toContain('repeating-linear-gradient');
    expect(scan.style.background).toContain(rgba(HUD_COLORS.heroInk, 0.035));
    expect(scan.style.opacity).toBe('0.5');
    expect(scan.style.pointerEvents).toBe('none');
    // First child of the root, and every band, rail and panel after it either
    // carries a z-index or arrives later in the tree — so the ruling has the
    // root's own transparent ground under it and nothing else. A blend mode
    // against a zero-alpha backdrop resolves to exactly the source-over above,
    // and costs the compositor an isolated full-viewport group to say so.
    expect(scan.style.mixBlendMode).toBe('');
    expect(root.style.zIndex).toBe('15');
  });

  it('keeps every rail at full energy — scene inspection never dims the HUD', () => {
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
      />,
    );
    const leftRail = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;
    expect(leftRail.style.opacity).toBe('');
    expect(meshRail.style.opacity).toBe('');
    expect(leftRail.style.filter).toBe('');
    expect(meshRail.style.filter).toBe('');
  });

  it('counts the modules in at boot, in module order and in ink only', () => {
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    const roster = ['chain', 'peers', 'cells', 'pulse'];

    // t=0 — the whole registry is already mounted at its final geometry and
    // every module of it is dark. Structure first, ink after.
    expect(root.dataset.hudBoot).toBe('counting');
    for (const id of roster) {
      expect(wrapper(container, id).style.opacity).toBe(BOOT_GHOST);
      expect(wrapper(container, id).style.transition).toBe('opacity 260ms ease');
      expect(wrapper(container, id).style.pointerEvents).toBe('none');
      // …and nothing in a counting panel answers a pointer (T34a).
      expect(wrapper(container, id).hasAttribute('data-hud-inert')).toBe(true);
    }
    // Geometry is untouched throughout: a reveal never moves layout.
    expect(wrapper(container, 'chain').style.flex).toBe('0 0 auto');
    expect((wrapper(container, 'chain').querySelector('[data-hud-pane-scroller]') as HTMLElement).style.overflowY).toBe('auto');
    expect(wrapper(container, 'pulse').style.position).toBe('relative');
    // Chrome and safety surfaces never wait their turn.
    expect((container.querySelector('.cknerv-status-strip') as HTMLElement).style.opacity)
      .toBe('');

    tick(BOOT_BEAT_MS); // CKB·01
    expect(wrapper(container, 'chain').style.opacity).toBe('1');
    // Lit, it hands the pointer back to the rails' one rule (T34a).
    expect(wrapper(container, 'chain').style.pointerEvents).toBe('');
    expect(wrapper(container, 'chain').hasAttribute('data-hud-inert')).toBe(false);
    expect(wrapper(container, 'peers').style.opacity).toBe(BOOT_GHOST);
    expect(root.dataset.hudBoot).toBe('counting');

    tick(BOOT_BEAT_MS); // PEER·02
    expect(wrapper(container, 'peers').style.opacity).toBe('1');
    expect(wrapper(container, 'cells').style.opacity).toBe(BOOT_GHOST);
    // ⭐ AND THE ORDER IS THE RAIL'S. The ritual claims the panels light in
    // module order; that was only true of the numbers, because CELL·03 stood
    // ABOVE PEER·02 and the eye read 01 → 03 → 02 (report A, A-7). The mesh
    // rail is swapped, so the two agree: this beat lights the panel that is
    // physically FIRST on that rail.
    const meshRail = Array.from(
      (container.querySelector('.cknerv-mesh-rail [data-hud-pane-scroller]') as HTMLElement).children,
    ) as HTMLElement[];
    expect(meshRail.map((zone) => zone.dataset.hudPanel)).toEqual(['peers', 'cells']);

    tick(BOOT_BEAT_MS); // CELL·03
    expect(wrapper(container, 'cells').style.opacity).toBe('1');
    expect(wrapper(container, 'pulse').style.opacity).toBe(BOOT_GHOST);
    expect(root.dataset.hudBoot).toBe('counting');

    tick(BOOT_BEAT_MS); // ECG·04 — the last module on a default stage
    expect(wrapper(container, 'pulse').style.opacity).toBe('1');
    // The pulse anchor never claimed pointer input; lighting it hands back
    // exactly what it had, not a blanket `auto`.
    expect(wrapper(container, 'pulse').style.pointerEvents).toBe('');
    expect(root.dataset.hudBoot).toBe('done');
    for (const id of roster) {
      expect(wrapper(container, id).style.opacity).toBe('1');
    }
  });

  it('lets CKB·01\'s tip kick for a live block, and hands it the replay and the stillness that withhold it (D-1)', () => {
    const tip = () => container.querySelector('[data-hud-panel="chain"] [data-chain-tip]') as HTMLElement;
    const { container, rerender } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    rerender(<HudOverlay chain={{ ...chain, tip: chain.tip + 1 }} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect(tip().dataset.chainTip).toBe('kick');
    rerender(<HudOverlay chain={{ ...chain, tip: chain.tip + 2 }} peers={peers} localNode={localNode} cellsStats={cellsStats} backfill={{ done: 1234, total: 65_829, phase: 'catchup' }} />);
    expect(tip().dataset.chainTip).toBe('still');
    cleanup();

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const still = render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    still.rerender(<HudOverlay chain={{ ...chain, tip: chain.tip + 1 }} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect((still.container.querySelector('[data-hud-panel="chain"] [data-chain-tip]') as HTMLElement).dataset.chainTip).toBe('still');
  });

  it('skips the count-off entirely when motion has been asked to stop', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;

    // No ghost frame, not even the first one: the ritual is never armed.
    expect(root.dataset.hudBoot).toBe('done');
    for (const id of ['chain', 'peers', 'cells', 'pulse']) {
      expect(wrapper(container, id).style.opacity).toBe('');
      expect(wrapper(container, id).style.transition).toBe('');
    }
    expect(wrapper(container, 'chain').style.pointerEvents).toBe('');

    // …and nothing arrives late either — there was nothing scheduled.
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('done');
    expect(wrapper(container, 'pulse').style.opacity).toBe('');
  });

  it('compresses the count-off around modules that are not on stage', () => {
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;

    // STAGE·07 and GL·08 are off by default and leave no dead slot behind:
    // four modules, four beats, done — not seven.
    tick(3 * BOOT_BEAT_MS);
    expect(root.dataset.hudBoot).toBe('counting');
    tick(BOOT_BEAT_MS);
    expect(root.dataset.hudBoot).toBe('done');
    cleanup();

    // A DAO record already validated at mount puts DAO·05 on the roster, and
    // the ritual grows by exactly its one beat.
    const { container: withDao } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    const daoRoot = withDao.firstElementChild as HTMLElement;
    tick(4 * BOOT_BEAT_MS);
    expect(daoRoot.dataset.hudBoot).toBe('counting');
    expect(wrapper(withDao, 'dao').style.opacity).toBe(BOOT_GHOST);
    tick(BOOT_BEAT_MS);
    expect(daoRoot.dataset.hudBoot).toBe('done');
    expect(wrapper(withDao, 'dao').style.opacity).toBe('1');
  });

  it('keeps its texture under reduced motion, and publishes the policy', () => {
    // ⭐ THE REQUEST, INVERTED. The overlay used to REMOVE the scan-line layer
    // for a visitor who asked for stillness — a static gradient, which has
    // never moved and has nothing in it to stop — while twelve thousand cells
    // kept spinning under it (report E, E-6). The user's D-11 settles it: the
    // stage honours the request and the texture stays.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const scan = Array.from(container.querySelectorAll<HTMLElement>('div'))
      .filter((el) => el.style.background.includes('repeating-linear-gradient'));
    expect(scan, 'the scan lines went with the motion').toHaveLength(1);
    expect(scan[0].style.animation).toBe('');

    // …and the stage heard about it, which is the half no DOM assertion can
    // show: the loops out there are not components.
    expect(LIVE.time.reduced).toBe(true);
  });

  it('holds the count-off until the galaxy lights, and never past the record', () => {
    // ⭐ ONE CLOCK. The ritual used to start when the HUD mounted — the
    // snapshot decoded, no GL context yet — and finish three to four seconds
    // before the stage it instruments appeared (report E, E-3). It waits for
    // FIRST LIGHT now, so the rails fill in while the galaxy is lighting and
    // the last beat lands inside the band's linger.
    vi.useFakeTimers();
    resetBootSequenceForTest();
    for (const id of ['instrument', 'snapshot', 'decode', 'gl'] as const) {
      completeBootPhase(id);
    }
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;

    // The stage is still black. Every module is mounted, placed, and dark —
    // and stays dark however long the clock runs, because nothing has told it
    // there is anything to instrument.
    expect(root.dataset.hudBoot).toBe('waiting');
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('waiting');
    for (const id of ['chain', 'peers', 'cells', 'pulse']) {
      expect(wrapper(container, id).style.opacity).toBe(BOOT_GHOST);
    }

    act(() => { completeBootPhase('first_light'); });
    expect(root.dataset.hudBoot).toBe('counting');
    tick(BOOT_BEAT_MS);
    expect(wrapper(container, 'chain').style.opacity).toBe('1');
    expect(wrapper(container, 'peers').style.opacity).toBe(BOOT_GHOST);
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('done');
    for (const id of ['chain', 'peers', 'cells', 'pulse']) {
      expect(wrapper(container, id).style.opacity).toBe('1');
    }
  });

  it('starts the count from the startup layer\'s removal, not from the frame it begins to fade', () => {
    // ⭐ ONE ENTRANCE AT THE HANDOFF (report E, E-12). `viewPresented` is the
    // frame the shell STARTS its fade; the count used to start there, so its
    // first beats lit CKB·01 behind a wordmark still dissolving at the centre
    // of the stage. While a shell stands, nothing but its removal (or a fault)
    // ends the wait — not the first frame, not FIRST LIGHT, not a record that
    // completed during the fade.
    vi.useFakeTimers();
    resetBootSequenceForTest();
    for (const id of ['instrument', 'snapshot', 'decode', 'gl'] as const) completeBootPhase(id);
    markBootShellStanding();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.hudBoot).toBe('waiting');

    act(() => {
      markBootViewPresented('populated');
      finishBootRecord();
    });
    expect(getBootSequence().active).toBe(false);
    expect(root.dataset.hudBoot).toBe('waiting');
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('waiting');
    for (const id of ['chain', 'peers', 'cells', 'pulse']) {
      expect(wrapper(container, id).style.opacity).toBe(BOOT_GHOST);
    }

    act(() => { markBootShellGone(); });
    expect(root.dataset.hudBoot).toBe('counting');
    expect(wrapper(container, 'chain').style.opacity).toBe(BOOT_GHOST);
    tick(BOOT_BEAT_MS);
    expect(wrapper(container, 'chain').style.opacity).toBe('1');
    expect(wrapper(container, 'peers').style.opacity).toBe(BOOT_GHOST);
  });

  it('warms the bold label face once the boot has settled, never during it', () => {
    vi.useFakeTimers();
    const load = vi.fn(() => Promise.resolve([]));
    Object.defineProperty(document, 'fonts', { value: { load }, configurable: true });
    const idle: Array<() => void> = [];
    vi.stubGlobal('requestIdleCallback', vi.fn((callback: () => void) => idle.push(callback)));
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    try {
      resetBootSequenceForTest();
      for (const id of ['instrument', 'snapshot', 'decode', 'gl'] as const) completeBootPhase(id);
      markBootShellStanding();
      const { container } = render(
        <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
      );
      const root = container.firstElementChild as HTMLElement;
      act(() => { markBootViewPresented('populated'); });
      // The shell stands, then the count runs: nothing is fetched under either.
      expect(idle).toHaveLength(0);
      act(() => { markBootShellGone(); });
      tick(3 * BOOT_BEAT_MS);
      expect(root.dataset.hudBoot).toBe('counting');
      expect(idle).toHaveLength(0);
      tick(BOOT_BEAT_MS);
      expect(root.dataset.hudBoot).toBe('done');
      expect(idle).toHaveLength(1);
      expect(load).not.toHaveBeenCalled();
      idle[0]();
      expect(load).toHaveBeenCalledWith(HUD_LABEL_FACE_BOLD);
    } finally {
      delete (document as { fonts?: unknown }).fonts;
    }
  });

  it('still ends the wait on a fault while the startup layer stands', () => {
    // The layer stays up to carry a fault, and the galaxy it was waiting for
    // is not coming: the HUD under it lights, as it always has on a fault.
    vi.useFakeTimers();
    resetBootSequenceForTest();
    completeBootPhase('instrument');
    markBootShellStanding();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.hudBoot).toBe('waiting');
    act(() => { failBootPhase('gl', 'no context'); });
    expect(root.dataset.hudBoot).toBe('counting');
  });

  it('counts off anyway when the galaxy is never coming', () => {
    // ⚠️ The wait has two exits and both are needed. A FAULT is one: the
    // record keeps `active` true for the session when a phase fails ("a boot
    // that reported a fault never completes"), so a gate that only watched
    // `active` would leave every panel ghosted for as long as the tab is open.
    vi.useFakeTimers();
    resetBootSequenceForTest();
    for (const id of ['instrument', 'snapshot', 'decode'] as const) completeBootPhase(id);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.hudBoot).toBe('waiting');

    act(() => { failBootPhase('gl', 'no context'); });
    expect(getBootSequence().active).toBe(true);
    expect(root.dataset.hudBoot).toBe('counting');
    tick(BOOT_SETTLED_MS);
    expect(wrapper(container, 'chain').style.opacity).toBe('1');
  });

  it('counts off at once for a HUD that joined after the page was up', () => {
    // The other exit: a record that is done. Nothing is going to report a
    // first light to a HUD that mounted a minute later.
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(getBootSequence().active).toBe(false);
    expect(root.dataset.hudBoot).toBe('counting');
  });

  it('lets a module that missed the boot roster arrive already lit', () => {
    vi.useFakeTimers();
    const { container, rerender, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('done');

    // A dev instrument summoned from the menu long after the count.
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    expect(wrapper(container, 'stage').style.opacity).toBe('1');
    expect(wrapper(container, 'stage').style.pointerEvents).toBe('');
    expect(wrapper(container, 'stage').hasAttribute('data-hud-inert')).toBe(false);

    // DAO·05 mounting when its record finally validates — news, not ritual.
    rerender(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    expect(wrapper(container, 'dao').style.opacity).toBe('1');
  });

  it('holds a module that arrives mid-count to the ghost and lights it after the roster, renumbering nobody', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;

    tick(BOOT_BEAT_MS); // only CKB·01 has lit so far
    expect(root.dataset.hudBoot).toBe('counting');
    rerender(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );

    // The roster was taken when the session opened; DAO·05 was not on it, so
    // it takes no slot inside it and renumbers nobody. But its switch was on —
    // the session meant to bring it up — so it is late, not news: it waits in
    // the ghost while PEER·02 is still waiting its turn.
    expect(wrapper(container, 'dao').style.opacity).toBe(BOOT_GHOST);
    expect(wrapper(container, 'dao').style.pointerEvents).toBe('none');
    expect(wrapper(container, 'peers').style.opacity).toBe(BOOT_GHOST);
    tick(3 * BOOT_BEAT_MS); // PEER·02, CELL·03, ECG·04 — the roster as captured
    expect(wrapper(container, 'pulse').style.opacity).toBe('1');
    expect(wrapper(container, 'dao').style.opacity).toBe(BOOT_GHOST);
    expect(root.dataset.hudBoot).toBe('counting');
    // …and one beat after the roster's last slot, DAO·05.
    tick(BOOT_BEAT_MS);
    expect(wrapper(container, 'dao').style.opacity).toBe('1');
    expect(root.dataset.hudBoot).toBe('done');
  });

  it('lights CKB·01 first on an enriched boot, with DAO·05 one beat after the roster', () => {
    // ⭐ THE BOOT AS IT HAPPENS (report E, E-3). DAO·05's record rides the
    // semantics stream and validates a few milliseconds after the HUD's first
    // render — while the rails still wait for the galaxy — so it was never on
    // the roster and used to stand at full ink through the whole wait, the
    // ritual opening on 05.
    vi.useFakeTimers();
    resetBootSequenceForTest();
    for (const id of ['instrument', 'snapshot', 'decode', 'gl'] as const) completeBootPhase(id);
    const { container, rerender } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.hudBoot).toBe('waiting');
    rerender(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    expect(wrapper(container, 'dao').style.opacity).toBe(BOOT_GHOST);

    act(() => { completeBootPhase('first_light'); });
    const ids = ['chain', 'peers', 'cells', 'pulse', 'dao'];
    const lit = () => ids.filter((id) => wrapper(container, id).style.opacity === '1');
    expect(lit()).toEqual([]);
    // One module per beat, and the order the codes say.
    const order: string[] = [];
    for (let beat = 0; beat < ids.length; beat += 1) {
      const before = lit();
      tick(BOOT_BEAT_MS);
      order.push(...lit().filter((id) => !before.includes(id)));
      expect(lit()).toHaveLength(beat + 1);
    }
    expect(order).toEqual(['chain', 'peers', 'cells', 'pulse', 'dao']);
    expect(root.dataset.hudBoot).toBe('done');
  });

  it('closes the count for good: a late record after the last beat is news, and a dead slot is never added', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    // A record that never comes adds no beat: four modules, four beats.
    tick(4 * BOOT_BEAT_MS);
    expect(root.dataset.hudBoot).toBe('done');

    rerender(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    // The count is over: DAO·05 arrives lit, and nothing reopens the ritual.
    expect(wrapper(container, 'dao').style.opacity).toBe('1');
    expect(root.dataset.hudBoot).toBe('done');
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('done');
    expect(wrapper(container, 'dao').style.opacity).toBe('1');
  });

  it('keeps a dev instrument summoned mid-count out of the count, lit at once', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    tick(BOOT_BEAT_MS); // CKB·01
    // STAGE·07's switch was off when the session opened: it was never meant
    // to come up with the HUD, so it is not late — it is a reader's request.
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    expect(root.dataset.hudBoot).toBe('counting');
    expect(wrapper(container, 'stage').style.opacity).toBe('1');
    expect(wrapper(container, 'peers').style.opacity).toBe(BOOT_GHOST);
    // …and it adds no beat: the ritual still ends on its four.
    tick(3 * BOOT_BEAT_MS);
    expect(root.dataset.hudBoot).toBe('done');
  });

  it('lists every module it numbers, including the one it does not draw', () => {
    // SND·06 is the app-side Jukebox chip. It wears a module code precisely so
    // the closed chip reads as part of the instrument, and the registry's own
    // menu could not show it — a number in a costume (report E, E-11; D-14).
    const published: boolean[] = [];
    const { getByRole } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        onSoundVisibleChange={(visible) => published.push(visible)}
      />,
    );
    // It ships ON, so the first thing the app hears is `true` — and nothing
    // reads as DIVERGED out of the box.
    expect(published).toEqual([true]);

    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    const chip = getByRole('menuitemcheckbox', { name: 'JUKEBOX panel' });
    expect(chip.getAttribute('data-panel-control')).toBe('sound');
    expect(chip.textContent).toContain('SND·06');
    expect(chip.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(chip);
    expect(published).toEqual([true, false]);
    expect(getByRole('button', { name: 'Configure HUD panels, 4 of 7 visible' }))
      .not.toBeNull();
  });

  it('names the keys that do something, where the panels are', () => {
    // Escape, the backtick and the arrows were discoverable nowhere on screen
    // (report E, E-14). The menu is where a reader already comes to ask what
    // the instrument can do — and HOME is the fourth (T42, D-3).
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    expect(container.querySelector('[data-panel-menu-keys]')).toBeNull();
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    const keys = container.querySelector('[data-panel-menu-keys]');
    expect(keys?.textContent).toContain('KEYS');
    expect(keys?.textContent).toContain('ESC CLOSE');
    expect(keys?.textContent).toContain('` TWEAKS');
    expect(keys?.textContent).toContain('← → HOPS');
    expect(keys?.textContent).toContain('ESC CLOSE · H HOME · ` TWEAKS · ← → HOPS');
    // A legend, not a control: nothing in it is pressable.
    expect(keys?.querySelector('button')).toBeNull();
  });

  it('makes the tab a readout of the tip', () => {
    // `cknerv`, lowercase, written once and never updated — so a dashboard in
    // a background tab, which is most of what this is for, said nothing at all
    // (report E, E-13).
    const { rerender } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    expect(document.title).toBe(`CKNERV · #${chain.tip.toLocaleString('en-US')}`);
    rerender(
      <HudOverlay
        chain={{ ...chain, tip: 20_361_090 }}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
      />,
    );
    expect(document.title).toBe('CKNERV · #20,361,090');
  });

  it('keeps the hosted name and live tip together through updates and a return to local mode', () => {
    const props = { chain, peers, localNode, cellsStats };
    const { rerender } = render(<HudOverlay {...props} hostedName="小水獭 <CKB>" />);
    expect(document.title).toBe(`CKNERV · 小水獭 <CKB> · #${chain.tip.toLocaleString('en-US')}`);
    const advanced = { ...chain, tip: 20_361_090 };
    rerender(<HudOverlay {...props} chain={advanced} hostedName="小水獭 <CKB>" />);
    expect(document.title).toBe('CKNERV · 小水獭 <CKB> · #20,361,090');
    rerender(<HudOverlay {...props} chain={advanced} hostedName="Red Panda" />);
    expect(document.title).toBe('CKNERV · Red Panda · #20,361,090');
    rerender(<HudOverlay {...props} chain={advanced} />);
    expect(document.title).toBe('CKNERV · #20,361,090');
  });

  it('controls each main panel independently from the top-bar menu', () => {
    // A panel switched off fades on `flip` before it leaves the rail (C-5,
    // T27): each removal is read once that fade has run.
    vi.useFakeTimers();
    const gone = () => act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const menuToggle = getByRole('button', {
      name: 'Configure HUD panels, 5 of 7 visible',
    });

    fireEvent.click(menuToggle);
    fireEvent.click(getByRole('menuitemcheckbox', {
      name: 'COMMON KNOWLEDGE BASE panel',
    }));
    gone();

    expect(container.querySelector('[data-hud-panel="chain"]')).toBeNull();
    expect(container.querySelector('[data-hud-panel="pulse"]')).not.toBeNull();
    expect(container.querySelector('[data-hud-panel="cells"]')).not.toBeNull();
    expect(container.querySelector('[data-hud-panel="peers"]')).not.toBeNull();
    expect(container.querySelector('[data-hud-pulse-anchor]')).not.toBeNull();
    expect((container.querySelector('[data-hud-pulse-anchor]')
      ?.firstElementChild as HTMLElement).style.width)
      .toMatch(/340px.*58px/);
    expect(container.querySelector('[data-hud-chain-cluster]')).toBeNull();
    expect((container.querySelector('[data-hud-left-rail]') as HTMLElement).style.bottom).toBe('14px');
    expect(getByRole('button', {
      name: 'Configure HUD panels, 4 of 7 visible',
    })).not.toBeNull();

    fireEvent.click(getByRole('menuitemcheckbox', { name: 'CELL MESH panel' }));
    gone();
    expect(container.querySelector('[data-hud-panel="cells"]')).toBeNull();
    expect(container.querySelector('[data-hud-panel="peers"]')).not.toBeNull();
    expect(container.querySelector('.cknerv-mesh-rail')).not.toBeNull();

    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PULSE panel' }));
    gone();
    expect(container.querySelector('[data-hud-left-rail]')).toBeNull();
    expect(container.querySelector('[data-hud-panel="peers"]')).not.toBeNull();

    // The dev instruments start hidden and dock into the left cluster when
    // summoned — never onto the mesh rail, whose corner belongs to the
    // Jukebox chip.
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    expect(container.querySelector('[data-hud-panel="stage"]')).not.toBeNull();
    expect(container.querySelector('[data-hud-left-rail]')).not.toBeNull();
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'RENDER STATS panel' }));
    expect(container.querySelector('[data-hud-panel="render"]')).not.toBeNull();
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    gone();
    expect(container.querySelector('[data-hud-panel="stage"]')).toBeNull();
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'RENDER STATS panel' }));
    gone();
    expect(container.querySelector('[data-hud-left-rail]')).toBeNull();

    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
    gone();
    expect(container.querySelector('.cknerv-mesh-rail')).toBeNull();
    expect(container.querySelector('[data-panel-visibility-menu]')).not.toBeNull();
    expect(container.textContent).toContain('CKNERV');
  });

  it('hands the scene colony count to the stage instrument, not the peer mesh', () => {
    const { container, getByRole } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        colonyCount={277}
      />,
    );
    // PEER·02 is visible from the start and reports the network only.
    expect(container.querySelector('[data-hud-panel="peers"]')?.textContent)
      .not.toContain('inferred');

    fireEvent.click(getByRole('button', {
      name: 'Configure HUD panels, 5 of 7 visible',
    }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    expect(container.querySelector('[data-hud-panel="stage"]')?.textContent)
      .toContain('~277 nodes · inferred');
  });

  it('leaves per-peer telemetry to the cards and shows catch-up only off-tip', () => {
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const mesh = container.querySelector('[data-hud-panel="peers"]') as HTMLElement;
    expect(mesh.textContent).not.toContain('LOCAL NODE VIEW');
    expect(mesh.textContent).not.toContain('84ms');   // the one peer's RTT
    expect(mesh.textContent).not.toContain('0.201.0');
    expect(mesh.textContent).not.toContain('Syncing'); // tip === best known
    cleanup();

    const { container: behind } = render(
      <HudOverlay
        chain={{ ...chain, tip: chain.best_known_block - 400_000 }}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
      />,
    );
    expect((behind.querySelector('[data-hud-panel="peers"]') as HTMLElement).textContent)
      .toContain('97.5% of #16,204,887');
  });

  it('reads the crawler atlas as more rows of PEER·02, not a panel within it', () => {
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={{
          ...enrichmentSource,
          capabilities: ['dao_state', 'network_atlas'],
        }}
        networkAtlas={networkAtlas}
      />,
    );
    const mesh = container.querySelector('[data-hud-panel="peers"]') as HTMLElement;

    // The indexed rows sit in the same flow as the measured ones…
    expect(mesh.textContent).toContain('Head consensus');
    expect(mesh.textContent).toContain('NAMED BY THE NETWORK · 1,290 PEERS');
    expect(mesh.textContent).toContain('COUNTRIES · ALL 1,204 VERIFIED PEERS');
    // …under one panel title, with no second heading and no scope framing.
    expect(mesh.textContent).toContain('PEER MESH');
    expect(mesh.textContent).not.toContain('NETWORK ATLAS');
    expect(container.textContent).not.toContain('NETWORK ATLAS');
    expect(mesh.querySelectorAll('[data-scope-stage]')).toHaveLength(0);
    expect(mesh.querySelector('[data-network-detail-mode="indexed"]')).not.toBeNull();
  });

  it('places a validated DAO panel immediately to the right of CKB·01', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    tick(BOOT_SETTLED_MS);
    const cluster = container.querySelector('[data-hud-chain-cluster]') as HTMLElement;
    const stack = container.querySelector('[data-hud-bottom-stack]') as HTMLElement;
    const daoPanel = stack.querySelector('[data-hud-panel="dao"]') as HTMLElement;
    const pulseAnchor = stack.querySelector('[data-hud-pulse-anchor]') as HTMLElement;

    // DAO·05 belongs to the bottom stack, directly over ECG·04 — the cluster
    // row beside CKB·01 is reserved for the opt-in dev instruments.
    expect(cluster.querySelector('[data-hud-panel="dao"]')).toBeNull();
    expect(stack.style.marginTop).toBe('auto');
    expect(stack.children[0]).toBe(daoPanel);
    expect(stack.children[1]).toBe(pulseAnchor);
    expect(daoPanel.style.pointerEvents).toBe('');
    expect(daoPanel.hasAttribute('data-hud-pane')).toBe(true);
    expect(cluster.textContent).not.toContain('NERVOS DAO');
    expect(daoPanel.textContent).toContain('NERVOS DAO');
    expect(daoPanel.textContent).toContain('DAO·05');
    expect((pulseAnchor.firstElementChild as HTMLElement).style.width)
      .toMatch(/340px.*58px/);

    fireEvent.click(getByRole('button', {
      name: 'Configure HUD panels, 6 of 8 visible',
    }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'NERVOS DAO panel' }));
    // It fades on `flip` before it leaves the rail (C-5, T27).
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('[data-hud-panel="dao"]')).toBeNull();
    expect(container.querySelector('[data-hud-panel="chain"]')).not.toBeNull();
  });

  it('keeps CKB·01’s head on a short rail, and lets the bottom stack give way', () => {
    // 900 × 520: a short desktop window with the rails collapsed. jsdom lays
    // nothing out, so the rule is read where it is written — the styles the
    // rail's column flexes by. Live on a phone on its side (852 × 393) the
    // stack was `0 0 auto`: CKB·01 got zero height and PULSE ran 37 px past
    // the rail's floor.
    viewport(900);
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
    tick(BOOT_SETTLED_MS);
    const cluster = container.querySelector('[data-hud-chain-cluster]') as HTMLElement;
    const stack = container.querySelector('[data-hud-bottom-stack]') as HTMLElement;
    const dao = stack.querySelector('[data-hud-panel="dao"]') as HTMLElement;
    const pulse = stack.querySelector('[data-hud-pulse-anchor]') as HTMLElement;

    // The stack still stands on the floor, and now it can give way…
    expect(stack.style.marginTop).toBe('auto');
    expect(stack.style.flex).toBe('0 1 auto');
    expect(stack.style.minHeight).toBe('0');
    // …by its DAO pane, which scrolls; the strip chart under it does not.
    expect(dao.style.flex).toBe('0 1 auto');
    expect(dao.style.minHeight).toBe('0');
    expect((dao.querySelector('[data-hud-pane-scroller]') as HTMLElement).style.overflowY).toBe('auto');
    expect(pulse.style.flex).toBe('0 0 auto');
    // …and the cluster never gives up CKB·01's head: two title lines at the
    // folded measure.
    expect(chainPanelHeadPx(true)).toBe(87);
    expect(cluster.style.minHeight).toBe(`${chainPanelHeadPx(true)}px`);
    expect(cluster.style.flex).toBe('1 1 auto');

    // The head is what the panel renders: its padding, its title's margin and
    // the tip row are the numbers the head is summed from.
    const panel = container.querySelector('[data-hud-panel="chain"] [data-hud-occlusion="true"]') as HTMLElement;
    expect(panel.style.padding).toBe('13px 15px');
    expect((panel.querySelector(':scope > div') as HTMLElement).style.marginBottom).toBe('11px');
    expect((panel.querySelector('[data-hud-stat-lift="hero"]') as HTMLElement).style.height).toBe('25px');
  });

  it('keeps one title line of head at the full measure', () => {
    viewport(1600);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const cluster = container.querySelector('[data-hud-chain-cluster]') as HTMLElement;
    expect(chainPanelHeadPx(false)).toBe(68);
    expect(cluster.style.minHeight).toBe(`${chainPanelHeadPx(false)}px`);
  });

  it('uses a two-row top bar and offsets both panel rails on narrow screens', () => {
    // An iPad in portrait: under 1,100 the rails narrow, and under the strip's
    // estimate the row folds — and it should, because the row wants 760 + 24
    // and this page has 768. (A 10.2" landscape page — 1,024 — used to stand
    // here, and does not any more: the row lost 279 px when `STAGE CELLS` went
    // behind the quality rail, and one row now fits a page that could not hold
    // it before.)
    viewport(768);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const status = container.querySelector('.cknerv-status-strip') as HTMLElement;
    const leftRail = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;

    expect(status.dataset.statusLayout).toBe('compact');
    expect(status.style.height).toBe('64px');
    expect(container.querySelector('[data-status-controls]')).not.toBeNull();
    expect(leftRail.style.top).toBe('76px');
    expect(meshRail.style.top).toBe('76px');
    expect(meshRail.style.maxHeight).toBe(viewportMinusSafeArea('height', 90));
  });

  it('keeps one row on an 11-inch iPad', () => {
    // 1,180 CSS px in landscape (the Air; the Pro 11" is 1,194 and the mini
    // 1,133). All three were folded by the flat `1280px` query with a hundred
    // pixels of spacer to spare, which is the bug this rule exists to end.
    viewport(1180);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const status = container.querySelector('.cknerv-status-strip') as HTMLElement;
    const leftRail = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;

    expect(status.dataset.statusLayout).toBe('wide');
    expect(status.style.height).toBe('36px');
    // `contentTop`, and the arithmetic rather than a number: the bar, plus the
    // 12 px every rail clears when nothing has the top slot.
    expect(leftRail.style.top).toBe(`${36 + 12}px`);
    expect(meshRail.style.top).toBe(`${36 + 12}px`);
  });

  it('renders the probe right after the strip, hidden and always one row', () => {
    // The page folds, and the probe does not: it is measuring the row the
    // strip would go back to, which is the whole reason a folded bar can
    // unfold when a chip leaves.
    viewport(768);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const status = container.querySelector('.cknerv-status-strip') as HTMLElement;
    const probe = container.querySelector('[data-status-probe]') as HTMLElement;

    expect(probe).not.toBeNull();
    expect(status.dataset.statusLayout).toBe('compact');
    expect(probe.dataset.statusLayout).toBe('wide');
    expect(status.nextElementSibling).toBe(probe);
    expect(probe.style.visibility).toBe('hidden');
    expect(probe.style.width).toBe('max-content');
    expect(probe.style.pointerEvents).toBe('none');
    expect(probe.getAttribute('role')).toBeNull();
    // One landmark and one strip: every selector on the page still lands on
    // the box a reader can see.
    expect(container.querySelectorAll('[role="navigation"]')).toHaveLength(1);
    expect(container.querySelectorAll('.cknerv-status-strip')).toHaveLength(1);
  });

  it('folds on the measurement, and the estimate only until there is one', () => {
    // D-6, both ways round. The page is 768 px so the estimate says fold —
    // and on this content the row wants 700, which fits with room to spare.
    // The measurement outranks the guess, on the first commit.
    viewport(768);
    // ⚠️ `test-setup.ts` polyfills a no-op `ResizeObserver` for r3f, so the
    // hook would take its observer branch and never hear the change below.
    // Taking it away puts the hook on the window's own `resize` — the
    // fallback path, and the only one a test can fire.
    vi.stubGlobal('ResizeObserver', undefined);
    stubStripBoxes(700, 768);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const status = () => container.querySelector('.cknerv-status-strip') as HTMLElement;

    expect(status().dataset.statusLayout).toBe('wide');
    expect(status().style.height).toBe('36px');

    // …and then the row grows into the content it was measured without — a
    // reader opening `STAGE CELLS` takes the row to 1,039, and that plus 24 of
    // slack is more than 768 — and the same page folds.
    stripWant = 1039;
    act(() => { window.dispatchEvent(new Event('resize')); });

    expect(status().dataset.statusLayout).toBe('compact');
    expect(status().style.height).toBe('64px');
  });

  it('marks frozen browser data without changing nominal chain telemetry', () => {
    const now = Date.now();
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        streamHealth={{
          chain: {
            phase: 'live',
            attempt: 0,
            lastMessageAtMs: now - 1_000,
            reason: null,
          },
          cells: {
            phase: 'stale',
            attempt: 2,
            lastMessageAtMs: now - 17_000,
            reason: 'heartbeat_timeout',
          },
        }}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.streamPhase).toBe('stale');
    expect(container.querySelector('[data-stream-stale-frame]')).not.toBeNull();
    expect(container.querySelector('[data-stream-chip]')).toBeNull();
    expect(container.textContent).toContain('DATA FROZEN');
    // The bar's controls are still up while the data plane is frozen. It used
    // to be `STAGE CELLS` that stood for them here; the cap control is behind
    // the quality rail now (`stageCellsDisclosure.ts`) and this page has not
    // opened it, so the rail itself is the reading.
    expect(container.textContent).toContain('QUALITY');
    expect(container.querySelector('[data-status-indicator]')).toBeNull();
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;
    // The health band is standing and the rail is exactly where it sits with a
    // quiet slot: a band is chrome over the stage and claims no room from an
    // instrument. `everything below the top slot…` below is the whole rule.
    expect(meshRail.style.top).toBe('48px');
    expect(meshRail.style.bottom).toBe('');
  });

  it('places stream interruption UI below the two-row narrow top bar', () => {
    // A page that is BOTH, which is the arrangement this test is about: the
    // banner under a folded bar, with narrowed rails under that. 1,100 is the
    // last width the rails narrow at, and 768 is under both that and the
    // strip's fold estimate — asserted rather than assumed, because the day
    // those two thresholds cross is the day this test stops testing what it
    // says.
    const width = 768;
    expect(width).toBeLessThanOrEqual(STATUS_STRIP_FOLD_ESTIMATE_MAX_WIDTH_PX);
    viewport(width);
    const now = Date.now();
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        streamHealth={{
          chain: {
            phase: 'live',
            attempt: 0,
            lastMessageAtMs: now - 1_000,
            reason: null,
          },
          cells: {
            phase: 'stale',
            attempt: 2,
            lastMessageAtMs: now - 17_000,
            reason: 'heartbeat_timeout',
          },
        }}
      />,
    );
    const banner = container.querySelector('[data-stream-health-banner]') as HTMLElement;
    const leftRail = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const meshRail = container.querySelector('.cknerv-mesh-rail') as HTMLElement;

    // The banner stands on the folded bar's own bottom edge, and the rails
    // stand 12px under that bar — not under the banner. The band overlays
    // them; it does not push them.
    expect(banner.style.top).toBe('64px');
    expect(leftRail.style.top).toBe('76px');
    expect(meshRail.style.top).toBe('76px');
    expect(meshRail.style.maxHeight).toBe(viewportMinusSafeArea('height', 90));
  });

  it('keeps every scene-tethered detail out of the fixed HUD', () => {
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
      />,
    );
    const meshRail = container.querySelector('.cknerv-mesh-rail')!;

    // Summaries only: the rail names the meshes, never a single entity.
    expect(meshRail.textContent).toContain('CELL MESH');
    expect(meshRail.textContent).toContain('PEER MESH');
    expect(meshRail.textContent).not.toContain('CONSENSUS MEMORY');
    expect(meshRail.querySelector('[data-node-probe-card]')).toBeNull();
    expect(meshRail.querySelector('[data-peer-probe-card]')).toBeNull();
    expect(container.querySelector('[data-cell-inspection-overlay]')).toBeNull();
  });

  it('keeps the narrow Cell zone summary-only', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 1100px'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
      />,
    );
    const rail = container.querySelector('.cknerv-mesh-rail [data-hud-pane-scroller]')!;
    const zones = Array.from(rail.children) as HTMLElement[];

    // No zone wrapper survives the detail cards: the summary IS the rail child.
    // And the rail reads 02 then 03, top-down — see the count-off test below.
    expect(zones.map((zone) => zone.dataset.hudPanel)).toEqual(['peers', 'cells']);
    expect(zones[1].textContent).toContain('CELL MESH');
  });

  it('does not raise CAUTION when blocks merely run slower than the 8S target', () => {
    // R2: a uniformly slower-but-steady cadence is the chain's own rhythm, not an alarm.
    const steadySlow: ChainEntry = { ...chain, recent_block_intervals_ms: Array.from({ length: 60 }, () => 12000), last_block_ts_ms: Date.now() };
    const { container } = render(<HudOverlay chain={steadySlow} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect(container.textContent).not.toContain('CAUTION');
  });

  it('raises CAUTION when the recent window slows well past the chain\'s own baseline', () => {
    // 40 blocks at 8s establish the baseline; the last 20 at 14s are a genuine regime shift.
    const regimeShift: ChainEntry = {
      ...chain,
      recent_block_intervals_ms: [...Array.from({ length: 40 }, () => 8000), ...Array.from({ length: 20 }, () => 14000)],
      last_block_ts_ms: Date.now(),
    };
    const { container } = render(<HudOverlay chain={regimeShift} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect(container.textContent).toContain('CAUTION');
  });

  it('threads the build version into the status strip', () => {
    const { container } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        build={{ version: '1.0.1@61922ba', href: 'https://github.com/janx/cknerv/commit/61922ba' }}
      />,
    );
    const build = container.querySelector('[data-build-chip]');
    expect(build?.getAttribute('aria-label')).toBe('1.0.1@61922ba');
    expect(build?.textContent).toBe('BUILD1.0.1@61922ba');
  });

  it('passes product-owned actions through the shared top bar slot', () => {
    const { getByRole } = render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        topBarActions={<button type="button">JUKEBOX</button>}
      />,
    );

    expect(getByRole('button', { name: 'JUKEBOX' })).not.toBeNull();
  });
});

// ——— The top slot, while the page is still coming up ————————————
//
// One tenant at a time. The stream banner and the replay plate both report
// backend conditions the boot sequence already carries as lines of its own
// (`data_plane`, `seeding`), and the arrangement measured before this suite
// existed had the slot shouting CONNECTING over a galaxy that had finished
// rendering half a second earlier.

/** The page's boot record left where it starts: running, nothing finished. */
const midBoot = () => { resetBootSequenceForTest(); };

/** Neither socket is open yet — the state the old slot spent the whole boot in. */
const connectingStreams: StreamHealthChannels = {
  chain: { phase: 'connecting', attempt: 0, lastMessageAtMs: null, reason: null },
  cells: { phase: 'connecting', attempt: 0, lastMessageAtMs: null, reason: null },
};

/** Long enough past the linger that the readout has certainly stood down. */
const BOOT_LINGER_SETTLED_MS = 1_000;

describe('HudOverlay — the boot readout owns the top slot', () => {
  beforeEach(midBoot);

  const booting = (extra: Record<string, unknown> = {}) => render(
    <HudOverlay
      chain={chain}
      peers={peers}
      localNode={localNode}
      cellsStats={cellsStats}
      streamHealth={connectingStreams}
      backfill={{ done: 1234, total: 65_829, phase: 'boot' }}
      {...extra}
    />,
  );

  it('speaks with one voice while the instrument is coming up', () => {
    const { container } = booting();

    const banner = container.querySelector('[data-boot-banner]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.style.top).toBe('36px');
    expect(banner.textContent).toContain('STAGE POWER-ON');
    expect(banner.textContent).toContain('INSTRUMENT');
    expect(banner.textContent).toContain('FIRST LIGHT');
    // …and the other two tenants hold, backfill prop and all.
    expect(container.querySelector('[data-stream-health-banner]')).toBeNull();
    expect(container.querySelector('[data-replay-phase]')).toBeNull();
    expect(container.textContent).not.toContain('CONNECTING DATA PLANE');
    expect(container.textContent).not.toContain('SEEDING CONSENSUS CELLS');
  });

  it('folds the server replay in as its own line, with its own count', () => {
    act(() => {
      beginBootPhase('snapshot');
      const attempt = beginBootRequest('cells', 'cells-binary', 1);
      reportBootRequestResponse('cells', attempt, 2, 4_600_000);
      reportBootRequestProgress('cells', attempt, 3, 2_852_000);
    });
    const { container } = booting();
    expect(getBootSequence().requests?.at(-1)).toMatchObject({
      receivedBytes: 2_852_000,
      totalBytes: 4_600_000,
    });

    expect((container.querySelector('[data-boot-phase="snapshot"]') as HTMLElement)
      .textContent).toBe('SNAPSHOT 62%');
  });

  it('hands the slot back once the sequence finishes and its linger runs out', () => {
    vi.useFakeTimers();
    const { container } = booting();

    act(() => { finishBootRecord(); });
    // The whole trail lit is the one frame in which the wait is legible; the
    // slot is still the sequence's.
    expect(container.querySelector('[data-boot-banner]')).not.toBeNull();
    expect(container.querySelector('[data-stream-health-banner]')).toBeNull();

    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
    // The band leaves on the exit's rung before the slot changes hands (C-6).
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('[data-boot-banner]')).toBeNull();
    expect(container.querySelector('[data-stream-health-banner]')).not.toBeNull();
    expect(container.textContent).toContain('CONNECTING DATA PLANE');
    expect(container.querySelector('[data-replay-phase="boot"]')).not.toBeNull();
  });

  it('drops the linger when motion has been asked to stop', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.useFakeTimers();
    const { container } = booting();
    expect(container.querySelector('[data-boot-banner]')).not.toBeNull();

    act(() => { finishBootRecord(); });
    // No held frame at all: the sequence is over, so it goes — on the exit's
    // fade, which reduced motion keeps (a DOM surface may fade, C-6).
    expect(container.querySelector('[data-boot-banner]')?.getAttribute('data-presence')).toBe('leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('[data-boot-banner]')).toBeNull();
    expect(container.querySelector('[data-stream-health-banner]')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
    expect(container.querySelector('[data-boot-banner]')).toBeNull();
  });

  it('keeps a failed boot in the slot, and keeps the other two out of it', () => {
    vi.useFakeTimers();
    const { container } = booting();

    act(() => {
      failBootPhase('gl', 'context lost');
      finishBootRecord();
    });
    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });

    // A record carrying a fault never completes, so the band never stands
    // down. Deliberate: a boot that died is the louder fault, and two banners
    // arguing about which emergency is the emergency teaches a reader to
    // ignore both.
    expect(container.querySelector('[data-boot-banner]')).not.toBeNull();
    expect(container.textContent).toContain('GL FAULT — context lost');
    expect(container.querySelector('[data-stream-health-banner]')).toBeNull();
    expect(container.querySelector('[data-replay-phase]')).toBeNull();
  });

  it('shifts the alert bar by one band, never by two', () => {
    // A genuine at-tip stall: blocks stopped while the node is caught up.
    const stalled: ChainEntry = {
      ...chain,
      recent_block_intervals_ms: Array.from({ length: 60 }, () => 8000),
      last_block_ts_ms: Date.now() - 600_000,
    };
    const warningBar = (root: HTMLElement) => root
      .querySelector('[data-warning-trigger]')!
      .parentElement as HTMLElement;

    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay
        chain={stalled}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        streamHealth={connectingStreams}
      />,
    );
    // The stream is interrupted too — it always is during boot — and the two
    // must not each claim their 30px, because only one band is on screen.
    expect(container.querySelector('[data-boot-banner]')).not.toBeNull();
    expect(warningBar(container).style.top).toBe('66px');

    act(() => { finishBootRecord(); });
    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
    // The band leaves on the exit's rung before the slot changes hands (C-6).
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    // Handed back: the stream banner is the tenant now, at the same offset.
    expect(container.querySelector('[data-stream-health-banner]')).not.toBeNull();
    expect(warningBar(container).style.top).toBe('66px');
  });

  it('gives a narrow top bar the one line it has room for', () => {
    viewport(STATUS_STRIP_FOLD_ESTIMATE_MAX_WIDTH_PX);
    const { container } = booting();
    const banner = container.querySelector('[data-boot-banner]') as HTMLElement;

    expect(banner.dataset.bootDense).toBe('true');
    expect(banner.querySelectorAll('[data-boot-phase]')).toHaveLength(1);
    expect(banner.textContent).toContain('STAGE POWER-ON');
    expect(banner.textContent).toContain('INSTRUMENT');
    expect(banner.textContent).not.toContain('FIRST LIGHT');
  });

  it('gives the phone bar its one line whatever the row measures', () => {
    // The phone layout is not a fit question (D-4): the phone's bar is a
    // design for a touch screen, and the band under it is dense because the
    // bar is the phone's — not because something was measured. So boxes that
    // say the row FITS this 560 px page must not undo it, which is the whole
    // job of the phone class's `phone ||` in front of the measurement.
    viewport(560);
    vi.stubGlobal('ResizeObserver', undefined);
    stubStripBoxes(400, 560);
    const { container } = booting();
    const status = container.querySelector('.cknerv-status-strip') as HTMLElement;
    const banner = container.querySelector('[data-boot-banner]') as HTMLElement;

    expect(status.dataset.statusLayout).toBe('phone');
    expect(banner.dataset.bootDense).toBe('true');
    expect(banner.querySelectorAll('[data-boot-phase]')).toHaveLength(1);
  });

  it('keeps a line in the narrow band for the whole held frame', () => {
    // Dense × linger, the crossing neither suite made — which is exactly why
    // this shipped. The linger exists because the whole trail lit is the only
    // frame in which a visitor can read what happened while they waited; the
    // dense selector asked for the leftmost UNFINISHED line, and during the
    // linger there is no such thing. So on every viewport narrow enough to
    // fold the bar the held frame was `◇ STAGE POWER-ON` and an empty trail,
    // for all 700ms of it, and then the band left. The linger bought a blank.
    viewport(STATUS_STRIP_FOLD_ESTIMATE_MAX_WIDTH_PX);
    vi.useFakeTimers();
    const { container } = booting();

    act(() => { finishBootRecord(); });
    const banner = container.querySelector('[data-boot-banner]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.dataset.bootDense).toBe('true');

    // The band still says something, and what it says is the line the run
    // ended on — lit, because it finished.
    const trail = banner.querySelectorAll('[data-boot-phase]');
    expect(trail).toHaveLength(1);
    expect(trail[0].textContent).toBe('DATA PLANE');
    expect((trail[0] as HTMLElement).dataset.state).toBe('done');

    // …and it is still a linger, not a band that forgot to leave.
    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
    // The band leaves on the exit's rung before the slot changes hands (C-6).
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('[data-boot-banner]')).toBeNull();
  });

  it('leaves the settled HUD exactly as it was', () => {
    // The other side of the handover, asserted here rather than trusted: a HUD
    // mounting after the record closed shows no band and holds nothing back.
    finishBootRecord();
    vi.useFakeTimers();
    const { container } = booting();

    expect(container.querySelector('[data-boot-banner]')).toBeNull();
    expect(container.querySelector('[data-stream-health-banner]')).not.toBeNull();
    expect(container.querySelector('[data-replay-phase="boot"]')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
    expect(container.querySelector('[data-boot-banner]')).toBeNull();
  });
});

// ——— The boot readout's second chapter: the stage composing —————
//
// A freshly started server announces its dashboard before its composition is
// back, so the page it auto-opens boots against a placeholder world and the
// Cells, edges and bridges that arrive afterwards would sprout with nothing on
// screen naming them. The record itself must not be held for that; the band
// changes chapter instead (`boot/stageCompose.ts` decides, and the chapter is
// a tenant of the same slot rather than a plate under it).

import type { CellPopulationFieldModel } from '../../../src/derives/cellPopulationField.derive';
import { STAGE_COMPOSE_SETTLE_MS } from '../../../src/boot/stageCompose';

const populationModel = (
  stagedLive: number,
  stageBudget: number | null,
  composition: { curated?: number; composed?: boolean; stampMs?: number } = {},
): CellPopulationFieldModel => {
  const curated = composition.curated ?? 0;
  return {
    renderedLive: stagedLive,
    renderedRetainedLive: stagedLive - curated,
    renderedResidentLive: curated,
    stagedLive,
    stagedRetainedLive: stagedLive - curated,
    stagedResidentLive: curated,
    stagedClasses: { dao: 0, typedNonDao: 0, plain: stagedLive },
    stagedCurated: composition.composed ?? true,
    stageComposedAtMs: composition.stampMs ?? 1,
    clamped: false,
    stageBudget,
    retainedLive: stagedLive,
    retainedScope: 'full_retained',
    observedLive: stagedLive,
    chainCensus: null,
    censusAgeBlocks: null,
    censusStale: false,
    scope: 'retained',
    ratio: 1,
    gain: 0.4,
  };
};

const composingBand = (root: HTMLElement) =>
  root.querySelector('[data-stage-composing-banner]') as HTMLElement | null;

describe('HudOverlay — the stage composing chapter', () => {
  const settled = (extra: Record<string, unknown> = {}) => render(
    <HudOverlay
      chain={chain}
      peers={peers}
      localNode={localNode}
      cellsStats={cellsStats}
      {...extra}
    />,
  );

  it('asks nothing of a stage that has not arrived', () => {
    // The watch cannot leave `idle` without a count — a number that has not
    // come is not evidence of anything — so a page that never gets a model
    // (a Lab, a HUD harness, a snapshot that failed) was asking once a second
    // for its whole life to be told nothing again.
    vi.useFakeTimers();
    stageSamples.count = 0;
    settled();
    const before = stageSamples.count;
    expect(before, 'the mount takes its own sample').toBeGreaterThan(0);

    act(() => { vi.advanceTimersByTime(5_000); });

    expect(stageSamples.count, 'the sampler ticked with nothing to sample')
      .toBe(before);
  });

  it('keeps asking while a stage is still filling', () => {
    // The other side of the same rule: the settle resolve needs time to pass,
    // not props to change, so a watch that is watching keeps its second.
    vi.useFakeTimers();
    stageSamples.count = 0;
    settled({ cellPopulation: populationModel(9_298, 12_000) });
    const before = stageSamples.count;

    act(() => { vi.advanceTimersByTime(5_000); });

    expect(stageSamples.count).toBe(before + 5);
  });

  it('discloses a still-filling stage once the record has stood down', () => {
    const { container } = settled({
      cellPopulation: populationModel(9_298, 12_000),
    });
    const band = composingBand(container);
    expect(band).not.toBeNull();
    expect(band?.textContent).toContain('STAGE COMPOSING');
    expect(band?.textContent).toContain('STAGED 9,298 / 12,000');
    // Filling is the one movement with an honest denominator, so it is the one
    // that draws the edge.
    expect(band?.querySelector('[data-top-band-fill]')).not.toBeNull();
  });

  it('speaks for a stage that is full but still uncomposed', () => {
    const { container } = settled({
      cellPopulation: populationModel(12_000, 12_000, { composed: false }),
    });
    const band = composingBand(container);
    expect(band).not.toBeNull();
    expect(band?.textContent).toContain('AWAITING COMPOSITION');
    // …and draws no bar for it: every seat is taken and none of them is the
    // one the composition means to put there.
    expect(band?.querySelector('[data-top-band-fill]')).toBeNull();
  });

  it('never renders for a stage that booted full and composed — the refresh case', () => {
    const { container } = settled({
      cellPopulation: populationModel(12_000, 12_000, { curated: 9_000 }),
    });
    expect(composingBand(container)).toBeNull();
  });

  it('never renders without a display plane', () => {
    const { container } = settled({
      cellPopulation: populationModel(9_298, null),
    });
    expect(composingBand(container)).toBeNull();
  });

  it('holds while the boot readout still owns the slot', () => {
    resetBootSequenceForTest();
    const { container } = settled({
      cellPopulation: populationModel(9_298, 12_000),
    });
    expect(container.querySelector('[data-boot-banner]')).not.toBeNull();
    expect(composingBand(container)).toBeNull();
  });

  it('yields the slot to a stream fault', () => {
    const { container } = settled({
      cellPopulation: populationModel(9_298, 12_000),
      streamHealth: connectingStreams,
    });
    expect(container.querySelector('[data-stream-health-banner]')).not.toBeNull();
    expect(composingBand(container)).toBeNull();
  });

  it('yields the slot to the replay plate', () => {
    const { container } = settled({
      cellPopulation: populationModel(9_298, 12_000),
      backfill: { done: 1234, total: 65_829, phase: 'boot' },
    });
    expect(container.querySelector('[data-replay-phase="boot"]')).not.toBeNull();
    expect(composingBand(container)).toBeNull();
  });

  it('stays through the composition it exists to narrate, then leaves for good', () => {
    vi.useFakeTimers();
    const props = {
      chain, peers, localNode, cellsStats,
      cellPopulation: populationModel(11_488, 12_000, { composed: false }),
    };
    const { container, rerender } = render(<HudOverlay {...props} />);
    expect(composingBand(container)).not.toBeNull();

    // The seat count reaching the budget is where the old readout resolved —
    // measured, its last frame was a full bar drawn at the instant the
    // composition began. It is a movement, not an ending.
    rerender(<HudOverlay {...props} cellPopulation={
      populationModel(12_000, 12_000, { curated: 9_008, stampMs: 2 })
    } />);
    expect(composingBand(container)?.textContent).toContain('CURATED 9,008');

    // Top-up rounds keep swapping fill for curated members. Each one re-arms
    // the settle clock, so a gap shorter than it cannot end the chapter.
    act(() => { vi.advanceTimersByTime(STAGE_COMPOSE_SETTLE_MS - 1_000); });
    rerender(<HudOverlay {...props} cellPopulation={
      populationModel(12_000, 12_000, { curated: 10_169, stampMs: 2 })
    } />);
    act(() => { vi.advanceTimersByTime(STAGE_COMPOSE_SETTLE_MS - 1_000); });
    expect(composingBand(container)?.textContent).toContain('CURATED 10,169');

    // Nothing moves for a settle window: the world on screen IS the world.
    act(() => { vi.advanceTimersByTime(STAGE_COMPOSE_SETTLE_MS); });
    // The band leaves on the exit's rung before the slot changes hands (C-6).
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(composingBand(container)).toBeNull();

    // …and a later per-block dip is churn, not composing: the watch is
    // terminal for the session.
    rerender(<HudOverlay {...props} cellPopulation={
      populationModel(9_000, 12_000, { curated: 8_000, stampMs: 3 })
    } />);
    expect(composingBand(container)).toBeNull();
    vi.useRealTimers();
  });
});


// ——— The alarm is a band too ——————————————————————————————————————
//
// The top slot stacks. A banner (boot or stream) takes 30px, the alarm takes
// its own 34 under it, and the rails start below the stack. The alarm knew to
// sit under a banner from the day it was written; nothing knew to sit under
// the ALARM. So on every reorg and every at-tip stall — banner up or banner
// down, it made no difference — the rails started 22px INSIDE the band, and
// the CKB·01 and PULSE panels printed their top brackets and the first third
// of their headers over it. The rails are DOM-later so they win the paint, and
// their translucent ground let the flash strobe through them.
//
// What regressed is arithmetic, so arithmetic is what this pins. The bands are
// measured off the DOM they actually rendered rather than recomputed from
// numbers copied over here — recomputing the number somewhere else is the
// whole of the bug — and the clearance under the stack has to come out the
// same in every state the slot can be in.

import { STATUS_STRIP_HEIGHTS } from '../../../src/components/hud/StatusStrip';
import { WARNING_BAR_HEIGHT } from '../../../src/components/hud/WarningBar';

/** A pixel length written by a style prop, as a number. */
const px = (value: string): number => Number.parseFloat(value);

/** The gap the rails hold under whatever is standing in the slot, and the
 *  narrower one the floating plates hold. Two numbers because they are two
 *  kinds of surface; one number each because a clearance that changes with
 *  the tenant is the same drift wearing a different hat. */
const RAIL_CLEARANCE_PX = 12;
const PLATE_CLEARANCE_PX = 10;

/** A chain stalled at tip: caught up, and no block for ten minutes. The alarm
 *  this raises is `danger / stalled` — a real one, from the real derive, so
 *  the suite cannot pass by describing an alarm nobody would ever see. */
const stalled = (): ChainEntry => ({
  ...chain,
  recent_block_intervals_ms: Array.from({ length: 60 }, () => 8000),
  last_block_ts_ms: Date.now() - 600_000,
});

const alarmBand = (root: HTMLElement): HTMLElement | null =>
  (root.querySelector('[data-warning-trigger]')?.parentElement as HTMLElement) ?? null;

/** The bottom edge of the lowest band standing in the top slot, taken from
 *  what rendered: each band's own `top` plus its own `height`. Falls back to
 *  the status strip when the slot is empty, because the strip is then the
 *  ceiling everything hangs from. */
const slotBottom = (root: HTMLElement): number => [
  root.querySelector('[data-boot-banner]'),
  root.querySelector('[data-stream-health-banner]'),
  alarmBand(root),
].reduce(
  (bottom, band) => (band === null
    ? bottom
    : Math.max(bottom, px((band as HTMLElement).style.top) + px((band as HTMLElement).style.height))),
  STATUS_STRIP_HEIGHTS.wide as number,
);

/** …and the bottom edge of what an INSTRUMENT clears, which is a shorter list:
 *  the alarm, or the status strip when no alarm is standing.
 *
 *  The bands are deliberately not in this reduction. A band is chrome over the
 *  stage — it paints so that it can pass over the top of a rail and land as
 *  nothing (`TopBand.tsx`) — and a rail that moved for one would be handing a
 *  reader's own numbers back to them 30px higher at the moment the boot record
 *  stops speaking. The alarm is the exception and stays one, because a raised
 *  alarm is news rather than chrome, and news is not something to look behind. */
const claimedBottom = (root: HTMLElement): number => {
  const alarm = alarmBand(root);
  return alarm === null
    ? (STATUS_STRIP_HEIGHTS.wide as number)
    : px(alarm.style.top) + px(alarm.style.height);
};

const SLOT_LAYOUTS = [
  { name: 'a quiet slot', boot: false, streams: false, alarm: false },
  { name: 'an alarm standing alone', boot: false, streams: false, alarm: true },
  { name: 'the boot readout alone', boot: true, streams: false, alarm: false },
  { name: 'the boot readout over an alarm', boot: true, streams: false, alarm: true },
  { name: 'a stream fault over an alarm', boot: false, streams: true, alarm: true },
] as const;

describe('HudOverlay — everything below the top slot clears what claims room', () => {
  const mount = (layout: { boot: boolean; streams: boolean; alarm: boolean }) => {
    vi.useFakeTimers();
    if (layout.boot) resetBootSequenceForTest();
    return render(
      <HudOverlay
        chain={layout.alarm ? stalled() : chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        streamHealth={layout.streams ? connectingStreams : undefined}
      />,
    );
  };

  it.each(SLOT_LAYOUTS)('holds one clearance under $name', (layout) => {
    const { container } = mount(layout);

    // The states are real, not asserted into being: check the slot actually
    // contains what the row claims before measuring anything about it.
    expect(Boolean(container.querySelector('[data-boot-banner]'))).toBe(layout.boot);
    expect(Boolean(container.querySelector('[data-stream-health-banner]')))
      .toBe(layout.streams && !layout.boot);
    expect(Boolean(alarmBand(container))).toBe(layout.alarm);

    const left = container.querySelector('[data-hud-left-rail]') as HTMLElement;
    const mesh = container.querySelector('.cknerv-mesh-rail') as HTMLElement;
    expect(px(left.style.top)).toBe(claimedBottom(container) + RAIL_CLEARANCE_PX);
    expect(px(mesh.style.top)).toBe(px(left.style.top));
  });

  it('costs the rails nothing to speak, and really is over them when it does', () => {
    // The point of the whole arrangement, in the two halves it has to have.
    //
    // FIRST: the rails do not move. Both sides of the handover measured off one
    // mount each — a page with the boot record standing and a page with a quiet
    // slot — because the jump this replaces was worth 30px of every number in
    // the HUD, arriving at whatever second the composing chapter happened to
    // settle on (`boot/stageCompose.ts`: a settle clock every convergence burst
    // re-arms, so a warm start holds the band the better part of a minute).
    const railTop = (root: HTMLElement) =>
      px((root.querySelector('[data-hud-left-rail]') as HTMLElement).style.top);

    // Quiet first and read to the end, because the boot record is a STORE:
    // `beforeEach` leaves it finished, `mount` rewinds it for a row that asked
    // for a record, and the rewind notifies every listener — so a quiet tree
    // still mounted when the second mount rewinds grows a banner of its own and
    // stops being the control.
    const quiet = mount({ boot: false, streams: false, alarm: false });
    expect(quiet.container.querySelector('[data-boot-banner]')).toBeNull();
    const quietTop = railTop(quiet.container);
    quiet.unmount();

    const speaking = mount({ boot: true, streams: false, alarm: false });
    expect(speaking.container.querySelector('[data-boot-banner]')).not.toBeNull();
    expect(railTop(speaking.container)).toBe(quietTop);

    // SECOND: and it is a real overlay rather than a band that happens to fit,
    // which is the fact `TopBand` pays for — its rule goes out and its wash
    // feathers before either reaches a rail. If this ever stops overlapping,
    // that paint is a cost nobody is buying anything with.
    const band = speaking.container.querySelector('[data-boot-banner]') as HTMLElement;
    expect(px(band.style.top) + px(band.style.height))
      .toBeGreaterThan(railTop(speaking.container));
  });

  it('budgets exactly the band it paints', () => {
    // The fix in one assertion. The height the bar renders and the offset the
    // surfaces below it add were two literals in two files, 22px apart, and
    // nothing ever made them meet. Now there is one exported number: retune it
    // and both sides move, or this fails.
    const { container } = mount({ boot: false, streams: false, alarm: true });
    const band = alarmBand(container) as HTMLElement;

    expect(px(band.style.height)).toBe(WARNING_BAR_HEIGHT);
    expect(px((container.querySelector('[data-hud-left-rail]') as HTMLElement).style.top))
      .toBe(px(band.style.top) + WARNING_BAR_HEIGHT + RAIL_CLEARANCE_PX);
  });

  it('drops the replay plate below a standing alarm too', () => {
    // The plate floats in the same column as the bands and is not held back by
    // an alarm — a catch-up and a stall are different facts and both are worth
    // saying — so it has to be moved rather than suppressed.
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay
        chain={stalled()}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        backfill={{ done: 1234, total: 65_829, phase: 'boot' }}
      />,
    );

    const plate = container.querySelector('[data-replay-phase="boot"]') as HTMLElement;
    expect(alarmBand(container)).not.toBeNull();
    expect(px(plate.style.top)).toBe(slotBottom(container) + PLATE_CLEARANCE_PX);
  });

  it('yields the composing chapter to an alarm, the way it yields to the rest', () => {
    // The chapter is the quietest thing in the slot — a disclosure, not a
    // fault — and it already stands down for the boot readout, a stream fault
    // and a replay. An alarm is the loudest of the four; it cannot be the one
    // the chapter talks over.
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay
        chain={stalled()}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        cellPopulation={populationModel(9_298, 12_000)}
      />,
    );

    expect(alarmBand(container)).not.toBeNull();
    expect(composingBand(container)).toBeNull();
  });
});

/**
 * The collapse rule. jsdom lays nothing out, so the oracle is the arithmetic
 * the layout is made of rather than a rendered box: every left panel's measure
 * plus the 14 px inset, every right panel's measure plus its own, and the hole
 * that leaves. The rendered version of the same reading is the live rects dump
 * in `runs/A5b/`.
 *
 * The threshold itself is not a screen size: the rails collapse exactly where
 * two full rails would stop leaving room for a card to stand beside its cell
 * (`RAILS_COLLAPSE_MAX_WIDTH_PX`, 1,523 px). So 1,440 is a COLLAPSED stage here
 * and 1,600 is the one that keeps its full measure.
 */
describe('HudOverlay rail collapse', () => {
  /** Outer box of a HudPanel: its declared measure plus `13px 15px` of padding
   *  on a box that is not `border-box`. */
  const outer = (el: HTMLElement): number => Number.parseFloat(
    (el.style.width || '0').replace(/^min\(/, '').split('px')[0],
  ) + 30;

  const panelBox = (container: HTMLElement, id: string): number => {
    const wrap = container.querySelector(`[data-hud-panel="${id}"]`) as HTMLElement;
    const panel = wrap.querySelector('[data-hud-occlusion="true"]') as HTMLElement;
    return outer(panel);
  };

  const stage = (width: number) => {
    viewport(width);
    return render(
      <HudOverlay
        chain={chain}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        enrichmentSource={enrichmentSource}
        daoState={daoState}
      />,
    );
  };

  const holeAt = (container: HTMLElement, width: number): number => {
    // The two rails, measured from their own insets: 14 px on each side.
    const left = 14 + Math.max(
      panelBox(container, 'chain'),
      panelBox(container, 'pulse'),
      panelBox(container, 'dao'),
    );
    const right = 14 + Math.max(
      panelBox(container, 'cells'),
      panelBox(container, 'peers'),
    );
    return width - left - right;
  };

  it('leaves the stage more than half of a 1280px page', () => {
    // The gate the plan sets, at the width it sets it: at `25c7d5a` the hole
    // was 550 px of 1,280 — 43 % — with the card on top of it.
    const { container } = stage(1280);

    expect(holeAt(container, 1280) / 1280).toBeGreaterThanOrEqual(0.5);
  });

  it('still leaves a stage at 1100', () => {
    // No share is promised down here — the rails have a floor and 1,100 is
    // below where half is reachable — but the stage must not close.
    const { container } = stage(1100);

    expect(holeAt(container, 1100)).toBeGreaterThan(500);
  });

  it('keeps the full measure above the threshold', () => {
    const { container } = stage(1600);

    expect(panelBox(container, 'chain')).toBe(370);
    expect(panelBox(container, 'cells')).toBe(332);
    expect(panelBox(container, 'peers')).toBe(332);
  });

  it('leaves exactly the rails the collapse rule is stated from', () => {
    // The rule's own arithmetic against the rails as rendered: two insets, a
    // chain panel and a mesh panel, each in its frame. `RAILS_FULL_WIDTH_PX`
    // restates the mesh measure and the frame; this is the toll on both.
    const { container } = stage(1600);

    expect(1600 - holeAt(container, 1600)).toBe(RAILS_FULL_WIDTH_PX);
  });

  it('leaves a 1440px page room for a card beside its cell', () => {
    // The stage this task exists for. Two full rails leave 710 px there, and
    // the narrowest card this dialect has is 728 — so before the collapse
    // reached 1,440 every family (beside, stacked, docked) landed the card on
    // a rail. Collapsed, the same page leaves 874.
    const { container } = stage(1440);

    expect(panelBox(container, 'chain')).toBe(298);
    expect(panelBox(container, 'cells')).toBe(240);
    expect(holeAt(container, 1440)).toBeGreaterThanOrEqual(RAILS_COLLAPSE_HOLE_PX);
  });

  it('collapses exactly where a full-railed page runs out of that room', () => {
    // Both sides of the threshold, and the threshold is the point: one pixel
    // above it the rails stay full and the stage still holds card + tether +
    // margin; at it the stage would have been a pixel short, so the rails give
    // way instead.
    const above = stage(RAILS_COLLAPSE_MAX_WIDTH_PX + 1);
    expect(panelBox(above.container, 'chain')).toBe(370);
    expect(holeAt(above.container, RAILS_COLLAPSE_MAX_WIDTH_PX + 1))
      .toBeGreaterThanOrEqual(RAILS_COLLAPSE_HOLE_PX);
    cleanup();

    const at = stage(RAILS_COLLAPSE_MAX_WIDTH_PX);
    expect(panelBox(at.container, 'chain')).toBe(298);
    expect(RAILS_COLLAPSE_MAX_WIDTH_PX - RAILS_FULL_WIDTH_PX)
      .toBeLessThan(RAILS_COLLAPSE_HOLE_PX);
  });

  it('keeps CKB\u00b701\u2019s own five rows through the collapse', () => {
    // The panel narrows and its three lower sections fold (see
    // `CellCensusReadout.test.tsx`), but tip, epoch, progress, mempool and
    // reorgs are what CKB\u00b701 IS and none of them goes.
    const { container } = stage(1280);
    const chainPanel = container.querySelector('[data-hud-panel="chain"]') as HTMLElement;

    for (const row of ['Tip', 'Epoch', 'Epoch progress', 'Mempool', 'Reorgs']) {
      expect(chainPanel.textContent).toContain(row);
    }
    expect(panelBox(container, 'chain')).toBe(298);
  });

  it('leaves the mesh panels a header, a hero and one row', () => {
    const { container } = stage(1280);
    const cells = container.querySelector('[data-hud-panel="cells"]') as HTMLElement;
    const peers_ = container.querySelector('[data-hud-panel="peers"]') as HTMLElement;

    expect(cells.textContent).toContain('CELL MESH');
    expect(cells.textContent).toContain('OBSERVED LIVE');
    expect(cells.textContent).not.toContain('BORN');
    expect(cells.textContent).not.toContain('Total observed');
    expect(peers_.textContent).toContain('PEER MESH');
    expect(peers_.textContent).toContain('Peers');
    expect(peers_.textContent).not.toContain('AT-TIP');
    expect(peers_.textContent).not.toContain('Head consensus');
  });

  it('keeps every row above the threshold', () => {
    const { container } = stage(1600);
    const cells = container.querySelector('[data-hud-panel="cells"]') as HTMLElement;
    const chainPanel = container.querySelector('[data-hud-panel="chain"]') as HTMLElement;

    expect(cells.textContent).toContain('BORN');
    expect(cells.textContent).toContain('Total observed');
    expect(panelBox(container, 'chain')).toBe(370);
  });
});

describe('HudOverlay — a phone wears the phone HUD, not the rails', () => {
  /** A page of a given size, answering BOTH of the phone query's clauses —
   *  `viewport` above knows widths only, and a phone on its side is a phone
   *  because of its height. */
  const page = (width: number, height: number) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.split(',').some((clause) => {
        const m = /max-(width|height):\s*(\d+)px/.exec(clause);
        return m ? (m[1] === 'width' ? width : height) <= Number(m[2]) : false;
      }),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  };

  it.each([
    ['in portrait', 393, 659],
    ['in a small portrait', 360, 668],
    ['on its side', 852, 393],
  ])('renders neither rail %s (%i×%i)', (_name, width, height) => {
    page(width, height);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} enrichmentSource={enrichmentSource} daoState={daoState} />,
    );
    expect(container.querySelector('[data-hud-left-rail]')).toBeNull();
    expect(container.querySelector('.cknerv-mesh-rail')).toBeNull();
    expect(container.querySelector('[data-hud-panel]')).toBeNull();
    // The bar a reader can see still stands, and the boot record still
    // reaches the root the harness waits on.
    expect(container.querySelector('.cknerv-status-strip')).not.toBeNull();
    expect((container.firstElementChild as HTMLElement).dataset.hudBoot).toBeDefined();
  });

  it('keeps the rails one px past the phone, on either axis', () => {
    page(561, 900);
    const wide = render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect(wide.container.querySelector('[data-hud-left-rail]')).not.toBeNull();
    expect(wide.container.querySelector('.cknerv-mesh-rail')).not.toBeNull();
    cleanup();
    page(900, 501);
    const tall = render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />);
    expect(tall.container.querySelector('[data-hud-left-rail]')).not.toBeNull();
    expect(tall.container.querySelector('.cknerv-mesh-rail')).not.toBeNull();
  });

  it('wears the 44 px phone bar, and hangs the bands and the alarm from it', () => {
    page(852, 393);
    resetBootSequenceForTest();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} enrichmentSource={enrichmentSource} />,
    );
    const status = container.querySelector('.cknerv-status-strip') as HTMLElement;
    expect(status.dataset.statusLayout).toBe('phone');
    expect(status.style.height).toBe('44px');
    // MENU is the phone's one control in the bar.
    expect(status.querySelector('[data-phone-menu-toggle]')).not.toBeNull();
    expect(status.querySelector('[data-panel-visibility-toggle]')).toBeNull();
    // The boot band stands on the bar's shoulders, and is the dense one.
    const banner = container.querySelector('[data-boot-banner]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.dataset.bootDense).toBe('true');
    expect(banner.style.top).toBe('44px');
  });

  it('lists the phone\'s three modules in MENU, in module order', () => {
    page(393, 659);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    // All three OPEN in the sheet slot (O-9); none is a switch.
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-phone-menu-switch], [data-phone-menu-open]'));
    expect(rows.map((row) => row.textContent)).toEqual([
      'SND·06JUKEBOXOPEN',
      'STAGE·07STAGE SAMPLEOPEN',
      'GL·08RENDER STATSOPEN',
    ]);
  });

  it('stands the five module tabs under the stage, and a press opens the tab\'s panel and marks the tab', () => {
    page(393, 659);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} enrichmentSource={enrichmentSource} daoState={daoState} />,
    );
    const ribbon = container.querySelector('[data-module-tabs]') as HTMLElement;
    expect(ribbon).not.toBeNull();
    expect(ribbon.style.height).toBe('60px');
    const tabs = Array.from(ribbon.querySelectorAll<HTMLElement>('[data-module-tab]'));
    expect(tabs.map((tab) => tab.dataset.moduleTab)).toEqual(['chain', 'peers', 'cells', 'pulse', 'dao']);
    // The fixture's readings: tip 16,204,887, one peer, 19,204 live, 8.37 G deposited.
    expect(tabs.map((tab) => tab.querySelector('[data-module-tab-value]')?.textContent))
      .toEqual(['16.20M', '1', '19.2K', expect.stringMatching(/S$|—/), '8.37G']);

    vi.useFakeTimers();
    const before = container.innerHTML.length;
    // At rest no panel stands anywhere on a phone.
    expect(container.querySelector('[data-hud-panel]')).toBeNull();
    expect(container.querySelector('[data-hud-occlusion="true"]')).toBeNull();
    fireEvent.click(tabs[0]);
    expect(tabs[0].getAttribute('aria-pressed')).toBe('true');
    expect(tabs[0].dataset.moduleTabOpen).toBe('true');
    // …and the press opens CKB·01 in the sheet, and nothing else.
    const sheet = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(sheet.dataset.phoneSheet).toBe('chain');
    expect(Array.from(container.querySelectorAll<HTMLElement>('[data-hud-panel]')).map((el) => el.dataset.hudPanel)).toEqual(['chain']);
    expect(container.querySelector('[role="menu"]')).toBeNull();
    fireEvent.click(tabs[0]);
    expect(tabs[0].getAttribute('aria-pressed')).toBe('false');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.enter); });
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
    expect(container.innerHTML.length).toBe(before);
  });

  it('stands four tabs where DAO·05 has nothing to say', () => {
    page(393, 659);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const tabs = Array.from(container.querySelectorAll<HTMLElement>('[data-module-tab]'));
    expect(tabs.map((tab) => tab.dataset.moduleTab)).toEqual(['chain', 'peers', 'cells', 'pulse']);
  });

  it('lights the tabs in the boot count-off, in module order', () => {
    page(393, 659);
    vi.useFakeTimers();
    resetBootSequenceForTest();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const opacity = (id: string) => (container.querySelector(`[data-module-tab="${id}"]`) as HTMLElement).style.opacity;
    // Waiting for the galaxy: every tab a ghost.
    expect(['chain', 'peers', 'cells', 'pulse'].map(opacity)).toEqual([BOOT_GHOST, BOOT_GHOST, BOOT_GHOST, BOOT_GHOST]);
    act(() => { finishBootRecord(); });
    tick(BOOT_BEAT_MS);
    expect(opacity('chain')).toBe('1');
    expect(opacity('peers')).toBe(BOOT_GHOST);
    tick(BOOT_SETTLED_MS);
    expect(['chain', 'peers', 'cells', 'pulse'].map(opacity)).toEqual(['1', '1', '1', '1']);
    expect((container.firstElementChild as HTMLElement).dataset.hudBoot).toBe('done');
  });

  it('hands the camera the tabs\' top as the floor of the hole', () => {
    page(393, 659);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const bar = this.classList.contains('cknerv-status-strip');
      const tabs = this.hasAttribute('data-module-tabs');
      if (!root && !bar && !tabs) return RECT_ORIGINAL.call(this);
      const top = tabs ? 599 : 0;
      const height = root ? 659 : bar ? 44 : 60;
      return { x: 0, y: top, left: 0, top, width: 393, height, right: 393, bottom: top + height, toJSON() {} } as DOMRect;
    };
    const onCameraFrame = vi.fn();
    render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onCameraFrame={onCameraFrame} />);
    expect(onCameraFrame).toHaveBeenCalledTimes(1);
    expect(onCameraFrame).toHaveBeenCalledWith({
      width: 393, height: 659, hole: { left: 0, right: 393, top: 44, bottom: 599 },
    });
  });

  it('hands the camera the whole root under the bar, with no rail to clear', () => {
    page(393, 659);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const root = this.hasAttribute('data-hud-boot');
      const bar = this.classList.contains('cknerv-status-strip');
      if (!root && !bar) return RECT_ORIGINAL.call(this);
      const height = root ? 659 : 59;
      return { x: 0, y: 0, left: 0, top: 0, width: 393, height, right: 393, bottom: height, toJSON() {} } as DOMRect;
    };
    const onCameraFrame = vi.fn();
    render(<HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onCameraFrame={onCameraFrame} />);
    expect(onCameraFrame).toHaveBeenCalledTimes(1);
    expect(onCameraFrame).toHaveBeenCalledWith({
      width: 393, height: 659, hole: { left: 0, right: 393, top: 59, bottom: 659 },
    });
  });
});

describe('HudOverlay — the phone\'s one sheet (T8)', () => {
  /** A phone page that answers every query the phone HUD asks: both clauses
   *  of the class, the dock's aspect, and — so the sheet simply stands and
   *  simply goes — reduced motion. */
  const phonePage = (width: number, height: number) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion')
        ? true
        : query.includes('min-aspect-ratio')
          ? width >= height
          : query.split(',').some((clause) => {
            const m = /max-(width|height):\s*(\d+)px/.exec(clause);
            return m ? (m[1] === 'width' ? width : height) <= Number(m[2]) : false;
          }),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  };
  const hud = (extra: Partial<Parameters<typeof HudOverlay>[0]> = {}) => (
    <HudOverlay
      chain={chain}
      peers={peers}
      localNode={localNode}
      cellsStats={cellsStats}
      enrichmentSource={enrichmentSource}
      daoState={daoState}
      {...extra}
    />
  );
  const tab = (container: HTMLElement, id: string) =>
    container.querySelector(`[data-module-tab="${id}"]`) as HTMLElement;
  const sheets = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-phone-sheet]')).map((el) => el.dataset.phoneSheet);
  const panels = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-hud-panel]')).map((el) => el.dataset.hudPanel);

  it('holds one instrument at a time: a tab, another tab, MENU, a MENU row', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    fireEvent.click(tab(container, 'chain'));
    expect(sheets(container)).toEqual(['chain']);
    expect(panels(container)).toEqual(['chain']);
    fireEvent.click(tab(container, 'peers'));
    expect(sheets(container)).toEqual(['peers']);
    expect(panels(container)).toEqual(['peers']);
    expect(tab(container, 'chain').getAttribute('aria-pressed')).toBe('false');
    expect(tab(container, 'peers').getAttribute('aria-pressed')).toBe('true');

    const menuToggle = container.querySelector('[data-phone-menu-toggle]') as HTMLElement;
    fireEvent.click(menuToggle);
    expect(sheets(container)).toEqual(['menu']);
    expect(panels(container)).toEqual([]);
    expect(menuToggle.getAttribute('aria-expanded')).toBe('true');
    expect(tab(container, 'peers').getAttribute('aria-pressed')).toBe('false');
    // MENU is a menu in the slot, where the harness looks for one.
    const menu = container.querySelector('[data-phone-sheet="menu"] [role="menu"]') as HTMLElement;
    expect(menu.getAttribute('aria-label')).toBe('Menu');
    expect(menu.querySelector('[data-phone-menu-row="quality"]')).not.toBeNull();

    // A MENU row opens its instrument in the same slot, and MENU closes.
    fireEvent.click(container.querySelector('[data-phone-menu-open="stage"]') as HTMLElement);
    expect(sheets(container)).toEqual(['stage']);
    expect(panels(container)).toEqual(['stage']);
    expect(menuToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(menuToggle);
    fireEvent.click(container.querySelector('[data-phone-menu-open="render"]') as HTMLElement);
    expect(sheets(container)).toEqual(['render']);
    expect(panels(container)).toEqual(['render']);
  });

  it('opens STAGE·07 and GL·08 without writing the desktop\'s panel visibility', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-phone-menu-open="stage"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    // The rows say OPEN, not ON: the visibility record was never written.
    expect(container.querySelector('[data-phone-menu-open="stage"]')?.textContent).toBe('STAGE·07STAGE SAMPLEOPEN');
    expect(container.querySelector('[data-phone-menu-switch="stage"]')).toBeNull();
  });

  it('closes on the tab pressed again, on its ×, and on Escape', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    fireEvent.click(tab(container, 'cells'));
    fireEvent.click(tab(container, 'cells'));
    expect(sheets(container)).toEqual([]);
    fireEvent.click(tab(container, 'cells'));
    fireEvent.click(container.querySelector('[data-phone-sheet-close] button') as HTMLElement);
    expect(sheets(container)).toEqual([]);
    fireEvent.click(tab(container, 'pulse'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(sheets(container)).toEqual([]);
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    expect(sheets(container)).toEqual([]);
  });

  it('leaves Escape to anything further in that has claimed it', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    fireEvent.click(tab(container, 'pulse'));
    const claim = (event: KeyboardEvent) => event.preventDefault();
    window.addEventListener('keydown', claim, true);
    try {
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(sheets(container)).toEqual(['pulse']);
    } finally {
      window.removeEventListener('keydown', claim, true);
    }
  });

  it('hands each panel the measure a collapsed rail hands it', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    const measure = (id: string) => {
      fireEvent.click(tab(container, id));
      const frame = container.querySelector(`[data-phone-sheet] [data-hud-panel="${id}"] [data-hud-occlusion="true"]`) as HTMLElement;
      return Number.parseFloat(frame.style.width.replace(/^min\(/, '').split('px')[0]);
    };
    // CKB·01 / ECG·04 / DAO·05 at the dense 268 measure, PEER·02 / CELL·03 at
    // their dense 210 — the panels a collapsed rail draws, not new ones.
    expect(measure('chain')).toBe(268);
    expect(measure('peers')).toBe(210);
    expect(measure('cells')).toBe(210);
    expect(measure('pulse')).toBe(268);
    expect(measure('dao')).toBe(268);
  });

  it('lays every panel out at CKB·01\'s measure at least, so every sheet reads at one scale (O-12)', () => {
    phonePage(393, 659);
    const { container } = render(hud());
    const open = (id: string) => {
      if (id === 'stage' || id === 'render') {
        fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
        fireEvent.click(container.querySelector(`[data-phone-menu-open="${id}"]`) as HTMLElement);
      } else {
        fireEvent.click(tab(container, id));
      }
      const frame = container.querySelector(`[data-phone-sheet] [data-hud-panel="${id}"] [data-hud-occlusion="true"]`) as HTMLElement;
      return { minWidth: frame.style.minWidth, width: frame.style.width };
    };
    // jsdom lays nothing out, so the rule is read where the page reads it: a
    // `min-width` at the common measure on top of the panel's own `width`.
    // The browser takes the larger — PEER·02 / CELL·03 / GL·08 fill 268,
    // STAGE·07 keeps its 302 (measured live: ledger, T8b).
    for (const id of ['chain', 'peers', 'cells', 'pulse', 'dao', 'stage', 'render']) {
      expect(open(id).minWidth, id).toBe('268px');
    }
    expect(open('peers').width).toBe('210px');
    expect(open('stage').width).toBe('302px');
    expect(open('render').width).toBe('');
  });

  it('is an occluder the inspection reads, like a rail', () => {
    phonePage(393, 659);
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (!this.hasAttribute('data-phone-sheet')) return RECT_ORIGINAL.call(this);
      return { x: 0, y: 300, left: 0, top: 300, width: 393, height: 299, right: 393, bottom: 599, toJSON() {} } as DOMRect;
    };
    const { container } = render(hud());
    fireEvent.click(tab(container, 'chain'));
    const sheet = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(sheet.dataset.hudOcclusion).toBe('true');
    expect(measureHudOcclusionRectsForTest()).toContainEqual({ left: 0, top: 300, right: 393, bottom: 599 });
  });

  it('docks under the stage on the tabs in portrait, and beside it on its side with the ribbon giving way', () => {
    phonePage(393, 659);
    const portrait = render(hud());
    fireEvent.click(tab(portrait.container, 'chain'));
    const under = portrait.container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(under.dataset.phoneSheetDock).toBe('bottom');
    expect(under.style.bottom).toBe('60px');
    expect((portrait.container.querySelector('[data-module-tabs]') as HTMLElement).style.right).toBe('0px');
    cleanup();

    phonePage(852, 393);
    const side = render(hud());
    const ribbon = side.container.querySelector('[data-module-tabs]') as HTMLElement;
    expect(ribbon.style.right).toBe('0px');
    fireEvent.click(tab(side.container, 'chain'));
    const beside = side.container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(beside.dataset.phoneSheetDock).toBe('right');
    expect(beside.style.top).toBe('44px');
    expect(beside.style.width).toBe('360px');
    expect(ribbon.style.right).toBe('360px');
    fireEvent.click(tab(side.container, 'chain'));
    expect(ribbon.style.right).toBe('0px');
  });

  it('can be owned by the host: it shows what it is told and asks for every change', () => {
    phonePage(393, 659);
    const onPhoneSheetChange = vi.fn();
    const { container, rerender } = render(hud({ phoneSheet: 'peers', onPhoneSheetChange }));
    expect(sheets(container)).toEqual(['peers']);
    fireEvent.click(tab(container, 'chain'));
    expect(onPhoneSheetChange).toHaveBeenLastCalledWith('chain');
    // Nothing moves until the host says so.
    expect(sheets(container)).toEqual(['peers']);
    rerender(hud({ phoneSheet: 'chain', onPhoneSheetChange }));
    expect(sheets(container)).toEqual(['chain']);
    fireEvent.click(tab(container, 'chain'));
    expect(onPhoneSheetChange).toHaveBeenLastCalledWith(null);
  });

  it('announces every change even when it keeps the slot itself', () => {
    phonePage(393, 659);
    const onPhoneSheetChange = vi.fn();
    const { container } = render(hud({ onPhoneSheetChange }));
    fireEvent.click(tab(container, 'dao'));
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onPhoneSheetChange.mock.calls).toEqual([['dao'], ['menu'], [null]]);
  });

  it('closes what the slot held when the page is not a phone, and stands no sheet there', () => {
    phonePage(1280, 900);
    const onPhoneSheetChange = vi.fn();
    const { container } = render(hud({ phoneSheet: 'chain', onPhoneSheetChange }));
    expect(onPhoneSheetChange).toHaveBeenCalledWith(null);
    expect(container.querySelector('[data-phone-sheet]')).toBeNull();
    // The rails stand as they always did.
    expect(container.querySelector('[data-hud-left-rail]')).not.toBeNull();
  });
});

describe('HudOverlay — the stage follows the sheet (T9)', () => {
  it('hands the host where the open sheet stands, in the camera frame\'s coordinates, and null when it closes', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') || query.includes('max-width'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-phone-sheet') ? this.parentElement : null;
    });
    const sheetOnly = (value: number) => function (this: HTMLElement) {
      return this.hasAttribute('data-phone-sheet') ? value : 0;
    };
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(sheetOnly(266));
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(sheetOnly(393));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(sheetOnly(333));
    const onPhoneSheetBox = vi.fn();
    try {
      const { container } = render(
        <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onPhoneSheetBox={onPhoneSheetBox} />,
      );
      expect(onPhoneSheetBox).not.toHaveBeenCalled();
      const chainTab = container.querySelector('[data-module-tab="chain"]') as HTMLElement;
      fireEvent.click(chainTab);
      expect(onPhoneSheetBox).toHaveBeenLastCalledWith({ dock: 'bottom', left: 0, top: 266, right: 393, bottom: 599 });
      fireEvent.click(chainTab);
      expect(onPhoneSheetBox).toHaveBeenLastCalledWith(null);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('HudOverlay — the rest of a phone\'s frame (T10)', () => {
  const phonePage = (width: number, height: number) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion')
        ? true
        : query.includes('min-aspect-ratio')
          ? width >= height
          : query.split(',').some((clause) => {
            const m = /max-(width|height):\s*(\d+)px/.exec(clause);
            return m ? (m[1] === 'width' ? width : height) <= Number(m[2]) : false;
          }),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  };

  it('opens SND·06 from MENU into the slot the sheet keeps for the app\'s player', () => {
    phonePage(393, 659);
    const slots: (HTMLDivElement | null)[] = [];
    const onSoundSheetSlot = vi.fn((el: HTMLDivElement | null) => { slots.push(el); });
    const onPanelVisibilityChange = vi.fn();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onSoundSheetSlot={onSoundSheetSlot} onSoundVisibleChange={onPanelVisibilityChange} />,
    );
    // The slot is in the document before SND·06 is ever opened…
    const slot = container.querySelector('[data-phone-sheet-slot="sound"]') as HTMLDivElement;
    expect(slots).toEqual([slot]);
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-phone-menu-open="sound"]') as HTMLElement);
    const sheet = container.querySelector('[data-phone-sheet]') as HTMLElement;
    expect(sheet.dataset.phoneSheet).toBe('sound');
    expect(sheet.getAttribute('aria-label')).toBe('SND·06 JUKEBOX');
    expect(sheet.contains(slot)).toBe(true);
    expect(slot.style.visibility).toBe('');
    // …and closing the surface keeps it, the same element, hidden but alive.
    fireEvent.click(container.querySelector('[data-phone-sheet-close] button') as HTMLElement);
    expect(container.querySelector('[data-phone-sheet-slot="sound"]')).toBe(slot);
    expect(slot.style.visibility).toBe('hidden');
    expect(slots).toEqual([slot]);
    // A phone never writes the desktop's SND·06 switch: it was published once,
    // on mount, as the default.
    expect(onPanelVisibilityChange.mock.calls).toEqual([[true]]);
  });

  it.each([
    ['in portrait', 393, 659, 659 - 60],
    ['on its side', 852, 393, 393 - 44],
  ])('hangs the bands, the alarm and the replay plate from the 44 px bar, clear of the tabs, %s', (_name, width, height, tabsTop) => {
    phonePage(width, height);
    vi.useFakeTimers();
    const { container } = render(
      <HudOverlay
        chain={stalled()}
        peers={peers}
        localNode={localNode}
        cellsStats={cellsStats}
        streamHealth={connectingStreams}
        backfill={{ done: 1234, total: 65_829, phase: 'boot' }}
      />,
    );
    const band = container.querySelector('[data-stream-health-banner]') as HTMLElement;
    const alarm = alarmBand(container) as HTMLElement;
    const plate = container.querySelector('[data-replay-phase="boot"]') as HTMLElement;
    const tabs = container.querySelector('[data-module-tabs]') as HTMLElement;
    expect(px(tabs.style.height)).toBe(height - tabsTop);
    // Everything takes its top from the bar, a stack of one band and one alarm.
    expect(px(band.style.top)).toBe(STATUS_STRIP_HEIGHTS.phone);
    expect(px(alarm.style.top)).toBe(STATUS_STRIP_HEIGHTS.phone + px(band.style.height));
    expect(px(plate.style.top)).toBe(STATUS_STRIP_HEIGHTS.phone + 40 + WARNING_BAR_HEIGHT);
    // …and the lowest of them ends well above the tabs. The plate has no
    // declared height and jsdom lays nothing out, so its bound is argued from
    // its own styles — 9 + 10 px of padding, two rows of type with their 6 and
    // 5 px margins, a gauge: about 63 px — and given room: 80. (Not measured
    // live: a replay cannot be summoned on demand.)
    expect(px(alarm.style.top) + px(alarm.style.height)).toBeLessThan(tabsTop);
    expect(px(plate.style.top) + 80).toBeLessThan(tabsTop);
  });

  it('stands the replay plate in the band a sheet beside the stage leaves, not across the sheet', () => {
    phonePage(852, 393);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} backfill={{ done: 1234, total: 65_829, phase: 'catchup' }} />,
    );
    const plate = () => container.querySelector('[data-replay-phase="catchup"]') as HTMLElement;
    // At rest the stage is the whole root, and the plate its centre.
    expect(plate().style.left).toBe('50%');
    const top = plate().style.top;
    // A sheet beside the stage takes its 360 px off the root's right: the
    // plate's centre is the band's (50% − 180 px) and it is no wider than the
    // band less its sides. jsdom drops `calc()`, so the strings are read where
    // the page reads them — the one rule that writes them.
    const left = vi.spyOn(CSSStyleDeclaration.prototype, 'left', 'set');
    const width = vi.spyOn(CSSStyleDeclaration.prototype, 'width', 'set');
    try {
      fireEvent.click(container.querySelector('[data-module-tab="chain"]') as HTMLElement);
      expect(left.mock.calls.map(([value]) => value)).toContain('calc(50% - 180px)');
      expect(width.mock.calls.map(([value]) => value)).toContain('min(320px, calc(100% - 384px))');
    } finally {
      left.mockRestore();
      width.mockRestore();
    }
    expect(plate().style.top).toBe(top);
    // …and the sheet gone, the plate is back at the root's centre.
    fireEvent.click(container.querySelector('[data-phone-sheet-close] button') as HTMLElement);
    expect(plate().style.left).toBe('50%');
  });

  it('leaves the replay plate where it stood under a sheet in portrait: that sheet takes the floor, not a side', () => {
    phonePage(393, 659);
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} backfill={{ done: 1234, total: 65_829, phase: 'catchup' }} />,
    );
    fireEvent.click(container.querySelector('[data-module-tab="chain"]') as HTMLElement);
    expect(container.querySelector('[data-phone-sheet="chain"]')).not.toBeNull();
    expect((container.querySelector('[data-replay-phase="catchup"]') as HTMLElement).style.left).toBe('50%');
  });

  it('opens SND·06 from MENU on a phone even where a desktop window had switched it off, and the music outlives the sheet', () => {
    // One page that turns from a desktop window into a phone and back.
    let size = { width: 1280, height: 800 };
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        if (query.includes('prefers-reduced-motion')) return true;
        if (query.includes('min-aspect-ratio')) return size.width >= size.height;
        return query.split(',').some((clause) => {
          const m = /max-(width|height):\s*(\d+)px/.exec(clause);
          return m ? (m[1] === 'width' ? size.width : size.height) <= Number(m[2]) : false;
        });
      },
      addEventListener: (_type: string, on: () => void) => { listeners.add(on); },
      removeEventListener: (_type: string, on: () => void) => { listeners.delete(on); },
    }));
    const turn = (width: number, height: number) => act(() => {
      size = { width, height };
      for (const on of Array.from(listeners)) on();
    });
    const mounted = vi.fn();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} onSoundSheetSlot={() => {}} onSoundVisibleChange={mounted} />,
    );
    expect(mounted).toHaveBeenLastCalledWith(true);
    // On the desktop the reader switches SND·06 off: the app unmounts it.
    fireEvent.click(container.querySelector('[data-panel-visibility-toggle]') as HTMLElement);
    fireEvent.click(getByRole('menuitemcheckbox', { name: /JUKEBOX/ }));
    expect(mounted).toHaveBeenLastCalledWith(false);
    // The window becomes a phone: SND·06 has no switch there (O-9), so the
    // module is mounted again, docked in the kept slot, its chip first.
    turn(393, 659);
    expect(container.querySelector('[data-phone-menu-toggle]')).not.toBeNull();
    expect(mounted).toHaveBeenLastCalledWith(true);
    fireEvent.click(container.querySelector('[data-phone-menu-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-phone-menu-open="sound"]') as HTMLElement);
    expect(container.querySelector('[data-phone-sheet="sound"] [data-phone-sheet-slot="sound"]')).not.toBeNull();
    // Closing the surface never stops the music: nothing unmounts it.
    const calls = mounted.mock.calls.length;
    fireEvent.click(container.querySelector('[data-phone-sheet-close] button') as HTMLElement);
    expect(mounted.mock.calls.length).toBe(calls);
    expect(mounted).toHaveBeenLastCalledWith(true);
    // Back on the desktop, the desktop's switch decides again — and it was
    // never written by the phone: still off.
    turn(1280, 800);
    expect(container.querySelector('[data-phone-menu-toggle]')).toBeNull();
    expect(mounted).toHaveBeenLastCalledWith(false);
  });
});

// ——— Bands, the plate and the rails on the ladder (C-6) ———————————————
//
// The band's tenants and the replay plate arrived and left in a frame, and a
// raised alarm shoved both rails down by its height in one and back in another
// (report A, 10). A tenant that takes the slot after the page lights in place
// on `reveal` and leaves on `flip`; the boot record standing at the first
// frame is not re-staged; the alarm itself still arrives in a frame, and what
// it moves — the rails, and itself under a band — travels on `seat`.
describe('HudOverlay — bands, the plate and the rails on the ladder (C-6)', () => {
  const live = (now = Date.now()): StreamHealthChannels => ({
    chain: { phase: 'live', attempt: 0, lastMessageAtMs: now - 1_000, reason: null },
    cells: { phase: 'live', attempt: 0, lastMessageAtMs: now - 1_000, reason: null },
  });
  const retrying = (now = Date.now()): StreamHealthChannels => ({
    chain: { phase: 'live', attempt: 0, lastMessageAtMs: now - 1_000, reason: null },
    cells: { phase: 'retrying', attempt: 2, lastMessageAtMs: now - 9_000, reason: 'closed' },
  });

  it('does not re-stage the boot record: the band standing at the first frame wears no entrance', () => {
    resetBootSequenceForTest();
    const { container } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} streamHealth={connectingStreams} />,
    );
    const band = container.querySelector<HTMLElement>('[data-boot-banner]')!;
    expect(band.dataset.presence).toBe('standing');
    expect(band.style.animation).toBe('');
    expect(band.style.opacity).toBe('');
  });

  it('lights a stream fault that comes after the page in place, and fades it out on its last reading', () => {
    vi.useFakeTimers();
    try {
      const props = { chain, peers, localNode, cellsStats };
      const { container, rerender } = render(<HudOverlay {...props} streamHealth={live()} />);
      const band = () => container.querySelector<HTMLElement>('[data-stream-health-banner]');
      expect(band()).toBeNull();

      rerender(<HudOverlay {...props} streamHealth={retrying()} />);
      expect(band()?.dataset.presence).toBe('entering');
      expect(band()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
      expect(band()?.textContent).toContain('STREAM INTERRUPTED');

      rerender(<HudOverlay {...props} streamHealth={live()} />);
      // On its way out it says what it said last, at the exit's rung.
      expect(band()?.dataset.presence).toBe('leaving');
      expect(band()?.textContent).toContain('STREAM INTERRUPTED');
      expect(band()?.style.opacity).toBe('0');
      expect(band()?.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(band()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lights a replay that starts after the page in place, and lets the plate go on its last count', () => {
    vi.useFakeTimers();
    try {
      const props = { chain, peers, localNode, cellsStats };
      const { container, rerender } = render(<HudOverlay {...props} backfill={null} />);
      const plate = () => container.querySelector<HTMLElement>('[data-replay-phase]');
      expect(plate()).toBeNull();
      rerender(<HudOverlay {...props} backfill={{ done: 40, total: 400, phase: 'catchup' }} />);
      expect(plate()?.dataset.presence).toBe('entering');
      expect(plate()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
      rerender(<HudOverlay {...props} backfill={null} />);
      expect(plate()?.dataset.presence).toBe('leaving');
      expect(plate()?.textContent).toContain('40 / 400 blocks');
      expect(plate()?.style.transition).toContain(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(plate()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves the rails, the alarm and the plate on seat when room above them changes, and lands them under reduced motion', () => {
    const seat = `top ${HUD_MOTION.seat}ms ${HUD_MOTION.enterEase}`;
    const stalledChain: ChainEntry = {
      ...chain,
      recent_block_intervals_ms: Array.from({ length: 60 }, () => 8000),
      last_block_ts_ms: Date.now() - 600_000,
    };
    const view = render(
      <HudOverlay chain={stalledChain} peers={peers} localNode={localNode} cellsStats={cellsStats} backfill={{ done: 1, total: 9, phase: 'catchup' }} />,
    );
    const left = view.container.querySelector<HTMLElement>('[data-hud-left-rail]')!;
    const alarm = view.container.querySelector('[data-warning-trigger]')!.parentElement as HTMLElement;
    const plate = view.container.querySelector<HTMLElement>('[data-replay-phase]')!;
    expect(left.style.transition).toBe(seat);
    expect(alarm.style.transition).toBe(seat);
    expect(plate.style.transition).toBe(seat);
    view.unmount();

    publishReducedMotion(true);
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const still = render(
        <HudOverlay chain={stalledChain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
      );
      expect(still.container.querySelector<HTMLElement>('[data-hud-left-rail]')!.style.transition).toBe('');
      expect((still.container.querySelector('[data-warning-trigger]')!.parentElement as HTMLElement).style.transition).toBe('');
    } finally {
      vi.unstubAllGlobals();
      publishReducedMotion(false);
    }
  });
});

// ——— An outage that ends (C-9) ——————————————————————————————————————————
//
// STREAM INTERRUPTED / DATA FROZEN, the breathing and the frame round the page
// all used to vanish in a frame when the plane came back, and the tab read the
// same frozen or live. A fault the band showed for a hold has its ending said
// for a linger; a blip is let go on the exit; the tab says FROZEN first.
describe('HudOverlay — an outage that ends (C-9)', () => {
  const channels = (cells: StreamHealthChannels['cells']['phase'], now = Date.now()): StreamHealthChannels => ({
    chain: { phase: 'live', attempt: 0, lastMessageAtMs: now - 1_000, reason: null },
    cells: { phase: cells, attempt: cells === 'live' ? 0 : 2, lastMessageAtMs: now - (cells === 'live' ? 1_000 : 18_000), reason: cells === 'live' ? null : 'closed' },
  });
  const props = () => ({ chain, peers, localNode, cellsStats });
  const band = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-stream-health-banner]');

  it('says the plane is back for a linger after a fault the band showed for a hold, then lets the band go', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<HudOverlay {...props()} streamHealth={channels('live')} />);
      rerender(<HudOverlay {...props()} streamHealth={channels('stale')} />);
      expect(band(container)?.textContent).toContain('DATA FROZEN');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.hold); });

      // Every presence the band passes through at the thaw, commit by commit:
      // it must never start to leave and be taken back (a dip on the stage).
      // (Each record's OLD value is what stood before that commit, so the
      // values in between are read off the records, not off the element.)
      const seen: string[] = [];
      const take = (records: MutationRecord[]) => {
        for (const record of records) {
          if (!(record.target as HTMLElement).hasAttribute('data-stream-health-banner')) continue;
          if (record.oldValue) seen.push(record.oldValue);
        }
      };
      const observer = new MutationObserver(take);
      observer.observe(container, { attributes: true, attributeFilter: ['data-presence'], attributeOldValue: true, subtree: true });
      rerender(<HudOverlay {...props()} streamHealth={channels('live')} />);
      take(observer.takeRecords());
      observer.disconnect();
      seen.push(band(container)?.dataset.presence ?? '');
      expect(seen).not.toContain('leaving');
      expect(band(container)?.dataset.streamRecovered).toBe('true');
      expect(band(container)?.textContent).toContain('DATA PLANE LIVE');
      expect(band(container)?.textContent).toContain('CELLS');
      expect(band(container)?.dataset.presence).not.toBe('leaving');

      act(() => { vi.advanceTimersByTime(HUD_MOTION.linger); });
      // The linger is over: the band leaves on the exit's rung, still saying it.
      expect(band(container)?.dataset.presence).toBe('leaving');
      expect(band(container)?.textContent).toContain('DATA PLANE LIVE');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(band(container)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('names the channels the outage was about in the band\'s order, whatever order they fell in', () => {
    vi.useFakeTimers();
    try {
      const now = Date.now();
      const three = (chainPhase: 'live' | 'retrying', cellsPhase: 'live' | 'retrying'): StreamHealthChannels => ({
        chain: { phase: chainPhase, attempt: chainPhase === 'live' ? 0 : 1, lastMessageAtMs: now - 1_000, reason: chainPhase === 'live' ? null : 'closed' },
        cells: { phase: cellsPhase, attempt: cellsPhase === 'live' ? 0 : 1, lastMessageAtMs: now - 1_000, reason: cellsPhase === 'live' ? null : 'closed' },
      });
      const { container, rerender } = render(<HudOverlay {...props()} streamHealth={three('live', 'live')} />);
      rerender(<HudOverlay {...props()} streamHealth={three('live', 'retrying')} />);
      rerender(<HudOverlay {...props()} streamHealth={three('retrying', 'retrying')} />);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.hold); });
      rerender(<HudOverlay {...props()} streamHealth={three('live', 'live')} />);
      expect(band(container)?.textContent).toContain('DATA PLANE LIVE');
      expect(band(container)?.textContent).toContain('CHAIN + CELLS');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a blip shorter than a hold go on the exit\'s fade, saying nothing about the ending', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<HudOverlay {...props()} streamHealth={channels('live')} />);
      rerender(<HudOverlay {...props()} streamHealth={channels('retrying')} />);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.hold - 100); });
      rerender(<HudOverlay {...props()} streamHealth={channels('live')} />);
      expect(band(container)?.dataset.presence).toBe('leaving');
      expect(band(container)?.textContent).toContain('STREAM INTERRUPTED');
      expect(container.textContent).not.toContain('DATA PLANE LIVE');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(band(container)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts an outage from when the band showed it, never from the boot record\'s own wait', () => {
    // Streams still connecting when the boot record closes: the band shows the
    // fault only once the record has let the slot go. The plane comes back
    // 2.5 s after the page opened — past a hold from the page, but not from
    // the band — so nothing was read long enough for its ending to be said.
    resetBootSequenceForTest();
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<HudOverlay {...props()} streamHealth={connectingStreams} />);
      act(() => { finishBootRecord(); });
      act(() => { vi.advanceTimersByTime(BOOT_LINGER_SETTLED_MS); });
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(band(container)?.textContent).toContain('CONNECTING DATA PLANE');
      act(() => { vi.advanceTimersByTime(2_500 - BOOT_LINGER_SETTLED_MS - HUD_MOTION.flip); });
      rerender(<HudOverlay {...props()} streamHealth={channels('live')} />);
      expect(container.textContent).not.toContain('DATA PLANE LIVE');
      expect(band(container)?.dataset.presence).toBe('leaving');
    } finally {
      vi.useRealTimers();
    }
  });

  // U-30: the prefix is a statement about the tip beside it. It follows the
  // chain stream (and a node that cannot be reached, which freezes the tip
  // behind a live socket) — never a channel whose outage leaves the tip moving.
  it('leads the tab with FROZEN while the chain stream is frozen, and drops it when it thaws', () => {
    const now = Date.now();
    const tip = `CKNERV · #${chain.tip.toLocaleString('en-US')}`;
    const chainStale: StreamHealthChannels = {
      ...channels('live', now),
      chain: { phase: 'stale', attempt: 2, lastMessageAtMs: now - 18_000, reason: 'closed' },
    };
    const { container, rerender } = render(<HudOverlay {...props()} streamHealth={chainStale} />);
    expect(document.title).toBe(`FROZEN · ${tip}`);
    expect(band(container)?.textContent).toContain('DATA FROZEN');
    rerender(<HudOverlay {...props()} streamHealth={{ ...chainStale, chain: { ...chainStale.chain, phase: 'retrying' } }} />);
    expect(document.title).toBe(tip);
  });

  it('keeps FROZEN off the tab while only a channel the tip does not ride is frozen — the band names it', () => {
    const now = Date.now();
    const tip = `CKNERV · #${chain.tip.toLocaleString('en-US')}`;
    const semanticsStale: StreamHealthChannels = {
      ...channels('live', now),
      semantics: { phase: 'stale', attempt: 3, lastMessageAtMs: now - 33_000, reason: 'closed' },
    };
    const { container, rerender } = render(<HudOverlay {...props()} streamHealth={semanticsStale} />);
    // The band still says the plane is frozen, and which channel froze…
    expect(band(container)?.textContent).toContain('DATA FROZEN');
    expect(band(container)?.textContent).toContain('SEMANTICS');
    // …while the tab, which carries the tip, does not call a moving tip frozen.
    expect(document.title).toBe(tip);
    rerender(<HudOverlay {...props()} streamHealth={channels('stale', now)} />);
    expect(document.title).toBe(tip);
  });

  it('leads the tab with FROZEN for a node that cannot be reached behind a live chain socket', () => {
    const now = Date.now();
    const tip = `CKNERV · #${chain.tip.toLocaleString('en-US')}`;
    const node = (fault: NonNullable<StreamHealthChannels['node']>['fault']): StreamHealthChannels => ({
      ...channels('live', now),
      node: { phase: fault === null ? 'live' : 'stale', attempt: 0, lastMessageAtMs: now - 40_000, reason: fault === null ? null : 'closed', fault },
    });
    const { rerender } = render(<HudOverlay {...props()} streamHealth={node({ kind: 'unreachable' })} />);
    expect(document.title).toBe(`FROZEN · ${tip}`);
    // A quarantined view leaves the node producing blocks: the tip still moves.
    rerender(<HudOverlay {...props()} streamHealth={node({ kind: 'quarantined', projections: ['cells'] })} />);
    expect(document.title).toBe(tip);
    rerender(<HudOverlay {...props()} streamHealth={node(null)} />);
    expect(document.title).toBe(tip);
  });
});

import { RAIL_FLIP_TIMING, railArrival, railFlipDeltas, railFlipKeyframes } from '../../../src/components/hud/railFlip';
import { HUD_LIGHT_KEYFRAME } from '../../../src/components/hud/hudTheme';

// C-5 (T27): a panel summoned from PANELS stood whole in a frame, one switched
// off was gone in a frame, and CELL·03 jumped ~260 px under a toggled PEER·02.
describe('HudOverlay — a rail that changes is not a cut (C-5)', () => {
  it('asks the wrapper for the ghost-to-lit arrival, the flip exit and the return, and nothing standing', () => {
    expect(railArrival('entering')).toEqual({ animation: `${HUD_LIGHT_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}` });
    expect(railArrival('leaving')).toEqual({
      opacity: 0,
      transition: `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`,
      pointerEvents: 'none',
    });
    expect(railArrival('returning')).toEqual({ transition: `opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}` });
    expect(railArrival('standing')).toEqual({});
  });

  it('carries back exactly the panels that stayed and moved, by where they stood', () => {
    const before = new Map([['peers', { x: 1500, y: 64 }], ['cells', { x: 1500, y: 364 }]]);
    const after = new Map([['cells', { x: 1500, y: 64 }]]);
    expect(railFlipDeltas(before, after)).toEqual([{ id: 'cells', dx: 0, dy: 300 }]);
    // An arrival is not a journey; nor is a sub-pixel settle.
    expect(railFlipDeltas(new Map(), after)).toEqual([]);
    expect(railFlipDeltas(new Map([['cells', { x: 1500, y: 64.3 }]]), after)).toEqual([]);
    expect(railFlipKeyframes(0, 300)).toEqual([{ transform: 'translate(0px, 300px)' }, { transform: 'none' }]);
    expect(RAIL_FLIP_TIMING).toEqual({ duration: HUD_MOTION.seat, easing: HUD_MOTION.enterEase });
  });

  // jsdom has no layout and no Web Animations: each rail panel is placed by its
  // index among the rail's panels (300 px apart), and `animate` is recorded.
  const placeRails = () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const id = this.getAttribute('data-hud-panel');
      const rail = this.closest('[data-hud-left-rail], .cknerv-mesh-rail');
      if (!id || !rail) return { x: 0, y: 0, left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, toJSON: () => ({}) } as DOMRect;
      const index = Array.from(rail.querySelectorAll('[data-hud-panel]')).indexOf(this);
      const y = 64 + index * 300;
      return { x: 1500, y, left: 1500, top: y, width: 380, height: 280, right: 1880, bottom: y + 280, toJSON: () => ({}) } as DOMRect;
    });
    const calls: Array<[string | null, Keyframe[], KeyframeAnimationOptions]> = [];
    const animate = vi.fn(function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
      calls.push([this.getAttribute('data-hud-panel'), frames, options]);
      return {} as Animation;
    });
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
    return { calls, restore: () => { rect.mockRestore(); delete (HTMLElement.prototype as { animate?: unknown }).animate; } };
  };

  it('lets a panel switched on after the count light from the ghost in place, the count untouched', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    const root = container.firstElementChild as HTMLElement;
    tick(BOOT_SETTLED_MS);
    expect(root.dataset.hudBoot).toBe('done');
    // Standing since the first frame: no arrival owed.
    expect(wrapper(container, 'chain').dataset.presence).toBe('standing');
    expect(wrapper(container, 'chain').style.animation).toBe('');
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'STAGE SAMPLE panel' }));
    const stage = wrapper(container, 'stage');
    expect(stage.dataset.presence).toBe('entering');
    expect(stage.style.animation).toBe(`${HUD_LIGHT_KEYFRAME} ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    expect(stage.style.opacity).toBe('1');
    expect(root.dataset.hudBoot).toBe('done');
  });

  it('lets a panel switched off fade on flip, inert, and only then leave the rail', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    tick(BOOT_SETTLED_MS);
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
    const peersPanel = wrapper(container, 'peers');
    expect(peersPanel).not.toBeNull();
    expect(peersPanel.dataset.presence).toBe('leaving');
    expect(peersPanel.style.opacity).toBe('0');
    expect(peersPanel.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    expect(peersPanel.style.pointerEvents).toBe('none');
    expect(peersPanel.getAttribute('aria-hidden')).toBe('true');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(wrapper(container, 'peers')).toBeNull();
  });

  it('moves the panel under a leaving one to its new place on seat, by a transform that leaves nothing behind', () => {
    vi.useFakeTimers();
    const rails = placeRails();
    try {
      const { container, getByRole } = render(
        <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
      );
      tick(BOOT_SETTLED_MS);
      fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
      fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
      // While PEER·02 fades it still holds its room: nothing has moved yet.
      expect(rails.calls).toEqual([]);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      // It has gone: CELL·03 is laid out 300 px higher and travels there.
      expect(rails.calls).toEqual([['cells', [{ transform: 'translate(0px, 300px)' }, { transform: 'none' }], { duration: HUD_MOTION.seat, easing: HUD_MOTION.enterEase }]]);
      // The layout's place is the place: no transform is written on the panel.
      expect(wrapper(container, 'cells').style.transform).toBe('');
    } finally {
      rails.restore();
    }
  });

  it('lands the neighbour when motion has been asked to stop, and still fades the panel', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.useFakeTimers();
    const rails = placeRails();
    try {
      const { container, getByRole } = render(
        <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
      );
      fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
      fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
      expect(wrapper(container, 'peers').dataset.presence).toBe('leaving');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(wrapper(container, 'peers')).toBeNull();
      expect(rails.calls).toEqual([]);
    } finally {
      rails.restore();
    }
  });
});

// T34a (B-1): the two rails answer a pointer by one rule. A panel's ground is
// the stage's; a pane takes the pointer only while it overflows — read from the
// overflow reading its gauge shows — and a panel counting in or fading out
// answers nothing. jsdom has no layout: the scroller's two heights are stubbed.
describe('HudOverlay — one pointer rule for both rails (T34a)', () => {
  it('stands every rail scroller in a pane, writes no pointer of its own, and reads each pane\'s overflow onto its viewport', () => {
    const tall = new Set<string>(['dao']);
    const heights = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      const pane = this.parentElement?.getAttribute('data-hud-panel');
      return this.hasAttribute('data-hud-pane-scroller') && pane && tall.has(pane) ? 900 : 300;
    });
    const client = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 300);
    try {
      vi.useFakeTimers();
      const { container } = render(
        <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} enrichmentSource={enrichmentSource} daoState={daoState} />,
      );
      tick(BOOT_SETTLED_MS);
      const panes = Array.from(container.querySelectorAll<HTMLElement>('[data-hud-pane]'));
      // CKB·01 and DAO·05 on the left, the whole mesh rail on the right.
      expect(panes.map((pane) => pane.getAttribute('data-hud-panel') ?? pane.className)).toEqual(['chain', 'dao', 'cknerv-mesh-rail']);
      for (const pane of panes) {
        const scroller = pane.querySelector<HTMLElement>(':scope > [data-hud-pane-scroller]')!;
        expect(scroller.style.overflowY).toBe('auto');
        expect(pane.style.pointerEvents).toBe('');
        expect(scroller.style.pointerEvents).toBe('');
      }
      // The overflow reading is the gauge's, on the viewport: DAO·05 overflows.
      expect(wrapper(container, 'dao').getAttribute('data-scrollable')).toBe('true');
      expect(wrapper(container, 'chain').getAttribute('data-scrollable')).toBe('false');
      // Both rails are the leaf rule's jurisdiction; the pulse anchor (no pane)
      // is a panel whose leaves answer too.
      expect(container.querySelectorAll('[data-hud-rail]')).toHaveLength(2);
      expect(wrapper(container, 'pulse').hasAttribute('data-hud-inert')).toBe(false);
    } finally {
      heights.mockRestore();
      client.mockRestore();
    }
  });

  it('lets a panel switched off answer nothing while it fades', () => {
    vi.useFakeTimers();
    const { container, getByRole } = render(
      <HudOverlay chain={chain} peers={peers} localNode={localNode} cellsStats={cellsStats} />,
    );
    tick(BOOT_SETTLED_MS);
    expect(wrapper(container, 'peers').hasAttribute('data-hud-inert')).toBe(false);
    fireEvent.click(getByRole('button', { name: 'Configure HUD panels, 5 of 7 visible' }));
    fireEvent.click(getByRole('menuitemcheckbox', { name: 'PEER MESH panel' }));
    expect(wrapper(container, 'peers').dataset.presence).toBe('leaving');
    expect(wrapper(container, 'peers').hasAttribute('data-hud-inert')).toBe(true);
  });
});
