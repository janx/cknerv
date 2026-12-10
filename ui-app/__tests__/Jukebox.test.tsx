import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HUD_FONTS, HUD_MOTION, HUD_TYPE } from '@cknerv/ui';
import Jukebox, {
  DEFAULT_JUKEBOX_PLAYBACK_MODE,
  DEFAULT_JUKEBOX_TRACK_ID,
  JUKEBOX_CHIP_HEIGHT_PX,
  JUKEBOX_MODULE_CODE,
  JUKEBOX_PANEL_WIDTH_PX,
  JUKEBOX_PLAYER_HEIGHT_PX,
  JUKEBOX_PLAYBACK_MODES,
  JUKEBOX_TRACKS,
  JUKEBOX_UNREACHABLE_AFTER_MS,
  jukeboxLoadState,
  jukeboxSaidState,
  KOMM_VOCAL_FADE_START_MS,
  KOMM_VOCAL_LOOP_AT_MS,
  SOUNDCLOUD_NATIVE_PLAYER_HEIGHT_PX,
  SOUNDCLOUD_PLAYER_SCALE,
} from '../src/Jukebox';
import { SOUNDCLOUD_WIDGET_ORIGIN } from '../src/soundcloud-widget';

const OPEN_LABEL = 'Open Jukebox and play default SoundCloud track';
const MICHELLE_TRACK = JUKEBOX_TRACKS[0];
const ARIANNE_TRACK = JUKEBOX_TRACKS[1];
const JOSETO_ARC_PIANO_TRACK = JUKEBOX_TRACKS[2];
const SHEET_MUSIC_BOSS_TRACK = JUKEBOX_TRACKS[3];

interface WidgetMessage {
  method: string;
  value?: unknown;
}

/** The player as the browser presents it: an iframe whose `contentWindow`
 *  takes JSON strings and answers with `message` events from SoundCloud's
 *  origin. The old fake stood in for the vendor script's widget object; there
 *  is no script to fake any more, so this one stands where the boundary
 *  actually is — at the window the client speaks across. It answers the two
 *  getters the way the real widget does (under the getter's own name, with
 *  the volume it was last given), which is what makes the fade and loop
 *  behaviour below a test of the whole round trip rather than of a stub. */
