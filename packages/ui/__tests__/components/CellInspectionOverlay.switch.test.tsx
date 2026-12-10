// C-1 (D-8): a cell → cell switch plays the chassis's one entrance. The overlay
// is re-dressed in place (App mounts it with no key), and its root was already
// written `opacity: 1` — the frame writer only writes an answer that changed,
// so the new Cell's constellation used to stand up at full opacity on the
// switch's first frame. The root is re-armed dark, with the entrance's
// transition, before anything of the new Cell can be painted.
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cell, CellLink } from '@cknerv/types';

// The dossier is replaced by a stub; its named exports stay real because the
// overlay computes the connector accent through them while rendering.
vi.mock('../../src/components/hud/CellDetailPanel', async (importOriginal) => {
  const original = await importOriginal<
    typeof import('../../src/components/hud/CellDetailPanel')
  >();
  return {
    ...original,
    default: function CellDetailPanel({ cell }: { cell: Cell }) {
      return <div data-testid="dossier" data-cell-id={cell.id} />;
    },
  };
});

import CellInspectionOverlay, {
  CELL_INSPECTION_ENTRANCE,
  createCellInspectionHandles,
  rearmCellInspectionEntrance,
} from '../../src/components/CellInspectionOverlay';
import { setConstellationVisible } from '../../src/components/hud/cellConstellationFrame';
import { CELL_CARD_ACCENT, HUD_MOTION, rgba } from '../../src/components/hud/hudTheme';
import { CELL_PORTRAIT_INSET, cellPortraitBraidStands } from '../../src/components/hud/cellPortraitInsetChannel';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const cellA: Cell = {
  id: 4242, born_at_ms: 0, death_at_ms: null, birth_block: 16204800,
  tag: 'wallet', pos_seed: [0, 0, 0],
  out_point: { tx_hash: '0x' + 'ab'.repeat(32), index: 2 },
  capacity: 12300000000, data_hex: '0x', data_bytes: 0,
  content_hash: '0x' + '11'.repeat(32), lock_kind: 'omnilock', asset_kind: 'native',
  lock_shape_seed: [1, 2], type_shape_seed: null, data_shape_seed: [3, 4],
};
const cellB: Cell = { ...cellA, id: 4243, pos_seed: [3, 0, 1] };
const recentLinks: readonly CellLink[] = [];
const onClose = () => {};

function mount(handles = createCellInspectionHandles()) {
  const view = render(
    <CellInspectionOverlay handles={handles} cell={cellA} recentLinks={recentLinks} causalNavigation={null} onClose={onClose} />,
  );
  const root = view.container.querySelector<HTMLElement>('[data-cell-inspection-overlay]')!;
  const rerender = (cell: Cell, leaving = false) => act(() => {
    view.rerender(
      <CellInspectionOverlay handles={handles} cell={cell} leaving={leaving} recentLinks={recentLinks} causalNavigation={null} onClose={onClose} />,
    );
  });
  /** The writer showed the first Cell's picture: its hold released, `1` written. */
  const shown = () => {
    handles.revealHoldUntilMs = Number.NaN;
    setConstellationVisible(handles, true);
    expect(root.style.opacity).toBe('1');
  };
  return { handles, root, rerender, shown };
}

