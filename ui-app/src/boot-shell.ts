import {
  failBootPhase,
  getBootSequence,
  markBootShellGone,
  markBootShellStanding,
  subscribeBootSequence,
  type BootPhaseId,
} from '@cknerv/ui/boot';
import { bootPresentation, OPTIONAL_BOOT_MODULES } from './boot-presentation';

export const BOOT_SHELL_ID = 'cknerv-startup';
export const BOOT_SHELL_PHASE_ID = 'cknerv-startup-status';
export const BOOT_SHELL_DETAIL_ID = 'cknerv-startup-detail';
export const BOOT_SHELL_RELOAD_ID = 'cknerv-startup-reload';
const BOOT_SHELL_ERROR_ID = 'cknerv-startup-error';
const BOOT_SHELL_DIAGNOSTICS_ID = 'cknerv-startup-diagnostics';
const BOOT_SHELL_DIAGNOSTICS_WRAP_ID = 'cknerv-startup-diagnostics-wrap';
const BOOT_FADE_MS = 400;

/** The HUD's label face, and how long the shell's leave may wait for it: one
 *  `HUD_MOTION.reveal`. Both are spelled here rather than imported, because
 *  this is the entry chunk and the theme belongs to the view's (`startup.tsx`
 *  keeps the entry from loading it); `boot-shell.test.ts` holds them to
 *  `HUD_LABEL_FACE` and `HUD_MOTION.reveal`. */
export const SHELL_LEAVE_FACE = "500 9px 'Chakra Petch'";
export const SHELL_FACE_WAIT_MS = 260;

/**
 * When the shell may begin to leave: at once (`null`), or when the returned
 * promise settles.
 *
 * The shell fades off a HUD whose every label is set in the label face, and a
 * face that lands after the fade begins re-sets every label inside the one
 * transition meant to present them (report E, E-8). So the leave waits for the
 * face — but the face is a nicety and the handoff is not: a slow load, a load
 * that rejects and a set that throws all release the leave by the cap, and
 * nothing here ever rejects. A face already in (`check`), or a browser with no
 * `FontFaceSet` to ask, leaves at once, exactly as before. The `optional` boot
 * faces and their preload are untouched (`vite-boot-faces.ts`): this waits on
 * a face the view chunk has already asked for, it does not fetch one earlier.
 */
export function shellFaceWait(
  fonts: Pick<FontFaceSet, 'check' | 'load'> | null | undefined,
  query: string = SHELL_LEAVE_FACE,
  capMs: number = SHELL_FACE_WAIT_MS,
): Promise<void> | null {
  if (!fonts) return null;
  try {
    if (fonts.check(query)) return null;
  } catch {
    return null;
  }
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, capMs);
    const settle = () => { clearTimeout(timer); resolve(); };
    try {
      fonts.load(query).then(settle, settle);
    } catch {
      settle();
    }
  });
}

declare global {
  interface Window {
    __cknervBootTakeover?: () => void;
    __cknervBootFault?: (text: string) => boolean;
    __cknervBootCleanup?: () => void;
  }
}

