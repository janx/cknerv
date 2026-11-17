import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { PhoneDock } from './hudLayoutClass';
import {
  PHONE_SHEET_FOOT_PX,
  PHONE_SHEET_GUTTER_PX,
  PHONE_SHEET_HEAD_PX,
  PHONE_SHEET_SIDE_WIDTH_PX,
  panelSheetZoom,
  phoneSheetBoxInStage,
  phoneSheetContentWidth,
  type PhoneSheetBox,
  type PhoneSheetId,
} from './phoneSheet';
import { HUD_COLORS, HUD_MOTION, rgba, SCROLL_GAUGE } from './hudTheme';
import { CloseButton } from './primitives';
import { ScrollGauge, useScrollGauge } from './ScrollGauge';

/**
 * A PANEL, ENLARGED TO FILL ITS SHEET (the plan's D-6). The panel lays itself
 * out as a collapsed rail lays it out, at no less than the common measure the
 * host hands it as a `min-width` (O-12, `phoneSheetPanelMeasure`) — the host
 * measures it at that width (`max-content`) — and CSS `zoom` carries it to the
 * room the sheet has: one line per sheet, one scale for every panel narrower
 * than the common measure, and the panel never learns it is on a phone.
 *
 * ⚠️ `offsetWidth`, never the client rect: under `zoom` the client rect is the
 * ENLARGED box (Chromium 157, measured), and a measure taken off it would feed
 * the zoom back into itself. `offsetWidth` is the box in the panel's own
 * pixels, which is what the arithmetic divides by.
 */
export function SheetZoom({ available, children }: { available: number; children: ReactNode }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState(0);
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const measure = () => setNatural(host.offsetWidth);
    measure();
    // A panel whose width is its content (GL·08 states none) can change it.
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const zoom = panelSheetZoom(available, natural);
  return (
    <div data-phone-sheet-zoom={zoom} style={{ zoom }}>
      <div ref={hostRef} style={{ width: 'max-content' }}>{children}</div>
    </div>
  );
}

/** What a slot is called, and the colour of its edge. */
export interface PhoneSheetDescription {
  label: string;
  closeTitle: string;
  accent: string;
}

/** A kept slot while something else is shown, or nothing is: out of the
 *  layout, out of sight and out of reach — and still in the document. */
const KEPT_SLOT_HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 0,
  height: 0,
  overflow: 'hidden',
  visibility: 'hidden',
  pointerEvents: 'none',
};

/** How long the sheet takes to arrive and to leave: an object entering the
 *  stage, the rung for exactly that. */
const SHEET_MOTION_MS = HUD_MOTION.enter;

/**
 * THE PHONE'S ONE SHEET: one host, one instrument at a time (the user's R1).
 *
 * Under the stage in portrait it stands on the module tabs and hugs what it
 * holds, up to the stage's height (`top` is where the stage begins); on its
 * side it stands at the right, inside the safe area, from `top` to the floor
 * (R2). It is a surface: it takes every press that lands on it, and it is a
 * `data-hud-occlusion` box like any rail. The panel inside keeps its own
 * `data-hud-panel`.
 *
 * It arrives and leaves on a slide: what it last held is kept for the length of
 * the slide out, so a closing sheet does not empty before it moves. Under
 * reduced motion it simply stands, and simply goes.
 *
 * ⭐ ONE SLOT IS KEPT (`keep`): a node the host hands it from outside — SND·06's
 * player, which the app mounts — must never be moved or detached, because an
 * iframe that leaves the document stops, and closing SND·06's surface must
 * never stop the music (O-9). So with a `keep` the sheet never unmounts: closed,
 * it stands hidden and out of reach (no occluder, no hit, not in the
 * accessibility tree), and the kept slot is always in it — shown when its id is
 * the open one, hidden but alive otherwise.
 */
