// A value a reader can take away, and the word that says it was taken.
//
// Every long value in the instrument — a lock hash, an owner address, a peer
// id, a payout key — is printed shortened, and on a desktop its whole form
// lived only in a native tooltip, which cannot be selected or copied (B-2).
// A phone's reading plate already copied on a tap and said so on its own label
// line; the byte reader's COPY did the same in its own words. This is that
// acknowledgement once, for every surface that copies: the press puts the
// WHOLE value on the clipboard, and the surface reads `COPIED` — or `BLOCKED`,
// where the browser said no — for one `hold`, then returns to what it said.
// Never a toast: the answer stands where the press was.

import { useCallback, useEffect, useRef, useState } from 'react';

import { HUD_MOTION } from '../components/hud/hudTheme';

/** What a copy says it did. */
export type CopyAcknowledgement = 'COPIED' | 'BLOCKED';

/** How long a copy says what it did: one `hold`, the reader's own. */
export const COPY_ACKNOWLEDGE_MS = HUD_MOTION.hold;

/**
 * Put a value on the clipboard and say what happened. An insecure origin, a
 * headless browser, a permission the reader never granted, a clipboard API
 * that is not there at all: each is `BLOCKED`, on the surface's own face —
 * it never throws under a card.
 */
export async function writeClipboard(text: string): Promise<CopyAcknowledgement> {
  try {
    await navigator.clipboard.writeText(text);
    return 'COPIED';
  } catch {
    return 'BLOCKED';
  }
}

/**
 * The surface's copy, and the word it is saying about the last one (`null`
 * once its `hold` has passed). A second press inside the hold starts the hold
 * again. A leaf's state: only the surface that was pressed re-renders.
 */
export function useCopyAcknowledge(): {
  said: CopyAcknowledgement | null;
  copy: (text: string) => Promise<CopyAcknowledgement>;
} {
  const [said, setSaid] = useState<CopyAcknowledgement | null>(null);
  const timer = useRef<number | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);
  const copy = useCallback(async (text: string) => {
    const word = await writeClipboard(text);
    // A surface that unmounted while the browser was answering has nothing
    // left to say it on.
    if (!alive.current) return word;
    if (timer.current !== null) window.clearTimeout(timer.current);
    setSaid(word);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setSaid(null);
    }, COPY_ACKNOWLEDGE_MS);
    return word;
  }, []);
  return { said, copy };
}