export function installBootShellReadout(now: () => number = () => performance.now()): () => void {
  if (typeof document === 'undefined') return () => {};
  window.__cknervBootTakeover?.();
  const shell = document.getElementById(BOOT_SHELL_ID);
  if (!shell) return () => {};
  // The HUD's count-off waits for this layer to be gone, so the record says it
  // is here — and a page with no layer never claims one, and waits for nothing.
  markBootShellStanding();
  let timer: ReturnType<typeof setInterval> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;
  let destroyed = false;
  let leaveAsked = false;
  const onTransitionEnd = (event: Event): void => {
    if (event.target === shell) destroy();
  };
  const leave = (): void => {
    if (destroyed || shell.dataset.state === 'leaving') return;
    shell.dataset.state = 'leaving';
    shell.setAttribute('aria-hidden', 'true');
    shell.addEventListener('transitionend', onTransitionEnd);
    fadeTimer = setTimeout(destroy, BOOT_FADE_MS + 150);
  };
  const setText = (node: HTMLElement | null, value: string): void => {
    if (node && node.textContent !== value) node.textContent = value;
  };
  const diagnosticText = (): string => {
    const state = getBootSequence();
    const phases = state.phases.map((phase) => `${phase.id.toUpperCase()} ${phase.state.toUpperCase()}`);
    const requests = (state.requests ?? []).map((request) => (
      `${request.kind.toUpperCase()} #${request.attempt} ${request.transport.toUpperCase()} ${request.state.toUpperCase()}`
    ));
    const modules = (state.modules ?? []).map((module) => (
      `${module.id.toUpperCase()} ${module.state.toUpperCase()}`
    ));
    return [...phases, ...requests, ...modules].join(' · ');
  };
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribe?.();
    unsubscribe = null;
    if (timer !== null) clearInterval(timer);
    timer = null;
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    fadeTimer = null;
    shell.removeEventListener('transitionend', onTransitionEnd);
    shell.remove();
    window.__cknervBootCleanup?.();
    const root = document.getElementById('root');
    if (root) {
      root.inert = false;
      root.removeAttribute('inert');
    }
    // Last, once the page under it is released: this is the instant the HUD's
    // count-off starts from (`HudOverlay`), so its first beat lands on a stage
    // with nothing over it.
    markBootShellGone();
  };
  const paint = (): void => {
    const state = getBootSequence();
    const presentation = bootPresentation(state, now());
    const paintMesh = (kind: 'cells' | 'chain'): void => {
      const mesh = document.querySelector<SVGGElement>(`[data-boot-mesh="${kind}"]`);
      if (!mesh) return;
      const value = presentation[kind];
      mesh.dataset.state = value.state;
      mesh.dataset.indeterminate = value.indeterminate ? 'true' : 'false';
      mesh.style.setProperty('--boot-progress', String(value.progress ?? 0));
    };
    paintMesh('cells');
    paintMesh('chain');
    shell.dataset.center = state.viewPresented ? 'lit' : 'open';
    const mark = shell.querySelector<SVGElement>('.cknerv-startup-mark');
    if (mark) {
      const describe = (kind: 'cells' | 'chain', label: string): string => {
        const value = presentation[kind];
        if (value.state === 'done') return `${label} snapshot received`;
        if (value.progress !== null) return `${label} snapshot ${Math.floor(value.progress * 100)} percent received`;
        if (value.state === 'active') return `${label} snapshot receiving, total size unknown`;
        return `${label} snapshot ${value.state}`;
      };
      mark.setAttribute('aria-label', `${describe('cells', 'Cell')}. ${describe('chain', 'Chain and Peer')}. ${
        state.viewPresented ? 'First frame displayed.' : 'Waiting for the first frame.'
      }`);
    }
    if (state.viewPresented) {
      const active = document.activeElement;
      const root = document.getElementById('root');
      if (active instanceof HTMLElement && (root?.contains(active) || shell.contains(active))) active.blur();
      if (root) root.inert = true;
      // The handoff says nothing. `PREPARING THE VIEW` is not true of a view
      // that has drawn, and a status line left standing was read off a
      // dissolving layer for the whole of its fade.
      setText(document.getElementById(BOOT_SHELL_PHASE_ID), presentation.heading);
      setText(document.getElementById(BOOT_SHELL_DETAIL_ID), presentation.detail);
      // ⚠️ ONE FADE, AND REDUCED MOTION KEEPS IT. This layer used to be removed
      // in a frame for a visitor who asked for less motion — the largest
      // transition in the application played as a cut, while every card under
      // it may still fade (`MOTION_POLICY`: a DOM surface may fade, it may not
      // loop). The halo and the dash are the loops, and `index.html` stops
      // them under the same query; the opacity fade is not one.
      if (!leaveAsked) {
        leaveAsked = true;
        // A presented view owns its faults from here on (`StartupErrorBoundary`
        // asks this hook, and a shell on its way out must decline): the hook
        // goes now rather than at `leaving`, which the face may hold back a
        // `reveal`.
        delete window.__cknervBootFault;
        const wait = shellFaceWait(document.fonts);
        if (wait) void wait.then(leave);
        else leave();
      }
      return;
    }
    shell.dataset.state = presentation.state;
    const heading = document.getElementById(BOOT_SHELL_PHASE_ID);
    const detail = document.getElementById(BOOT_SHELL_DETAIL_ID);
    const reload = document.getElementById(BOOT_SHELL_RELOAD_ID);
    const error = document.getElementById(BOOT_SHELL_ERROR_ID);
    const diagnostics = document.getElementById(BOOT_SHELL_DIAGNOSTICS_ID);
    const diagnosticsWrap = document.getElementById(BOOT_SHELL_DIAGNOSTICS_WRAP_ID);
    if (heading) heading.setAttribute('role', presentation.state === 'failed' ? 'alert' : 'status');
    setText(heading, presentation.heading);
    setText(detail, presentation.detail);
    setText(diagnostics, diagnosticText());
    if (reload) reload.hidden = !presentation.showReload;
    if (error) error.hidden = presentation.state !== 'failed';
    if (diagnosticsWrap) diagnosticsWrap.hidden = presentation.state !== 'failed' && presentation.state !== 'waiting';
  };
  unsubscribe = subscribeBootSequence(paint);
  timer = setInterval(paint, 500);
  paint();
  return destroy;
}

export function chargeBootFault(detail: string): BootPhaseId | null {
  const line = getBootSequence().phases.find((phase) => phase.state === 'active' || phase.state === 'pending');
  if (!line || line.id === 'seeding') return null;
  failBootPhase(line.id, detail);
  return line.id;
}

/** The bootstrap's own catch. A required module that failed has already
 *  written its cause to the ledger, and charging a phase as well would pin it
 *  on a line that did not fail; anything else — a failed request records its
 *  own, a missing root records nothing — is charged here, so the readout's
 *  next paint goes on saying it. A failed optional module is never the cause
 *  (the boot goes on whatever its outcome), so it does not stand in for one. */
export function reportBootFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const carried = (getBootSequence().modules ?? []).some((module) => (
    module.state === 'failed' && !OPTIONAL_BOOT_MODULES.has(module.id)
  ));
  if (!carried) chargeBootFault(message);
  showBootShellFault(message);
}

/** Hand a fault to the static shell. True only when the shell now shows it
 *  and will go on showing it: a shell that is gone (its cleanup deletes the
 *  hook) or on its way out (`leaving`, which the readout restores on its next
 *  paint before removing it) declines, and the caller needs another face. */
export function showBootShellFault(detail: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.__cknervBootFault?.(detail) === true;
}
