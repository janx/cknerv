// A value a reader can take away (B-2): the whole value on the clipboard, and
// the word that says so for one hold — one acknowledgement for the phone's
// reading plate, the desktop's rows and the byte reader's COPY.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COPY_ACKNOWLEDGE_MS,
  useCopyAcknowledge,
  writeClipboard,
} from '../../src/hooks/useCopyAcknowledge';
import { HUD_MOTION } from '../../src/components/hud/hudTheme';

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a copy and the word that says what it did', () => {
  it('says COPIED when the browser took the value, and BLOCKED when it would not, never throwing', async () => {
    await expect(writeClipboard('0xabc')).resolves.toBe('COPIED');
    expect(writeText).toHaveBeenCalledWith('0xabc');
    writeText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    await expect(writeClipboard('0xabc')).resolves.toBe('BLOCKED');
    // No clipboard API at all (an insecure origin) is a refusal too.
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    await expect(writeClipboard('0xabc')).resolves.toBe('BLOCKED');
  });

  it('holds its word for one hold, then lets it go; a second press starts the hold again', async () => {
    expect(COPY_ACKNOWLEDGE_MS).toBe(HUD_MOTION.hold);
    vi.useFakeTimers();
    const { result } = renderHook(() => useCopyAcknowledge());
    expect(result.current.said).toBeNull();
    await act(async () => { await result.current.copy('0xwhole'); });
    expect(writeText).toHaveBeenLastCalledWith('0xwhole');
    expect(result.current.said).toBe('COPIED');
    act(() => { vi.advanceTimersByTime(COPY_ACKNOWLEDGE_MS - 1); });
    expect(result.current.said).toBe('COPIED');
    await act(async () => { await result.current.copy('0xwhole'); });
    act(() => { vi.advanceTimersByTime(COPY_ACKNOWLEDGE_MS - 1); });
    expect(result.current.said).toBe('COPIED');
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.said).toBeNull();

    writeText.mockRejectedValueOnce(new Error('no'));
    await act(async () => { await result.current.copy('0xwhole'); });
    expect(result.current.said).toBe('BLOCKED');
    act(() => { vi.advanceTimersByTime(COPY_ACKNOWLEDGE_MS); });
    expect(result.current.said).toBeNull();
  });

  it('says nothing on a surface that left while the browser was answering', async () => {
    let answer: () => void = () => {};
    writeText.mockImplementationOnce(() => new Promise<void>((resolve) => { answer = resolve; }));
    const { result, unmount } = renderHook(() => useCopyAcknowledge());
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.copy('0xwhole'); });
    unmount();
    answer();
    await expect(pending).resolves.toBe('COPIED');
  });
});
