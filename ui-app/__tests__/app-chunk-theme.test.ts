import { afterEach, describe, expect, it, vi } from 'vitest';
import { HUD_LABEL_FACE } from '@cknerv/ui';
import { HUD_THEME_STYLE_ID } from '../../packages/ui/src/components/hud/hudTheme';

// The view chunk evaluates while the snapshots are still on the wire — the one
// idle stretch of network the page has — and that is where the HUD's label
// face has to start, not in HudOverlay's first passive effect after React has
// committed (report E, E-8). The boot shell's leave waits for the face, capped;
// this is what gives it something to wait for.
describe('the view chunk primes the HUD theme as it evaluates', () => {
  afterEach(() => {
    delete (document as { fonts?: unknown }).fonts;
  });

  it('puts the theme in the document and asks for the label face before anything renders', async () => {
    const load = vi.fn(() => Promise.resolve([]));
    Object.defineProperty(document, 'fonts', { value: { load }, configurable: true });
    document.getElementById(HUD_THEME_STYLE_ID)?.remove();

    await import('../src/App');

    expect(document.getElementById(HUD_THEME_STYLE_ID)).not.toBeNull();
    expect(load).toHaveBeenCalledWith(HUD_LABEL_FACE);
    // Nothing was mounted: the module's own evaluation did it.
    expect(document.querySelector('[data-hud-boot]')).toBeNull();
  });
});
