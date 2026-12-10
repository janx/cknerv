import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import StreamHealthBanner, {
  STREAM_RECOVERED_TITLE,
  streamHealthPresentation,
} from '../../../src/components/hud/StreamHealthBanner';
import type { StreamHealthSummary } from '../../../src/derives/streamHealth.derive';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';

afterEach(cleanup);

function summary(over: Partial<StreamHealthSummary> = {}): StreamHealthSummary {
  return {
    phase: 'retrying',
    affectedChannels: ['chain'],
    lastMessageAgeMs: 4_000,
    attempt: 0,
    nodeFault: null,
    ...over,
  };
}

describe('StreamHealthBanner', () => {
  it('says nothing at all while every channel is live', () => {
    const { container } = render(
      <StreamHealthBanner summary={summary({ phase: 'live', affectedChannels: [] })} />,
    );
    expect(container.querySelector('[data-stream-health-banner]')).toBeNull();
  });

  it('gives each phase its own word', () => {
    const words: Record<string, string> = {};
    for (const phase of ['connecting', 'retrying', 'resyncing', 'stale'] as const) {
      cleanup();
      const { container } = render(
        <StreamHealthBanner summary={summary({ phase })} reducedMotion />,
      );
      const band = container.querySelector('[data-stream-health-banner]');
      expect(band?.getAttribute('data-stream-phase')).toBe(phase);
      words[phase] = band?.textContent ?? '';
    }
    expect(words.connecting).toContain('CONNECTING DATA PLANE');
    expect(words.retrying).toContain('STREAM INTERRUPTED');
    expect(words.resyncing).toContain('RECONCILING SNAPSHOT');
    expect(words.stale).toContain('DATA FROZEN');
  });

  it('draws the frozen frame for the frozen state and for no other', () => {
    for (const phase of ['connecting', 'retrying', 'resyncing'] as const) {
      cleanup();
      const { container } = render(<StreamHealthBanner summary={summary({ phase })} />);
      expect(
        container.querySelector('[data-stream-stale-frame]'),
        `${phase} drew the frozen frame`,
      ).toBeNull();
    }
    cleanup();
    const { container } = render(
      <StreamHealthBanner summary={summary({ phase: 'stale' })} />,
    );
    expect(container.querySelector('[data-stream-stale-frame]')).not.toBeNull();
  });

  it('names the cause when the page knows it, in the same register', () => {
    // The node channel is the one channel the browser has no socket for, so
    // its outage is the one the page can name rather than merely observe.
    const { container } = render(
      <StreamHealthBanner
        summary={summary({
          phase: 'stale',
          affectedChannels: ['chain', 'node'],
          nodeFault: { kind: 'unreachable' },
        })}
        reducedMotion
      />,
    );
    const band = container.querySelector('[data-stream-health-banner]');
    expect(band?.textContent).toContain('NODE UNREACHABLE');
    expect(band?.textContent).not.toContain('DATA FROZEN');
    expect(band?.textContent).toContain('CHAIN + NODE');
    // Same colour, same band, same frame — only the sentence changed.
    expect(container.querySelector('[data-stream-stale-frame]')).not.toBeNull();
    expect(streamHealthPresentation(
      summary({ phase: 'stale', affectedChannels: ['node'], nodeFault: { kind: 'unreachable' } }),
    )?.color).toBe(HUD_COLORS.danger);
  });

  it('names the quarantined view, in the server\'s words and the HUD\'s case', () => {
    const { container } = render(
      <StreamHealthBanner
        summary={summary({
          phase: 'stale',
          affectedChannels: ['node'],
          nodeFault: { kind: 'quarantined', projections: ['cells'] },
        })}
        reducedMotion
      />,
    );
    const band = container.querySelector('[data-stream-health-banner]');
    expect(band?.textContent).toContain('PROJECTION QUARANTINED · CELLS');
    expect(band?.textContent).not.toContain('DATA FROZEN');
    expect(band?.textContent).not.toContain('NODE UNREACHABLE');
    // The frozen register, whole: same hue, same band, same frame.
    expect(streamHealthPresentation(summary({
      phase: 'stale',
      affectedChannels: ['node'],
      nodeFault: { kind: 'quarantined', projections: ['cells'] },
    }))?.color).toBe(HUD_COLORS.danger);
    expect(container.querySelector('[data-stream-stale-frame]')).not.toBeNull();
    // Two views quarantined at once is one sentence, joined the way the
    // channel line joins two channels.
    expect(streamHealthPresentation(summary({
      phase: 'stale',
      affectedChannels: ['node'],
      nodeFault: { kind: 'quarantined', projections: ['cells', 'semantics'] },
    }))?.title).toBe('PROJECTION QUARANTINED · CELLS + SEMANTICS');
  });

  it('keeps DATA FROZEN when the node is not the reason', () => {
    // A frozen socket with a healthy node is still the consequence, and the
    // consequence is all the page can honestly claim.
    expect(streamHealthPresentation(
      summary({ phase: 'stale', affectedChannels: ['chain', 'cells'] }),
    )?.title).toBe('DATA FROZEN');
    // …and a node channel that is merely one of several RETRYING channels does
    // not borrow the frozen word either: the override is the frozen register's.
    expect(streamHealthPresentation(
      summary({ phase: 'retrying', affectedChannels: ['node'], nodeFault: { kind: 'unreachable' } }),
    )?.title).toBe('STREAM INTERRUPTED');
    // A node channel present and WELL while another socket froze is DATA
    // FROZEN too: the cause the band names is a cause the channel handed over,
    // not the mere fact that a node channel is subscribed.
    expect(streamHealthPresentation(
      summary({ phase: 'stale', affectedChannels: ['chain', 'node'] }),
    )?.title).toBe('DATA FROZEN');
  });

  it('breathes only while frozen, and never against a reduced-motion visitor', () => {
    const animation = (phase: StreamHealthSummary['phase'], reduced: boolean) => {
      cleanup();
      const { container } = render(
        <StreamHealthBanner summary={summary({ phase })} reducedMotion={reduced} />,
      );
      return (container.querySelector('[data-stream-health-banner]') as HTMLElement)
        ?.style.animation ?? '';
    };
    expect(animation('stale', false)).toContain('cknerv-hud-breathe');
    expect(animation('stale', true)).toBe('');
    expect(animation('retrying', false)).toBe('');
  });

  // C-6: a frozen band that takes the slot after the page arrives AND breathes —
  // the arrival runs beside the breathe instead of replacing it — and the
  // frozen frame around the page comes and goes with the band.
  it('arrives beside its breathe, and takes the frozen frame in and out with it', () => {
    const { container, rerender } = render(
      <StreamHealthBanner summary={summary({ phase: 'stale' })} presence="entering" />,
    );
    const band = () => container.querySelector('[data-stream-health-banner]') as HTMLElement;
    const frame = () => container.querySelector('[data-stream-stale-frame]') as HTMLElement;
    expect(band().style.animation).toBe(
      `cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}, cknerv-hud-breathe ${HUD_MOTION.grow}ms ${HUD_MOTION.loopEase} infinite`,
    );
    expect(frame().style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    rerender(<StreamHealthBanner summary={summary({ phase: 'stale' })} presence="leaving" />);
    expect(band().style.opacity).toBe('0');
    expect(frame().style.opacity).toBe('0');
    expect(frame().style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
  });
});

// C-9: an outage that ends says so — the band reads DATA PLANE LIVE over the
// channels it was about, in nominal, still and frameless — and the frozen
// frame round the page fades as gently as it came, while the band speaks.
describe('StreamHealthBanner — an outage that ends', () => {
  it('reads DATA PLANE LIVE over the channels the outage was about, in nominal, with no breathe', () => {
    const { container } = render(
      <StreamHealthBanner summary={summary({ phase: 'live', affectedChannels: [] })} recovered={['chain', 'cells']} />,
    );
    const band = container.querySelector('[data-stream-health-banner]') as HTMLElement;
    expect(band.dataset.streamRecovered).toBe('true');
    expect(band.querySelector('[data-top-band-title]')?.textContent).toBe(STREAM_RECOVERED_TITLE);
    expect(band.textContent).toContain('CHAIN + CELLS');
    expect(band.style.color).toBe('rgb(' + [1, 3, 5].map((i) => parseInt(HUD_COLORS.nominal.slice(i, i + 2), 16)).join(', ') + ')');
    expect(band.style.animation).toBe('');
    expect(container.querySelector('[data-stream-stale-frame]')).toBeNull();
  });

  it('lets the frozen frame fade on reveal, in its own colour, while the band says the plane is back', () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<StreamHealthBanner summary={summary({ phase: 'stale' })} />);
      const frame = () => container.querySelector('[data-stream-stale-frame]') as HTMLElement | null;
      const border = frame()!.style.border;
      rerender(<StreamHealthBanner summary={summary({ phase: 'live', affectedChannels: [] })} recovered={['cells']} />);
      expect(frame()?.dataset.presence).toBe('leaving');
      expect(frame()?.style.opacity).toBe('0');
      expect(frame()?.style.transition).toBe(`opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`);
      expect(frame()?.style.border).toBe(border);
      act(() => { vi.advanceTimersByTime(HUD_MOTION.reveal); });
      expect(frame()).toBeNull();
      // …and a plane that freezes under a standing band lights it on reveal.
      rerender(<StreamHealthBanner summary={summary({ phase: 'stale' })} />);
      expect(frame()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    } finally {
      vi.useRealTimers();
    }
  });
});