function connectPlayer(frame: HTMLIFrameElement, initialVolume = 80) {
  const source = frame.contentWindow as Window;
  const sent: WidgetMessage[] = [];
  let volume = initialVolume;
  let position = 0;

  const receive = (method: string, value?: unknown) => {
    window.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ method, value }),
      origin: SOUNDCLOUD_WIDGET_ORIGIN,
      source,
    }));
  };

  const postMessage = vi.fn((data: string) => {
    const message = JSON.parse(data) as WidgetMessage;
    sent.push(message);
    if (message.method === 'setVolume') volume = message.value as number;
    if (message.method === 'seekTo') position = message.value as number;
    if (message.method === 'getVolume') receive('getVolume', volume);
    if (message.method === 'getPosition') receive('getPosition', position);
  });
  vi.spyOn(source, 'postMessage').mockImplementation(
    postMessage as unknown as Window['postMessage'],
  );

  return {
    postMessage,
    sent,
    /** Every value the page has sent under one method, in order. */
    calls: (method: string) => sent
      .filter((message) => message.method === method)
      .map((message) => message.value),
    ready: () => receive('ready', null),
    emit: receive,
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Jukebox', () => {
  it('defines the four named tracks and preserves their sources', () => {
    expect(JUKEBOX_TRACKS.map((track) => track.id)).toEqual([
      'michelle-vocal',
      'arianne-vocal',
      'joseto-arc-piano',
      'sheet-music-boss-piano',
    ]);
    expect(JUKEBOX_TRACKS.map((track) => track.name)).toEqual([
      'Vocal A',
      'Vocal B',
      'Piano A',
      'Piano B',
    ]);
    expect(ARIANNE_TRACK.trackUrl).toBe(
      'https://soundcloud.com/wisdomdawn/25-komm-susser-tod-come-sweet-death-arianne',
    );
    expect(ARIANNE_TRACK.embedUrl).toContain('tracks%2F9463141');
    expect(ARIANNE_TRACK.fadeStartMs).toBe(KOMM_VOCAL_FADE_START_MS);
    expect(ARIANNE_TRACK.loopAtMs).toBe(KOMM_VOCAL_LOOP_AT_MS);
    expect(JOSETO_ARC_PIANO_TRACK.trackUrl).toBe(
      'https://soundcloud.com/joseto-arc/evangelion-tsubasa-wo-kudasai?utm_source=clipboard&utm_medium=text&utm_campaign=social_sharing',
    );
    expect(JOSETO_ARC_PIANO_TRACK.embedUrl).toContain(
      'tracks%2F499687749',
    );
    expect(SHEET_MUSIC_BOSS_TRACK.trackUrl).toBe(
      'https://soundcloud.com/makka-pakka-915586059/komm-suesser-tod-the-end-of',
    );
    expect(SHEET_MUSIC_BOSS_TRACK.embedUrl).toContain(
      'tracks%2F1921367153',
    );
    // Every player is served from the one origin the widget client will
    // accept a message from, and addresses its own messages to.
    expect(JUKEBOX_TRACKS.every((track) => (
      track.embedUrl.startsWith(`${SOUNDCLOUD_WIDGET_ORIGIN}/`)
    ))).toBe(true);
  });

  it('loads no third-party content until clicked, then requests default autoplay', () => {
    const { container } = render(<Jukebox />);
    const opener = screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    });

    expect(DEFAULT_JUKEBOX_TRACK_ID).toBe(MICHELLE_TRACK.id);
    expect(JUKEBOX_TRACKS).toHaveLength(4);
    expect(JUKEBOX_TRACKS.every((track) => (
      track.embedUrl.includes('auto_play=true')
    ))).toBe(true);
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(opener.textContent).toContain('BGM');
    expect(container.querySelector('.cknerv-top-bar-action-label')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();

    fireEvent.click(opener);

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    for (const track of JUKEBOX_TRACKS) {
      expect(screen.getByText(track.name)).toBeTruthy();
      expect(screen.getByRole('button', {
        name: `Select ${track.name}`,
      })).toBeTruthy();
    }
    const frame = screen.getByTitle(
      MICHELLE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    expect(opener.isConnected).toBe(false);
    expect(screen.queryByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', {
      name: 'Close Jukebox player',
    }));
    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      MICHELLE_TRACK.id,
    );
    expect(frame.getAttribute('src')).toBe(MICHELLE_TRACK.embedUrl);
    expect(frame.getAttribute('loading')).toBe('eager');
    expect(frame.getAttribute('referrerpolicy')).toBe(
      'strict-origin-when-cross-origin',
    );
    expect(frame.getAttribute('allow')).toContain('autoplay');
    expect(frame.hasAttribute('autoplay')).toBe(false);
    expect(frame.getAttribute('src')).toContain('auto_play=true');
    expect(frame.getAttribute('src')).toContain('show_artwork=false');
    expect(frame.getAttribute('src')).toContain('show_playcount=false');
    expect(frame.getAttribute('src')).toContain('sharing=false');
    expect(panel.getAttribute('data-jukebox-autoplay')).toBe('requested');
    expect(panel.getAttribute('data-jukebox-loop')).toBe('infinite');
    expect(DEFAULT_JUKEBOX_PLAYBACK_MODE).toBe('single');
    expect(panel.getAttribute('data-jukebox-playback-mode')).toBe('single');
    expect(JUKEBOX_PLAYBACK_MODES.map((mode) => mode.id)).toEqual([
      'single',
      'random',
    ]);
    expect(screen.getByRole('button', {
      name: 'Repeat selected track indefinitely',
    }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', {
      name: 'Play tracks randomly indefinitely',
    }).getAttribute('aria-pressed')).toBe('false');
    expect(frame.getAttribute('src')).toContain('visual=false');
    expect(frame.getAttribute('src')).toContain('show_comments=false');
    expect(frame.getAttribute('src')).not.toContain('youtube.com');
    expect(frame.hasAttribute('allowfullscreen')).toBe(false);
    expect(container.querySelectorAll('iframe')).toHaveLength(1);

    expect(screen.getByRole('button', {
      name: MICHELLE_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', {
      name: ARIANNE_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', {
      name: SHEET_MUSIC_BOSS_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('false');
  });

  it('speaks to the player itself, after it says ready, and loops a finished track', () => {
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    const frame = screen.getByTitle(
      MICHELLE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    const player = connectPlayer(frame);
    fireEvent.load(frame);

    // Nothing may be said to a widget that has not announced itself; the
    // four registrations wait for `ready` and then go out in order.
    expect(player.sent).toEqual([]);
    player.ready();
    expect(player.calls('addEventListener')).toEqual([
      'playProgress',
      'seek',
      'play',
      'finish',
      // …and `pause`, which takes PLAYING back (T24c, D-6).
      'pause',
    ]);

    player.emit('play', { currentPosition: 0 });
    player.emit('finish');

    expect(player.calls('pause')).toHaveLength(1);
    expect(player.calls('setVolume')).toEqual([0, 80]);
    expect(player.calls('seekTo')).toEqual([0]);
    expect(player.calls('play')).toHaveLength(1);
    // The whole point of the exercise: no vendor script ever enters the page.
    expect(document.querySelector('script[src*="soundcloud"]')).toBeNull();
  });

  it('plays a different random track after every finish', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    fireEvent.click(screen.getByRole('button', {
      name: 'Play tracks randomly indefinitely',
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const michelleFrame = screen.getByTitle(
      MICHELLE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    const michelle = connectPlayer(michelleFrame);
    fireEvent.load(michelleFrame);
    michelle.ready();

    act(() => michelle.emit('finish'));

    expect(panel.getAttribute('data-jukebox-playback-mode')).toBe('random');
    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      ARIANNE_TRACK.id,
    );
    expect(michelle.calls('pause')).toHaveLength(1);
    expect(michelle.calls('seekTo')).toEqual([]);
    // The player being left behind is told to stop listening, once per event.
    expect(michelle.calls('removeEventListener')).toEqual([
      'playProgress',
      'seek',
      'play',
      'finish',
      'pause',
    ]);

    const arianneFrame = screen.getByTitle(
      ARIANNE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    const arianne = connectPlayer(arianneFrame);
    fireEvent.load(arianneFrame);
    arianne.ready();
    act(() => arianne.emit('finish'));

    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      MICHELLE_TRACK.id,
    );
    expect(arianne.calls('pause')).toHaveLength(1);
    expect(arianne.calls('seekTo')).toEqual([]);
    // A retired player hears nothing further: its listener is gone with it.
    expect(michelle.calls('pause')).toHaveLength(1);
  });

  it('fades the Arianne track from 5:55 and loops it at 6:00', () => {
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    fireEvent.click(screen.getByRole('button', {
      name: ARIANNE_TRACK.selectorLabel,
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const frame = screen.getByTitle(
      ARIANNE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    expect(panel.getAttribute('data-jukebox-fade-start-ms')).toBe(
      String(KOMM_VOCAL_FADE_START_MS),
    );
    expect(panel.getAttribute('data-jukebox-loop-at-ms')).toBe(
      String(KOMM_VOCAL_LOOP_AT_MS),
    );
    const player = connectPlayer(frame, 80);
    fireEvent.load(frame);
    player.ready();

    player.emit('playProgress', {
      currentPosition: KOMM_VOCAL_FADE_START_MS,
    });
    player.emit('playProgress', { currentPosition: 357_500 });
    expect(player.calls('setVolume').at(-1)).toBe(40);

    player.emit('playProgress', {
      currentPosition: KOMM_VOCAL_LOOP_AT_MS,
    });
    expect(player.calls('pause')).toHaveLength(1);
    expect(player.calls('setVolume')).toContain(0);
    expect(player.calls('seekTo')).toEqual([0]);
    expect(player.calls('setVolume').at(-1)).toBe(80);
    expect(player.calls('play')).toHaveLength(1);
  });

  it('uses the Arianne cutoff as the next-track point in random mode', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    fireEvent.click(screen.getByRole('button', {
      name: ARIANNE_TRACK.selectorLabel,
    }));
    fireEvent.click(screen.getByRole('button', {
      name: 'Play tracks randomly indefinitely',
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const frame = screen.getByTitle(
      ARIANNE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    const player = connectPlayer(frame, 80);
    fireEvent.load(frame);
    player.ready();

    act(() => player.emit('playProgress', {
      currentPosition: KOMM_VOCAL_FADE_START_MS,
    }));
    act(() => player.emit('playProgress', {
      currentPosition: KOMM_VOCAL_LOOP_AT_MS,
    }));

    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      MICHELLE_TRACK.id,
    );
    expect(player.calls('setVolume').at(-1)).toBe(80);
    expect(player.calls('pause')).toHaveLength(1);
    expect(player.calls('seekTo')).toEqual([]);
    expect(player.calls('play')).toEqual([]);
  });

  it('switches to the piano version by replacing, not stacking, players', () => {
    const { container } = render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const michelleFrame = screen.getByTitle(MICHELLE_TRACK.frameTitle) as HTMLIFrameElement;
    // READY is the widget's own word (T24c): the frame's `load` is not it.
    act(() => connectPlayer(michelleFrame).ready());
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('true');

    fireEvent.click(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }));

    const pianoFrame = screen.getByTitle(
      JOSETO_ARC_PIANO_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    expect(michelleFrame.isConnected).toBe(false);
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
    expect(pianoFrame.getAttribute('src')).toBe(
      JOSETO_ARC_PIANO_TRACK.embedUrl,
    );
    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      JOSETO_ARC_PIANO_TRACK.id,
    );
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('false');
    expect(panel.textContent).toContain('SOUNDCLOUD CONNECTING');

    expect(screen.getByRole('button', {
      name: MICHELLE_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.load(pianoFrame);
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('false');
    act(() => connectPlayer(pianoFrame).ready());
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('true');
    expect(panel.textContent).toContain('SOUNDCLOUD READY');
  });

  it('contains SoundCloud teardown errors while switching tracks', () => {
    const iframeConnectionStates: boolean[] = [];
    const { container } = render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));

    const michelleFrame = screen.getByTitle(
      MICHELLE_TRACK.frameTitle,
    ) as HTMLIFrameElement;
    const player = connectPlayer(michelleFrame);
    fireEvent.load(michelleFrame);
    player.ready();
    // The failure this guards is the one SoundCloud actually produced: the
    // frame's window torn out from under a message still being sent.
    player.postMessage.mockImplementation(() => {
      iframeConnectionStates.push(michelleFrame.isConnected);
      throw new TypeError(
        "Cannot read properties of null (reading 'postMessage')",
      );
    });

    fireEvent.click(screen.getByRole('button', {
      name: ARIANNE_TRACK.selectorLabel,
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    expect(iframeConnectionStates).toEqual([true, true, true, true, true]);
    expect(panel.getAttribute('data-jukebox-selected-track')).toBe(
      ARIANNE_TRACK.id,
    );
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
    expect(screen.getByTitle(ARIANNE_TRACK.frameTitle)).toBeTruthy();
  });

  it('reports readiness without claiming that playback started', () => {
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));

    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const frame = screen.getByTitle(MICHELLE_TRACK.frameTitle);
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('false');
    expect(panel.textContent).toContain('SOUNDCLOUD CONNECTING');
    expect(panel.textContent).not.toContain('PLAYING');

    // The frame loading is not the widget being there (an error page loads).
    const player = connectPlayer(frame as HTMLIFrameElement);
    fireEvent.load(frame);
    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('false');
    expect(panel.textContent).toContain('SOUNDCLOUD CONNECTING');

    act(() => player.ready());

    expect(panel.getAttribute('data-jukebox-frame-ready')).toBe('true');
    expect(panel.textContent).toContain('SOUNDCLOUD READY');
    expect(panel.textContent).not.toContain('PLAYING');
  });

  // T24c (D-6): the head says what the WIDGET says — READY on its `ready`,
  // PLAYING on its `play` and back on its `pause` — and a widget silent past
  // four holds is a designed notice, not the browser's error page inverted.
  describe('honest status, from the widget', () => {
    it('orders its four words: nothing heard, heard, playing, and silent too long', () => {
      expect(jukeboxLoadState(false, false, false)).toBe('connecting');
      expect(jukeboxLoadState(false, false, true)).toBe('unreachable');
      expect(jukeboxLoadState(true, false, true)).toBe('ready');
      expect(jukeboxLoadState(true, true, false)).toBe('playing');
      // A play the panel heard before `ready` is not a reading of anything.
      expect(jukeboxLoadState(false, true, false)).toBe('connecting');
      expect(JUKEBOX_UNREACHABLE_AFTER_MS).toBe(4 * HUD_MOTION.hold);
    });

    // U-28: against the real player `ready` came 4,282 ms and 4,862 ms after
    // the panel opened. A window inside that called a healthy player
    // UNREACHABLE and then took it back.
    it('never calls a healthy player unreachable: the slowest answer seen stands well inside the window', () => {
      vi.useFakeTimers();
      const slowestAnswerMs = 4_862;
      const { container } = render(<Jukebox />);
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
      const frame = container.querySelector('iframe') as HTMLIFrameElement;
      const player = connectPlayer(frame);
      fireEvent.load(frame);
      const read = () => panel.querySelector('[data-jukebox-load-state]')?.getAttribute('data-jukebox-load-state');
      const states: Array<string | null | undefined> = [];
      // Read every 100 ms, as the live gate does, until the widget answers…
      for (let ms = 100; ms <= slowestAnswerMs; ms += 100) {
        act(() => { vi.advanceTimersByTime(100); });
        states.push(read());
      }
      act(() => { vi.advanceTimersByTime(slowestAnswerMs % 100); });
      act(() => player.ready());
      // …and on past the window: an answer that came is never taken back.
      for (let ms = slowestAnswerMs; ms <= JUKEBOX_UNREACHABLE_AFTER_MS + 1_000; ms += 100) {
        act(() => { vi.advanceTimersByTime(100); });
        states.push(read());
      }
      expect(states).not.toContain('unreachable');
      expect(states.at(-1)).toBe('ready');
      expect(container.querySelector('[data-jukebox-unreachable]')).toBeNull();
      // The window leaves the slowest answer seen nearly as much room again.
      expect(JUKEBOX_UNREACHABLE_AFTER_MS - slowestAnswerMs).toBeGreaterThan(slowestAnswerMs * 0.9);
    });

    it('says PLAYING on the widget\'s play, takes it back on its pause, and holds it through its own loop', () => {
      render(<Jukebox />);
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
      const state = () => panel.querySelector('[data-jukebox-load-state]')?.getAttribute('data-jukebox-load-state');
      const player = connectPlayer(screen.getByTitle(MICHELLE_TRACK.frameTitle) as HTMLIFrameElement);
      act(() => player.ready());
      expect(state()).toBe('ready');
      act(() => player.emit('play', { currentPosition: 0 }));
      expect(state()).toBe('playing');
      expect(panel.textContent).toContain('SOUNDCLOUD PLAYING');
      act(() => player.emit('pause'));
      expect(state()).toBe('ready');
      act(() => player.emit('play', { currentPosition: 0 }));
      // The single-track loop pauses on its way back to 0:00; that is not a stop.
      act(() => player.emit('finish'));
      act(() => player.emit('pause'));
      expect(state()).toBe('playing');
    });

    it('names SoundCloud unreachable when its widget stays silent four holds, and lets a late answer take it back', () => {
      vi.useFakeTimers();
      const { container } = render(<Jukebox />);
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
      const frame = container.querySelector('iframe') as HTMLIFrameElement;
      const player = connectPlayer(frame);
      // The frame loading is not the widget answering: an error page loads too.
      fireEvent.load(frame);
      act(() => { vi.advanceTimersByTime(JUKEBOX_UNREACHABLE_AFTER_MS - 1); });
      expect(panel.textContent).toContain('SOUNDCLOUD CONNECTING');
      expect(frame.style.opacity).toBe('0');
      act(() => { vi.advanceTimersByTime(1); });
      expect(panel.textContent).toContain('SOUNDCLOUD UNREACHABLE');
      const notice = container.querySelector('[data-jukebox-unreachable]');
      expect(notice?.textContent).toContain('SOUNDCLOUD UNREACHABLE');
      // The player box shows the notice, never what the frame loaded instead.
      expect(frame.style.opacity).toBe('0');

      act(() => player.ready());
      expect(panel.textContent).toContain('SOUNDCLOUD READY');
      expect(container.querySelector('[data-jukebox-unreachable]')).toBeNull();
      expect(frame.style.opacity).toBe('1');
      expect(frame.style.transition).toBe(`opacity ${HUD_MOTION.reveal}ms ${HUD_MOTION.fadeEase}`);
    });

    // U-39: × tears the widget down at the press, so for the whole of the
    // panel's exit the player has no word; the head used to fall back to
    // CONNECTING 28 ms into the fade. A leaving panel says what it said last.
    it('holds the word it said, the notice and the player box while the panel leaves, and asks the widget again on the next open', () => {
      expect(jukeboxSaidState(false, 'connecting', 'playing')).toBe('connecting');
      expect(jukeboxSaidState(true, 'connecting', 'playing')).toBe('playing');
      expect(jukeboxSaidState(true, 'unreachable', 'ready')).toBe('ready');

      vi.useFakeTimers();
      const { container } = render(<Jukebox />);
      const head = () => container.querySelector<HTMLElement>('[data-jukebox-load-state]');
      const notice = () => container.querySelector('[data-jukebox-unreachable]');
      const frame = () => container.querySelector('iframe') as HTMLIFrameElement;
      const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close Jukebox player' }));
      const leaving = () => container.querySelector<HTMLElement>('[data-jukebox-panel]')?.dataset.presence === 'leaving';

      // PLAYING, then ×: the whole exit reads PLAYING over a player box that
      // goes with the panel, not ahead of it.
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      let player = connectPlayer(frame());
      act(() => player.ready());
      act(() => player.emit('play', { currentPosition: 0 }));
      expect(head()?.textContent).toBe('SOUNDCLOUD PLAYING');
      close();
      const said: string[] = [];
      for (let ms = 0; ms < HUD_MOTION.flip; ms += 10) {
        expect(leaving()).toBe(true);
        said.push(`${head()?.getAttribute('data-jukebox-load-state')}|${head()?.textContent}|${frame().style.opacity}|${notice() ? 'notice' : ''}`);
        act(() => { vi.advanceTimersByTime(10); });
      }
      expect(new Set(said)).toEqual(new Set(['playing|SOUNDCLOUD PLAYING|1|']));
      expect(container.querySelector('[data-jukebox-panel]')).toBeNull();

      // A player that was called unreachable and then answered late reads
      // READY; its exit never brings the notice in.
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      expect(head()?.textContent).toBe('SOUNDCLOUD CONNECTING');
      player = connectPlayer(frame());
      act(() => { vi.advanceTimersByTime(JUKEBOX_UNREACHABLE_AFTER_MS); });
      expect(notice()).not.toBeNull();
      act(() => player.ready());
      expect(head()?.textContent).toBe('SOUNDCLOUD READY');
      expect(notice()).toBeNull();
      close();
      expect(leaving()).toBe(true);
      expect(head()?.textContent).toBe('SOUNDCLOUD READY');
      expect(notice()).toBeNull();
      act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
      expect(container.querySelector('[data-jukebox-panel]')).toBeNull();

      // …and a notice that stood stays through the exit instead of vanishing
      // ahead of the panel.
      fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
      act(() => { vi.advanceTimersByTime(JUKEBOX_UNREACHABLE_AFTER_MS); });
      expect(head()?.textContent).toBe('SOUNDCLOUD UNREACHABLE');
      close();
      expect(leaving()).toBe(true);
      expect(head()?.textContent).toBe('SOUNDCLOUD UNREACHABLE');
      expect(notice()).not.toBeNull();
    });
  });

  it('opens its panel in place on reveal and lets it go on flip, the chip coming back after it, on reveal', () => {
    vi.useFakeTimers();
    const { container } = render(<Jukebox />);
    const chip = () => container.querySelector<HTMLElement>('[data-jukebox-trigger]');
    const panel = () => container.querySelector<HTMLElement>('[data-jukebox-panel]');
    // At the first frame the chip arrives with the page.
    expect(chip()?.style.animation).toBe('');

    fireEvent.click(chip()!);
    expect(chip()).toBeNull();
    expect(panel()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    // No backdrop pass under a ground nothing shows through.
    expect(panel()?.style.backdropFilter ?? '').toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Close Jukebox player' }));
    expect(panel()?.dataset.presence).toBe('leaving');
    expect(panel()?.style.opacity).toBe('0');
    expect(panel()?.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    expect(panel()?.getAttribute('aria-hidden')).toBe('true');
    // Never beside it: the two would share the corner's row.
    expect(chip()).toBeNull();
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(panel()).toBeNull();
    expect(chip()?.style.animation).toBe(`cknerv-hud-arrive ${HUD_MOTION.reveal}ms ${HUD_MOTION.enterEase}`);
    expect(document.activeElement).toBe(chip());
  });

  it('docks a compact trigger and player in the bottom-right corner', () => {
    const { container } = render(<Jukebox />);
    const floating = container.querySelector('[data-jukebox]') as HTMLElement;
    const opener = screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    });

    expect(floating.style.position).toBe('fixed');
    // The chip stands over the scene the way a rail does, so it says so: the
    // Cell inspection layout reads this to keep its plates off the chip and to
    // dim the chip under a plate rather than let it print through the
    // transparent CELL SCAN window.
    expect(floating.dataset.hudOcclusion).toBe('true');
    // 14 px inside the SAFE-AREA edge, which is the edge the HUD's rails
    // stand off too (`HudOverlay.tsx`, `ROOT_STYLE`) — an additive `calc`,
    // never `max(14px, env(...))`, which parts from the frame on exactly the
    // screens that cover an edge at all.
    expect(floating.style.right).toMatch(/calc\(\s*14px\s*\+/);
    expect(floating.style.right).toContain('safe-area-inset-right');
    expect(floating.style.bottom).toMatch(/calc\(\s*14px\s*\+/);
    expect(floating.style.bottom).toContain('safe-area-inset-bottom');
    expect(opener.style.height).toBe(`${JUKEBOX_CHIP_HEIGHT_PX}px`);

    fireEvent.click(opener);

    const panel = screen.getByRole('dialog', {
      name: 'SoundCloud Jukebox',
    }) as HTMLElement;
    const player = panel.querySelector('[data-jukebox-player]') as HTMLElement;
    const frame = panel.querySelector('iframe') as HTMLIFrameElement;
    expect(floating.getAttribute('data-jukebox-open')).toBe('true');
    expect(panel.style.position).toBe('relative');
    expect(panel.style.right).toBe('');
    expect(panel.style.bottom).toBe('');
    expect(panel.style.top).toBe('');
    expect(panel.style.left).toBe('');
    expect(panel.style.transform).toBe('');
    expect(JUKEBOX_PANEL_WIDTH_PX).toBe(332);
    expect(panel.style.width).toContain(`${JUKEBOX_PANEL_WIDTH_PX}px`);
    expect(player.style.height).toBe(`${JUKEBOX_PLAYER_HEIGHT_PX}px`);
    expect(frame.getAttribute('height')).toBe(
      String(SOUNDCLOUD_NATIVE_PLAYER_HEIGHT_PX),
    );
    expect(frame.style.transform).toBe(`scale(${SOUNDCLOUD_PLAYER_SCALE})`);
    expect(frame.style.filter).toContain('invert(0.9)');
  });

  it('unmounts the player on close or Escape so audio cannot remain hidden', () => {
    vi.useFakeTimers();
    const { container } = render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    const player = connectPlayer(container.querySelector('iframe') as HTMLIFrameElement);
    act(() => player.ready());
    fireEvent.click(screen.getByRole('button', {
      name: 'Close Jukebox player',
    }));
    // × stops the music at the press; the panel then leaves on the exit's
    // rung (T24c), and the frame goes with it.
    expect(player.calls('pause')).toHaveLength(1);
    expect(container.querySelector('[data-jukebox-panel]')?.getAttribute('data-presence')).toBe('leaving');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('iframe')).toBeNull();
    const restoredOpener = screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    });
    expect(document.activeElement).toBe(restoredOpener);

    fireEvent.click(restoredOpener);
    expect(container.querySelector('iframe')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(container.querySelector('iframe')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
  });

  it('keeps a manual track choice for the current page session', () => {
    vi.useFakeTimers();
    const { container } = render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    fireEvent.click(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }));
    fireEvent.click(screen.getByRole('button', {
      name: 'Close Jukebox player',
    }));
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));

    expect(container.querySelector('iframe')?.getAttribute('src')).toBe(
      JOSETO_ARC_PIANO_TRACK.embedUrl,
    );
  });

  it('opens the currently selected version on SoundCloud', () => {
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));

    const michelleLink = screen.getByRole('link', {
      name: 'Open vocal version by MICHELLE ♥ on SoundCloud',
    });
    expect(michelleLink.getAttribute('href')).toBe(MICHELLE_TRACK.trackUrl);
    expect(michelleLink.getAttribute('target')).toBe('_blank');
    expect(michelleLink.getAttribute('rel')).toBe('noopener noreferrer');

    fireEvent.click(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }));
    expect(screen.getByRole('link', {
      name: 'Open piano version by JOSETO ARC on SoundCloud',
    }).getAttribute('href')).toBe(JOSETO_ARC_PIANO_TRACK.trackUrl);
  });

  it('names itself as a console module instead of hiding behind a glyph', () => {
    render(<Jukebox />);
    const opener = screen.getByRole('button', { name: OPEN_LABEL });

    expect(opener.textContent).toContain('BGM');
    expect(opener.textContent).toContain(JUKEBOX_MODULE_CODE);
    expect(opener.querySelectorAll('.cknerv-jukebox-bar')).toHaveLength(3);
    expect(document.getElementById('cknerv-jukebox-style')).not.toBeNull();
  });

  it('never names a track while the player is closed', () => {
    vi.useFakeTimers();
    const { container } = render(<Jukebox />);
    const opener = screen.getByRole('button', { name: OPEN_LABEL });

    // No timer, no hover and no reopen may put a title on the closed chip.
    act(() => vi.advanceTimersByTime(600_000));
    fireEvent.pointerEnter(opener);
    act(() => vi.advanceTimersByTime(600_000));

    const closedText = [
      container.querySelector('[data-jukebox]')?.textContent ?? '',
      opener.getAttribute('aria-label') ?? '',
      opener.getAttribute('title') ?? '',
    ].join(' ').toUpperCase();
    for (const track of JUKEBOX_TRACKS) {
      expect(closedText).not.toContain(track.artist.toUpperCase());
      expect(closedText).not.toContain(track.name.toUpperCase());
    }
    expect(closedText).not.toContain('TSUBASA');
    expect(closedText).not.toContain('KOMM');
  });

  it('stops attracting for good once the player has been opened', () => {
    vi.useFakeTimers();
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));
    fireEvent.click(screen.getByRole('button', {
      name: 'Close Jukebox player',
    }));
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });

    const opener = screen.getByRole('button', { name: OPEN_LABEL });
    expect(opener.getAttribute('data-jukebox-attract')).toBe('settled');

    act(() => vi.advanceTimersByTime(600_000));
    expect(opener.getAttribute('data-jukebox-attract')).toBe('settled');
  });

  it('ticks the equalizer once per block arrival', () => {
    const { container, rerender } = render(<Jukebox blockPulseAtMs={1_000} />);
    const bars = container.querySelector('.cknerv-jukebox-bars');

    rerender(<Jukebox blockPulseAtMs={1_000} />);
    expect(container.querySelector('.cknerv-jukebox-bars')).toBe(bars);

    rerender(<Jukebox blockPulseAtMs={2_000} />);
    expect(container.querySelector('.cknerv-jukebox-bars')).not.toBe(bars);
  });

  it('speaks in the HUD mono voice, on the HUD ladder, closed and open', () => {
    // Read off the rendered styles, against the tokens: the stack the way the
    // browser serialises `HUD_FONTS.mono`, and the rung each site names.
    const probe = document.createElement('div');
    probe.style.fontFamily = HUD_FONTS.mono;
    const mono = probe.style.fontFamily;
    const rungs = new Set(Object.values(HUD_TYPE).map((size) => `${size}px`));

    const { container } = render(<Jukebox />);
    const floating = container.querySelector('[data-jukebox]') as HTMLElement;
    const opener = screen.getByRole('button', { name: OPEN_LABEL });
    const code = opener.querySelector('.cknerv-jukebox-code') as HTMLElement;
    expect(floating.style.fontFamily).toBe(mono);
    expect(opener.style.fontFamily).toBe(mono);
    expect(opener.style.fontSize).toBe(`${HUD_TYPE.tech}px`);
    expect(code.style.fontSize).toBe(`${HUD_TYPE.micro}px`);

    const closedSizes = [...container.querySelectorAll<HTMLElement>('*')]
      .map((element) => element.style.fontSize)
      .filter((size) => size !== '');

    fireEvent.click(opener);
    const panel = screen.getByRole('dialog', { name: 'SoundCloud Jukebox' });
    const header = panel.firstElementChild as HTMLElement;
    const close = screen.getByRole('button', { name: 'Close Jukebox player' });
    expect(header.style.fontFamily).toBe(mono);
    expect(header.style.fontSize).toBe(`${HUD_TYPE.tech}px`);
    expect(close.style.fontFamily).toBe(mono);
    expect(close.style.fontSize).toBe(`${HUD_TYPE.emphasis}px`);
    for (const control of [
      ...JUKEBOX_PLAYBACK_MODES.map((mode) => mode.selectorLabel),
      ...JUKEBOX_TRACKS.map((track) => track.selectorLabel),
    ]) {
      const button = screen.getByRole('button', { name: control });
      expect(button.style.fontFamily).toBe(mono);
      expect(button.style.fontSize).toBe(`${HUD_TYPE.tech}px`);
    }

    // And nothing anywhere in the module, closed or open, names a face other
    // than the voice or a size between the rungs.
    const elements = [...container.querySelectorAll<HTMLElement>('*')];
    const sizes = [
      ...closedSizes,
      ...elements.map((element) => element.style.fontSize).filter((size) => size !== ''),
    ];
    expect(sizes.length).toBeGreaterThanOrEqual(8);
    expect(sizes.filter((size) => !rungs.has(size))).toEqual([]);
    expect(elements
      .map((element) => element.style.fontFamily)
      .filter((family) => family !== '' && family !== mono)).toEqual([]);
  });

  it('names both loop modes in words, and draws the mark it used to type', () => {
    render(<Jukebox />);
    fireEvent.click(screen.getByRole('button', { name: OPEN_LABEL }));

    // The accessible names, in plain words — they carry "indefinitely", so the
    // drawn mark never has to.
    expect(JUKEBOX_PLAYBACK_MODES.map((mode) => mode.selectorLabel)).toEqual([
      'Repeat selected track indefinitely',
      'Play tracks randomly indefinitely',
    ]);
    for (const mode of JUKEBOX_PLAYBACK_MODES) {
      const button = screen.getByRole('button', { name: mode.selectorLabel });
      expect(button.getAttribute('data-jukebox-mode')).toBe(mode.id);

      // The word, and no character a HUD face cannot draw: `∞` is in none.
      expect(button.textContent?.trim()).toBe(mode.label);
      expect(button.textContent).toMatch(/^[\x20-\x7e]*$/);

      // The mark: drawn, in the button's ink, at the label's size, silent.
      const marks = button.querySelectorAll('svg[data-loop-mark]');
      expect(marks).toHaveLength(1);
      const mark = marks[0] as SVGSVGElement;
      expect(mark.getAttribute('aria-hidden')).toBe('true');
      expect(mark.querySelector('path')?.getAttribute('stroke')).toBe('currentColor');
      expect(mark.style.width).toMatch(/^[\d.]+em$/);
      expect(mark.style.height).toMatch(/^[\d.]+em$/);
    }
    expect(JUKEBOX_PLAYBACK_MODES.map((mode) => mode.label)).toEqual(['SINGLE', 'RANDOM']);
  });

  it('keeps Jukebox interactions inside the floating control', () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <Jukebox />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    fireEvent.click(screen.getByRole('button', {
      name: JOSETO_ARC_PIANO_TRACK.selectorLabel,
    }));
    expect(onParentClick).not.toHaveBeenCalled();
  });
});
