import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba } from '@cknerv/ui';
import type { StageBand } from './stage-view-offset';

/** `data-*` hooks, so each notice keeps its own handle for tests and probes. */
type DataHooks = Readonly<Record<`data-${string}`, string | boolean>>;

/** The notice's widest measure, and what it keeps clear of a band's sides. */
const STAGE_NOTICE_MAX_WIDTH_PX = 420;
const STAGE_NOTICE_SIDE_PX = 24;

/**
 * WHERE THE NOTICE STANDS WHILE A PHONE'S SHEET COVERS PART OF THE STAGE: at
 * the centre of the band the sheet leaves (`phoneSheetBand`, the band the
 * picture slides into), no wider than that band less its sides. Without a band
 * it stands where it always has — the centre of the page.
 *
 * The page's centre is not the stage's once a sheet stands beside it: on a
 * phone on its side (852×393, a 360 px sheet at x 433) the centred notice
 * stood across the sheet's edge, half of it under the sheet.
 */
export function stageNoticePlacement(band: StageBand): { left: number; top: number; maxWidth: number } {
  return {
    left: (band.left + band.right) / 2,
    top: (band.top + band.bottom) / 2,
    maxWidth: Math.max(0, Math.min(STAGE_NOTICE_MAX_WIDTH_PX, band.right - band.left - 2 * STAGE_NOTICE_SIDE_PX)),
  };
}

/**
 * The band of the stage a phone's open sheet leaves, handed down by the page
 * that knows where its sheet stands (App); `null` — the default, and every
 * page with no sheet open — is the whole page.
 */
export const StageNoticeBand = createContext<StageBand | null>(null);

/**
 * The page's one frame for "the stage is not there": a system line in the
 * danger register, one sentence, and RELOAD, at the centre of the stage and
 * above everything the HUD draws.
 *
 * It has two tenants, and they share this spelling because they say the same
 * kind of thing — the scene is gone and the sure way back is a reload: the GL
 * context the browser took back (`GlContextLostNotice`), and a render error
 * after the boot shell has left (`RenderFaultNotice`). `role="alert"`: either
 * one arrives unbidden, in the middle of a page the reader was watching.
 */
export function StageNotice({ heading, children, frame, reload, band = null }: {
  heading: string;
  children: ReactNode;
  frame: DataHooks;
  reload: DataHooks;
  /** The band of the stage a phone's sheet leaves, when one stands. */
  band?: StageBand | null;
}) {
  // Off a phone's sheet the page's centre, as it always was; beside or over
  // one, the centre of the band the sheet leaves.
  const placed: CSSProperties = band === null
    ? { left: '50%', top: '50%', maxWidth: 'min(420px, calc(100vw - 48px))' }
    : stageNoticePlacement(band);
  return (
    <div
      {...frame}
      role="alert"
      style={{
        position: 'fixed',
        left: placed.left,
        top: placed.top,
        zIndex: 14,
        transform: 'translate(-50%, -50%)',
        maxWidth: placed.maxWidth,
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
        {heading}
      </div>
      <div style={{ marginTop: 6 }}>
        {children}
      </div>
      <button
        type="button"
        className="cknerv-hud-control-button cknerv-touch-target"
        {...reload}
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

/** The stage is gone and nothing else on the page can say so: the HUD is DOM
 *  and goes on reading the chain perfectly over a black canvas. */
export function GlContextLostNotice() {
  // A notice in the middle of a page the reader was watching: with a phone's
  // sheet open, the middle of what the sheet leaves of the stage.
  const band = useContext(StageNoticeBand);
  return (
    <StageNotice
      heading="THE GPU RECLAIMED THE STAGE"
      frame={{ 'data-gl-context': 'lost' }}
      reload={{ 'data-gl-context-reload': true }}
      band={band}
    >
      The browser took this page's drawing context back — memory
      pressure, a long spell in the background, or another tab. The
      readings above are live and the scene is not.
    </StageNotice>
  );
}

/**
 * What the root error boundary (`startup.tsx`) shows for a render error once
 * the boot shell has left and can no longer carry it. Nothing of the view is
 * left under it — the boundary has replaced the whole tree — so the sentence
 * claims nothing is still live, and the error's own text rides below it.
 *
 * It reaches the boundary inside the view's chunk (`LoadedView.FaultNotice`):
 * this file wears the HUD theme, which the bootstrap entry must not load.
 */
export function RenderFaultNotice({ message }: { message: string }) {
  return (
    <StageNotice
      heading="THE VIEW STOPPED RENDERING"
      frame={{ 'data-render-fault': true }}
      reload={{ 'data-render-fault-reload': true }}
    >
      Something on this page failed while drawing it, and the view cannot
      recover in place.
      <div
        data-render-fault-detail
        style={{ marginTop: 6, color: HUD_COLORS.legendInk, overflowWrap: 'anywhere' }}
      >
        {message}
      </div>
    </StageNotice>
  );
}
