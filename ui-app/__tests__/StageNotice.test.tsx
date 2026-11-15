// The page's one frame for "the stage is not there", and its two tenants.
//
// The GL-loss notice was spelled inline in App until the render-fault notice
// needed the same frame. The pin below holds the extraction to its word: the
// notice draws exactly the DOM App drew before, rendered from App's own JSX
// as it stood (copied verbatim, so the comparison is made by React, not by a
// hand-typed string that would drift from the tokens).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba } from '@cknerv/ui';

import { GlContextLostNotice, RenderFaultNotice } from '../src/StageNotice';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

/** `App.tsx` at 5b1b118f, the GL-loss branch, verbatim. */
function GlContextLostBeforeExtraction() {
  return (
        <div
          data-gl-context="lost"
          role="alert"
          style={{
            position: 'fixed',
            left: '50%',
            top: '50%',
            zIndex: 14,
            transform: 'translate(-50%, -50%)',
            maxWidth: 'min(420px, calc(100vw - 48px))',
            padding: '13px 16px 14px',
            border: `1px solid ${rgba(HUD_COLORS.danger, 0.34)}`,
            background: rgba(HUD_COLORS.stageGround, 0.96),
            boxShadow: `0 8px 28px ${rgba(HUD_COLORS.ground, 0.72)}`,
            color: HUD_COLORS.dim,
            fontFamily: HUD_FONTS.mono,
            fontSize: HUD_TYPE.label,
            letterSpacing: 0.9,
            lineHeight: 1.55,
            textAlign: 'center',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ color: HUD_COLORS.danger, letterSpacing: 1.2 }}>
            THE GPU RECLAIMED THE STAGE
          </div>
          <div style={{ marginTop: 6 }}>
            The browser took this page's drawing context back — memory
            pressure, a long spell in the background, or another tab. The
            readings above are live and the scene is not.
          </div>
          <button
            type="button"
            className="cknerv-hud-control-button cknerv-touch-target"
            data-gl-context-reload
            onClick={() => window.location.reload()}
            style={{
              appearance: 'none',
              marginTop: 9,
              padding: '5px 12px',
              border: 0,
              borderBottom: `1px solid ${rgba(HUD_COLORS.dim, 0.55)}`,
              background: 'transparent',
              color: HUD_COLORS.ink,
              font: `400 ${HUD_TYPE.label}px/1.4 ${HUD_FONTS.mono}`,
              letterSpacing: 1.2,
              cursor: 'pointer',
            }}
          >
            RELOAD
          </button>
        </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the GL-loss notice', () => {
  it('draws exactly the DOM App drew inline before the frame was shared', () => {
    const before = render(<GlContextLostBeforeExtraction />).container.innerHTML;
    cleanup();
    const after = render(<GlContextLostNotice />).container.innerHTML;
    expect(after).toBe(before);
    // The comparison is over something: the frame, its hooks and its words.
    expect(after).toContain('data-gl-context="lost"');
    expect(after).toContain('data-gl-context-reload="true"');
    expect(after).toContain('THE GPU RECLAIMED THE STAGE');
  });

  it('is what App draws when the GPU takes the stage back', () => {
    const app = source('src/App.tsx');
    expect(app).toContain('{glContextLost ? <GlContextLostNotice /> : null}');
    expect(app).not.toContain('data-gl-context="lost"');
  });
});

describe('the render-fault notice', () => {
  it('says what happened, carries the error\'s own text, and offers RELOAD', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const { container } = render(<RenderFaultNotice message="Cannot read properties of undefined" />);

    const notice = container.querySelector('[data-render-fault]');
    expect(notice?.getAttribute('role')).toBe('alert');
    expect(notice?.textContent).toContain('THE VIEW STOPPED RENDERING');
    expect(container.querySelector('[data-render-fault-detail]')?.textContent)
      .toBe('Cannot read properties of undefined');

    const button = container.querySelector('button[data-render-fault-reload]') as HTMLButtonElement;
    expect(button.textContent).toBe('RELOAD');
    fireEvent.click(button);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('wears the same frame as the GL-loss notice', () => {
    const gl = render(<GlContextLostNotice />).container.querySelector('[role="alert"]') as HTMLElement;
    const fault = render(<RenderFaultNotice message="x" />).container.querySelector('[data-render-fault]') as HTMLElement;
    expect(fault.getAttribute('style')).toBe(gl.getAttribute('style'));
    expect(fault.querySelector('button')?.getAttribute('style'))
      .toBe(gl.querySelector('button')?.getAttribute('style'));
  });

  it('reaches the boundary inside each view\'s chunk, never through the bootstrap entry', () => {
    // The notice wears the HUD theme; the entry's whole budget is that it
    // does not load it.
    const startup = source('src/startup.tsx');
    expect(startup).not.toMatch(/from '\.\/StageNotice'/);
    expect(startup).not.toMatch(/import\('\.\/StageNotice'\)/);
    expect(startup).not.toMatch(/from '@cknerv\/ui'/);
    expect(startup).toContain('FaultNotice: app.RenderFaultNotice');
    expect(startup).toContain('FaultNotice: module.RenderFaultNotice');
    for (const view of ['App', 'ProtocolEventLab', 'CellIdentityProofLab', 'CellRelicLab', 'CellFormLab']) {
      expect(source(`src/${view}.tsx`), view)
        .toContain("export { RenderFaultNotice } from './StageNotice';");
    }
  });
});