describe('a switch plays the one entrance (C-1, D-8)', () => {
  it('drops the root to dark with no transition, resolves it there, then hands back the entrance', () => {
    const root = document.createElement('div');
    root.style.opacity = '1';
    root.style.transition = `opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`; // what an exit leaves
    const seen: string[] = [];
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      if (element === root) seen.push(`${root.style.transition} | ${root.style.opacity}`);
      return { opacity: root.style.opacity } as CSSStyleDeclaration;
    });
    rearmCellInspectionEntrance(root);
    // The style is resolved at 0 with no transition, so the drop is a step and
    // the last Cell's card does not fade out under the new one.
    expect(seen).toEqual(['none | 0']);
    expect(root.style.opacity).toBe('0');
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
    expect(CELL_INSPECTION_ENTRANCE).toBe(`opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
  });

  it('writes the root dark on a new Cell before the writer may show it, and holds it for the new picture', () => {
    const { handles, root, rerender, shown } = mount();
    shown();

    rerender(cellB);
    // The first frame the new Cell's content can be painted on is dark, and
    // the transition is the entrance's.
    expect(root.getAttribute('data-cell-id')).toBe(String(cellB.id));
    expect(root.style.opacity).toBe('0');
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
    expect(handles.visible).toBe(false);
    // The writer asks on the next frame: held until the new picture is up.
    expect(handles.revealHoldUntilMs).toBe(Number.POSITIVE_INFINITY);
    setConstellationVisible(handles, true);
    expect(root.style.opacity).toBe('0');
    // …and when it is up, the writer's `1` is a rise over the entrance.
    handles.revealHoldUntilMs = Number.NaN;
    setConstellationVisible(handles, true);
    expect(root.style.opacity).toBe('1');
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
  });

  it('takes back what a called-off exit wrote, so the root comes back through the entrance', () => {
    const { handles, root, rerender, shown } = mount();
    shown();
    rerender(cellA, true);
    expect(root.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    expect(root.style.opacity).toBe('0');

    // A switch mid-exit: the new Cell lands while the old one is leaving, and
    // the app calls the exit off on the next render.
    rerender(cellB, true);
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
    rerender(cellB, false);
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
    expect(handles.visible).toBe(false);

    // An exit called off with no switch at all comes back the same way.
    handles.revealHoldUntilMs = Number.NaN;
    setConstellationVisible(handles, true);
    rerender(cellB, true);
    expect(root.style.opacity).toBe('0');
    rerender(cellB, false);
    expect(root.style.transition).toBe(CELL_INSPECTION_ENTRANCE);
    expect(handles.visible).toBe(false);
    setConstellationVisible(handles, true);
    expect(root.style.opacity).toBe('1');
  });
});

// C-10 (T29): the braid is canvas and stood at full light through the card's
// fade — and one frame after the card had gone, on six closes in seven read.
describe('the braid leaves inside the card\'s exit (C-10)', () => {
  it('stamps the exit on the portrait channel with half a flip to stand, and takes it back when the exit is called off', () => {
    const { rerender, shown } = mount();
    shown();
    expect(CELL_PORTRAIT_INSET.exitStartedAtMs).toBeNull();
    const before = performance.now();
    rerender(cellA, true);
    expect(CELL_PORTRAIT_INSET.exitStartedAtMs).not.toBeNull();
    expect(CELL_PORTRAIT_INSET.exitStartedAtMs!).toBeGreaterThanOrEqual(before);
    expect(CELL_PORTRAIT_INSET.exitHoldMs).toBe(HUD_MOTION.flip / 2);
    rerender(cellA, false);
    expect(CELL_PORTRAIT_INSET.exitStartedAtMs).toBeNull();
  });

  it('draws the braid until the middle of the exit and never after it; at once under reduced motion', () => {
    expect(cellPortraitBraidStands(null, HUD_MOTION.flip / 2, 1_000)).toBe(true);
    expect(cellPortraitBraidStands(1_000, HUD_MOTION.flip / 2, 1_000)).toBe(true);
    expect(cellPortraitBraidStands(1_000, HUD_MOTION.flip / 2, 1_000 + HUD_MOTION.flip / 2 - 1)).toBe(true);
    expect(cellPortraitBraidStands(1_000, HUD_MOTION.flip / 2, 1_000 + HUD_MOTION.flip / 2)).toBe(false);
    expect(cellPortraitBraidStands(1_000, HUD_MOTION.flip / 2, 1_000 + HUD_MOTION.flip)).toBe(false);
    expect(cellPortraitBraidStands(1_000, 0, 1_000)).toBe(false);
  });

  it('is asked by the inset before the braid is drawn, never after', () => {
    const source = readFileSync(resolve(__dirname, '../../src/components/hud/CellPortraitInset.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const gate = source.indexOf('if (!cellPortraitBraidStands(inset.exitStartedAtMs, inset.exitHoldMs, performance.now())) return;');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(source.indexOf('renderer.render(braidScene, braidCamera);'));
  });
});

// T37 (M-5, D-7): the root writes the selected fact's colour once — the rose
// while nothing is selected — for the reticle, the analysis leader and the
// register's frame to read.
describe('the root carries the selected fact\'s colour (T37)', () => {
  it('writes --cell-accent and its three alphas, rose at rest', () => {
    const view = render(
      <CellInspectionOverlay handles={createCellInspectionHandles()} cell={cellA} recentLinks={recentLinks} causalNavigation={null} onClose={onClose} />,
    );
    const root = view.container.querySelector<HTMLElement>('[data-cell-inspection-overlay]')!;
    expect(root.style.getPropertyValue('--cell-accent')).toBe(CELL_CARD_ACCENT);
    expect(root.style.getPropertyValue('--cell-accent-line')).toBe(rgba(CELL_CARD_ACCENT, 0.72));
    expect(root.style.getPropertyValue('--cell-accent-chip')).toBe(rgba(CELL_CARD_ACCENT, 0.4));
    expect(root.style.getPropertyValue('--cell-accent-glow')).toBe(rgba(CELL_CARD_ACCENT, 0.35));
  });
});