export default function PanelSheet({
  id,
  dock,
  top,
  floor,
  describe,
  onClose,
  onBox,
  keep,
  reducedMotion,
  children,
}: {
  /** What the slot holds, or `null`. */
  id: PhoneSheetId | null;
  dock: PhoneDock;
  /** Where the stage begins under the bar (and under a standing alarm), in the
   *  HUD root's pixels: the sheet never stands higher than this. */
  top: number;
  /** The module tabs' height: a sheet under the stage stands on them. */
  floor: number;
  /** What a slot is called and the edge its rule is drawn in: the sheet's
   *  accessible name, the ×'s title, and the panels' orange or MENU's cyan. */
  describe: (id: PhoneSheetId) => PhoneSheetDescription;
  onClose: () => void;
  /** Where the open sheet stands, in the canvas's coordinates, whenever that
   *  changes — and `null` the moment the slot empties (not when the slide out
   *  ends): the stage starts back as the sheet starts away. */
  onBox?: (box: PhoneSheetBox | null) => void;
  /** A slot the sheet keeps mounted for a node handed to it from outside, and
   *  the id that shows it. */
  keep?: { id: PhoneSheetId; slotRef: (el: HTMLDivElement | null) => void };
  reducedMotion: boolean;
  /** What a slot holds, rendered by the host that knows the readings, given
   *  the measure it has to fill. Asked for the slot that is leaving too, for
   *  the length of its slide out. */
  children: (id: PhoneSheetId, contentWidth: number) => ReactNode;
}) {
  const sheetRef = useRef<HTMLElement>(null);
  // The body's scroll gauge follows whatever the slot holds: a sheet handed
  // another panel is re-read after the render that hands it over.
  const bodyRef = useRef<HTMLDivElement>(null);
  useScrollGauge(bodyRef);
  const [sheetWidth, setSheetWidth] = useState(0);

  // ——— What is shown: the open slot, or for the length of the slide out, the
  // slot that was open. ———
  const [leaving, setLeaving] = useState<PhoneSheetId | null>(null);
  const previous = useRef<PhoneSheetId | null>(id);
  useLayoutEffect(() => {
    const was = previous.current;
    previous.current = id;
    if (id !== null || was === null || reducedMotion) {
      setLeaving(null);
      return undefined;
    }
    setLeaving(was);
    const timer = setTimeout(() => setLeaving(null), SHEET_MOTION_MS);
    return () => clearTimeout(timer);
  }, [id, reducedMotion]);

  // ——— Arrival: mounted where it slides in from, then moved home a frame
  // later, so the transition has a first frame to start from. A sheet that
  // changes what it holds does not slide again. ———
  const open = id !== null;
  const [arrived, setArrived] = useState(false);
  useLayoutEffect(() => {
    if (!open) { setArrived(false); return undefined; }
    if (reducedMotion || typeof requestAnimationFrame !== 'function') {
      setArrived(true);
      return undefined;
    }
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setArrived(true));
    });
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
  }, [open, reducedMotion]);

  // The room the content has — measured off the sheet's own box, which is not
  // zoomed, so the content's enlargement is never part of its own input.
  const shownId = id ?? leaving;
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return undefined;
    const measure = () => setSheetWidth(sheet.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [shownId === null, dock]);

  // ——— The box, for the stage that follows the sheet (T9) ———
  //
  // The sheet's LAYOUT box — its offsets inside the HUD root, which the slide
  // does not move — restated in the canvas's coordinates (the root stands
  // inside the safe area; the canvas is full bleed). Re-taken whenever the
  // sheet's size changes (a panel's sections arriving, a rotation) and on a
  // resize of the page.
  const published = useRef<PhoneSheetBox | null>(null);
  const publish = useRef(onBox);
  publish.current = onBox;
  useLayoutEffect(() => {
    const say = (box: PhoneSheetBox | null) => {
      const last = published.current;
      if (box === null ? last === null : last !== null && last.dock === box.dock
        && last.left === box.left && last.top === box.top
        && last.right === box.right && last.bottom === box.bottom) return;
      published.current = box;
      publish.current?.(box);
    };
    const sheet = sheetRef.current;
    if (!open || !sheet) {
      say(null);
      return undefined;
    }
    const measure = () => {
      const root = sheet.offsetParent;
      if (!(root instanceof HTMLElement)) return;
      const rootBox = root.getBoundingClientRect();
      const stageBox = root.parentElement?.getBoundingClientRect() ?? rootBox;
      say(phoneSheetBoxInStage(dock, rootBox, stageBox, sheet));
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(sheet);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [open, dock, shownId]);
  // …and a sheet that goes away with the page says so on its way out.
  useLayoutEffect(() => () => {
    if (published.current !== null) publish.current?.(null);
    published.current = null;
  }, []);

  if (shownId === null && !keep) return null;
  const idle = shownId === null;
  const shown = describe(shownId ?? (keep as { id: PhoneSheetId }).id);
  const keptShown = keep !== undefined && shownId === keep.id;
  const home = open && arrived;
  const side = dock === 'right';
  const motion = reducedMotion
    ? undefined
    : `transform ${SHEET_MOTION_MS}ms ${HUD_MOTION.enterEase}`;
  const style: CSSProperties = side
    ? {
      position: 'absolute',
      top,
      right: 0,
      bottom: 0,
      width: PHONE_SHEET_SIDE_WIDTH_PX,
      maxWidth: '100%',
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      padding: `0 ${PHONE_SHEET_GUTTER_PX}px`,
      background: rgba(HUD_COLORS.stageGround, 0.96),
      borderLeft: `1px solid ${rgba(shown.accent, 0.55)}`,
      boxShadow: `-14px 0 32px ${rgba(HUD_COLORS.ground, 0.65)}`,
      transform: home ? 'none' : 'translateX(100%)',
      transition: motion,
      pointerEvents: 'auto',
    }
    : {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: floor,
      maxHeight: `calc(100% - ${top + floor}px)`,
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      padding: `0 ${PHONE_SHEET_GUTTER_PX}px ${PHONE_SHEET_FOOT_PX.bottom}px`,
      background: rgba(HUD_COLORS.stageGround, 0.96),
      borderTop: `1px solid ${rgba(shown.accent, 0.6)}`,
      boxShadow: `0 -14px 32px ${rgba(HUD_COLORS.ground, 0.65)}`,
      transform: home ? 'none' : `translateY(calc(100% + ${floor}px))`,
      transition: motion,
      pointerEvents: 'auto',
    };
  return (
    <section
      ref={sheetRef}
      aria-label={shown.label}
      aria-hidden={idle ? true : undefined}
      data-phone-sheet={idle ? undefined : shownId}
      data-phone-sheet-idle={idle ? 'true' : undefined}
      data-phone-sheet-dock={dock}
      data-phone-sheet-state={open ? 'open' : idle ? 'closed' : 'leaving'}
      data-hud-occlusion={idle ? undefined : 'true'}
      style={idle ? { ...style, visibility: 'hidden', pointerEvents: 'none' } : style}
    >
      <div
        data-phone-sheet-head
        style={{
          position: 'relative',
          flex: `0 0 ${PHONE_SHEET_HEAD_PX[dock]}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* The grabber is the mock's: a sheet under the stage says what it is
            by the shape of its head. On its side there is nothing to pull. */}
        {side ? null : (
          <span
            aria-hidden="true"
            style={{ width: 36, height: 3, borderRadius: 2, background: rgba(HUD_COLORS.dim, 0.5) }}
          />
        )}
        {/* The × hangs off the head's corner by the gutter, so its 44 px reach
            ends at the sheet's own edge rather than inside it — and stands
            ABOVE the body it hangs into, or the body's first row takes the
            reach's lower part (measured: 36 of 44 px). On its side the sheet
            starts at the bar's floor, so the reach starts there too: hung
            above it, the bar took its top 4 px. */}
        <span
          data-phone-sheet-close
          style={{
            position: 'absolute',
            zIndex: 4,
            right: -PHONE_SHEET_GUTTER_PX,
            top: side ? 0 : -PHONE_SHEET_GUTTER_PX,
            width: 44,
            height: 44,
          }}
        >
          <CloseButton onClose={onClose} title={shown.closeTitle} />
        </span>
      </div>
      {/* A sheet whose content outgrows the stage scrolls in its body, and
          wears the one scroll gauge (R6, `ScrollGauge.tsx`) in the sheet's
          accent: fades at the edges with more beyond them and a diamond on a
          gutter line, drawn over the body's right edge, the native bar hidden
          under it. The viewport around the body is the gauge's box. A body
          that fits shows none of it. */}
      <div
        data-phone-sheet-viewport
        data-scroll-gauge-viewport="true"
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          [SCROLL_GAUGE.accent]: shown.accent,
        } as CSSProperties}
      >
        <div
          ref={bodyRef}
          data-phone-sheet-body
          className={SCROLL_GAUGE.scroller}
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowX: 'hidden',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            paddingBottom: side ? PHONE_SHEET_FOOT_PX.right : 0,
          }}
        >
          {shownId !== null && !keptShown
            ? children(shownId, phoneSheetContentWidth(sheetWidth))
            : null}
          {keep ? (
            <div
              ref={keep.slotRef}
              data-phone-sheet-slot={keep.id}
              style={keptShown ? undefined : KEPT_SLOT_HIDDEN}
            />
          ) : null}
        </div>
        <ScrollGauge />
      </div>
    </section>
  );
}
