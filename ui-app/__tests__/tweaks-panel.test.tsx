// The dev panel is mounted when it is asked for.
//
// leva's `useControls` is called by the status strip, the sim clock and the
// adaptive-quality controller — three things a visitor's page mounts whether
// or not anyone wants a tuning panel — and every one of those subscriptions
// drags leva's whole bridge into the page's React work. `TweakSync` is the
// expensive half: five `useControls` over five full schemas, re-run on every
// App render, which is 3.6 ms of a block frame in a dev profile for a panel
// nobody has opened.
//
// ⚠️ The `<Leva>` element is NOT the expensive half and must not be unmounted
// with it: it is what SUPPRESSES leva's own always-visible panel. leva's
// `useRenderRoot` injects `#leva__root` into the body the first time a
// `useControls` consumer mounts while no `<Leva>` has claimed the root, and
// that injected panel wears leva's own skin, sits 10 px from the top right
// over CELL·03, and has no toggle. The suppressor therefore stays mounted and
// is memoized instead; what the backtick ARMS is the bridge.

import { act, cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import {
  afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi,
} from 'vitest';

// A partial mock: leva's real `<Leva>` still draws, so the DOM assertions
// below are about the real panel — only `useControls` is wrapped, and it is
// wrapped because it is the one call `Tweaks` makes on every render. Its call
// count IS this component's render count, and `Tweaks` is the only consumer
// mounted in this file.
vi.mock('leva', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    useControls: vi.fn(actual.useControls as (...args: never[]) => unknown),
  };
});

import { useControls } from 'leva';
import Tweaks from '../src/Tweaks';
import {
  resetTweaksPanelForTest,
  toggleTweaksPanel,
  tweaksPanelSnapshot,
  useTweaksPanel,
} from '../src/tweaks-panel';

function backtick(target: EventTarget = window) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: '`', bubbles: true,
    }));
  });
}

/** A reader of the panel state, so a test can watch what App would see. */
function Armed() {
  const panel = useTweaksPanel();
  return <span data-armed={panel.armed} data-shown={panel.shown} />;
}

const controls = useControls as unknown as ReturnType<typeof vi.fn>;

// No test leaves a timer armed. Every `window.setTimeout` armed while this
// file runs is recorded until it fires or is cleared, and a test that has
// cleaned up must leave none. A timer still armed when the file ends can fire
// after vitest has torn jsdom down, and one that calls into React (leva's
// does, see `letOpenPanelSettle`) then throws `window is not defined`: an
// uncaught error that fails the run with every test green. Whether it fires
// before the worker exits depends on how busy the machine is; whether it is
// still armed does not.
const armed = new Map<unknown, string>();
let realSetTimeout: typeof window.setTimeout;
let realClearTimeout: typeof window.clearTimeout;

beforeAll(() => {
  realSetTimeout = window.setTimeout;
  realClearTimeout = window.clearTimeout;
  window.setTimeout = ((
    handler: (...args: unknown[]) => void,
    delay?: number,
    ...args: unknown[]
  ) => {
    const site = (new Error().stack?.split('\n')[2] ?? '').trim()
      .replace(/^at .*node_modules\//, '');
    const id = realSetTimeout(() => { armed.delete(id); handler(...args); }, delay);
    armed.set(id, `${delay ?? 0} ms from ${site}`);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((id?: number) => {
    armed.delete(id);
    realClearTimeout(id);
  }) as typeof window.clearTimeout;
});
afterAll(() => {
  window.setTimeout = realSetTimeout;
  window.clearTimeout = realClearTimeout;
});

beforeEach(() => { resetTweaksPanelForTest(); controls.mockClear(); });
afterEach(() => {
  cleanup();
  resetTweaksPanelForTest();
  const left = [...armed.values()];
  armed.clear();
  expect(left, 'timers still armed once the test has cleaned up').toEqual([]);
});

/**
 * leva's title bar carries a filter field whose mount effect passes '' through
 * `debounce(setFilter, 250)`: a 250 ms `window.setTimeout` that unmounting
 * does not clear, and whose callback is a state setter on the panel's root.
 * A test that opens the panel lets that timer run out here, inside `act`,
 * while the page is still alive. The wait is armed after leva's with the same
 * delay, so it cannot resolve before leva's has fired.
 */
const LEVA_FILTER_DEBOUNCE_MS = 250;
async function letOpenPanelSettle() {
  await act(() => new Promise<void>((resolve) => {
    setTimeout(resolve, LEVA_FILTER_DEBOUNCE_MS);
  }));
}

describe('the dev panel is armed by the backtick', () => {
  it('starts disarmed on an ordinary page', () => {
    render(<Armed />);
    expect(document.querySelector('[data-armed="true"]')).toBeNull();
    expect(tweaksPanelSnapshot()).toEqual({ armed: false, shown: false });
  });

  it('arms and opens on the first backtick, and toggles after it', () => {
    render(<Armed />);

    backtick();
    expect(tweaksPanelSnapshot()).toEqual({ armed: true, shown: true });
    expect(document.querySelector('[data-armed="true"][data-shown="true"]'))
      .not.toBeNull();

    // Closing does not disarm: the bridge stays mounted once someone has
    // asked for it, so a second open is instant and the knobs hold.
    backtick();
    expect(tweaksPanelSnapshot()).toEqual({ armed: true, shown: false });
  });

  it('leaves the backtick to a field the visitor is typing in', () => {
    render(<Armed />);
    const input = document.createElement('input');
    document.body.appendChild(input);

    backtick(input);

    expect(tweaksPanelSnapshot().armed).toBe(false);
    input.remove();
  });

  it('is armed and open from the first frame with ?dev=1', () => {
    resetTweaksPanelForTest('?dev=1');
    render(<Armed />);
    expect(tweaksPanelSnapshot()).toEqual({ armed: true, shown: true });
  });
});

describe('the leva root is claimed whether or not the panel is open', () => {
  it('draws no panel at rest and injects none of leva\'s own', () => {
    render(<Tweaks />);
    // `<Leva hidden>` renders null, so the closed panel is not DOM at all…
    expect(document.getElementById('leva__root')).toBeNull();
    expect(document.querySelector('[class*="leva"]')).toBeNull();
  });

  it('draws the panel when the store says it is open', async () => {
    // The panel reads ONE state, and it is not its own: App has to know when
    // the visitor asked, so that it can mount the bridge in the same gesture.
    render(<Tweaks />);
    act(() => { toggleTweaksPanel(); });
    expect(document.querySelector('[class*="leva"]')).not.toBeNull();
    await letOpenPanelSettle();
  });
});

describe('the panel is not App\'s to re-render', () => {
  it('holds its render while its parent re-renders around it', async () => {
    // `Tweaks` is App's first child and takes no props, so unmemoized it
    // re-ran — and re-registered its control with leva — on every App render:
    // once a block, plus every mempool tick, health poll and peers poll.
    let bump = () => {};
    function Parent() {
      const [, setTick] = useState(0);
      bump = () => setTick((t) => t + 1);
      return <Tweaks />;
    }
    render(<Parent />);
    const atRest = controls.mock.calls.length;
    expect(atRest).toBeGreaterThanOrEqual(1);

    act(() => { bump(); });
    act(() => { bump(); });

    expect(controls.mock.calls.length).toBe(atRest);

    // …and it still answers the store, which is the only thing that may
    // change what it draws.
    act(() => { toggleTweaksPanel(); });
    expect(controls.mock.calls.length).toBeGreaterThan(atRest);
    await letOpenPanelSettle();
  });
});
