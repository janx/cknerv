import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  CELL_READING_PAGE_CODE,
  cellReadingOpenPage,
  cellReadingShowsCode,
  type CellReadingFact,
  type CellReadingPage,
  type CellReadingPageId,
} from '../../derives/cellReadingPages.derive';
import type { ConsensusBraidField } from '../../derives/consensusBraid.derive';
import { HUD_COLORS, HUD_MOTION, rgba } from './hudTheme';
import { PlateFact } from './primitives';
import { PlateFactBlank, PlateFactGrid, PlatePage, PlatePageTags } from './PlatePages';
import ConstellationPanel from './ConstellationPanel';
import type { CellConstellationHandles } from './cellConstellationFrame';
import { useCellScanClassified, useCellScanStepLit } from './cellScanClock';

// A PHONE'S READING PLATE, page by page (T13).
//
// `cellReadingPages` decides what stands on each page; this file stands it
// there, in the paged-plate grammar (`PlatePage`, `PlateFactGrid`,
// `PlateFact`), and wires each kind of fact to what pressing it does:
//
//   a REGISTER fact (the six on FACTS) selects itself and reads its identity
//     proof, exactly as the desktop's six do — and it waits for the walk: lit
//     at its own step, pressable once the lattice locks;
//   a COPY fact puts its whole value on the clipboard and says so on its own
//     label line for a moment (`COPIED`, or `BLOCKED` where the browser said
//     no) — never a toast;
//   the MEMORY TRACE entry arms or exits the recall, once WHERE, DATA and
//     COMMIT have been read;
//   an EVIDENCE row focuses its source in the scene, and a second press lets
//     it go.
//
// BYTES is not facts: its page is the reader, which the dossier builds (it owns
// the bytes, the selection and the walk) and this file hands the room to.

/** How long a copy says what it did — the reader's own COPY acknowledgement. */
const COPY_SAID_MS = HUD_MOTION.hold;

/** A share of a whole, drawn after the value it qualifies: CAPACITY's budget,
 *  in the grammar the desktop's ratio strip uses (a track, a fill, its glow). */
function FactMeter({ ratio, color }: { ratio: number; color: string }) {
  const share = Math.max(0, Math.min(1, ratio));
  return (
    <span
      aria-hidden="true"
      data-plate-fact-meter={share.toFixed(3)}
      style={{ position: 'relative', display: 'block', flex: '1 1 auto', minWidth: 16, height: 4, background: HUD_COLORS.trackGround }}
    >
      <span
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: `${share * 100}%`,
          minWidth: share > 0 ? 1 : 0,
          background: color,
          boxShadow: `0 0 6px ${rgba(color, 0.55)}`,
        }}
      />
    </span>
  );
}

export interface CellReadingHandlers {
  /** Which register fact is selected, and the press that toggles one. */
  selectedField: ConsensusBraidField | null;
  onField: (field: ConsensusBraidField) => void;
  /** The walk step each register fact lights at. */
  revealAt: (field: ConsensusBraidField) => number;
  /** The identity-proof mark a register fact bears (◇ unread, ◆ read) —
   *  drawn by the dossier, which owns the proofs and their mark — or null for
   *  a fact that bears none. */
  proofMark: (field: ConsensusBraidField) => ReactNode | null;
  /** The same pressable mark, worn by a COPY fact (O-23): the six cells of
   *  SCRIPTS — and every fact a tap copies — say that a tap does something
   *  the way FACTS' proofs do, with no standing word. Drawn by the dossier,
   *  which owns the mark's ink. */
  copyMark: () => ReactNode;
  onTrace?: () => void;
  onEvidence?: (sourceId: number | null) => void;
}

function RegisterFact({ fact, handlers }: { fact: CellReadingFact; handlers: CellReadingHandlers }) {
  const field = fact.field as ConsensusBraidField;
  const revealed = useCellScanStepLit(handlers.revealAt(field));
  const interactive = useCellScanClassified();
  const mark = handlers.proofMark(field);
  return (
    <PlateFact
      accent={fact.accent}
      label={fact.label}
      value={fact.value}
      valueColor={fact.valueColor}
      aside={fact.aside}
      asideColor={fact.asideColor}
      note={fact.note}
      noteColor={fact.noteColor}
      mark={mark ?? undefined}
      span={fact.span}
      title={fact.title}
      pending={fact.pending}
      revealed={revealed}
      onActivate={() => handlers.onField(field)}
      selected={handlers.selectedField === field}
      disabled={!interactive}
      attributes={{ 'data-cell-reading-fact': fact.key, 'data-cell-detail-field': field }}
    >
      {fact.meter !== undefined
        ? <FactMeter ratio={fact.meter} color={fact.meterColor ?? fact.accent} />
        : null}
    </PlateFact>
  );
}

function CopyFact({ fact, handlers }: { fact: CellReadingFact; handlers: CellReadingHandlers }) {
  const [said, setSaid] = useState<'COPIED' | 'BLOCKED' | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  const copy = async () => {
    let word: 'COPIED' | 'BLOCKED' = 'COPIED';
    try {
      await navigator.clipboard.writeText(fact.copy ?? '');
    } catch {
      // An insecure origin, a headless browser, a permission never granted:
      // the fact says so on its own face, as the reader's COPY does.
      word = 'BLOCKED';
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    setSaid(word);
    timer.current = window.setTimeout(() => setSaid(null), COPY_SAID_MS);
  };
  return (
    <PlateFact
      accent={fact.accent}
      label={fact.label}
      value={fact.value}
      valueColor={fact.valueColor}
      note={said ?? fact.note}
      noteColor={said === 'COPIED' ? HUD_COLORS.cyanInk : said === 'BLOCKED' ? HUD_COLORS.dim : fact.noteColor}
      mark={handlers.copyMark()}
      span={fact.span}
      title={fact.title}
      onActivate={() => void copy()}
      ariaLabel={`Copy ${fact.label.toLowerCase()}: ${fact.copy ?? ''}`}
      attributes={{ 'data-cell-reading-fact': fact.key, 'data-cell-reading-copy': said ?? 'ready' }}
    />
  );
}

function TraceFact({ fact, handlers }: { fact: CellReadingFact; handlers: CellReadingHandlers }) {
  // The recall arms after the lattice locks AND the three proofs are read —
  // the desktop's gate, read from the same two places.
  const classified = useCellScanClassified();
  const enabled = classified && fact.enabled === true && handlers.onTrace !== undefined;
  return (
    <PlateFact
      accent={fact.accent}
      label={fact.label}
      value={fact.value}
      valueColor={fact.valueColor}
      note={fact.note}
      noteColor={fact.noteColor}
      span={fact.span}
      onActivate={() => handlers.onTrace?.()}
      selected={fact.on === true}
      disabled={!enabled}
      ariaLabel={fact.on ? 'exit causal recall' : 'recall causal path'}
      attributes={{
        'data-cell-reading-fact': fact.key,
        'data-trace-selected': fact.on ? 'true' : 'false',
        'data-trace-armed': enabled ? 'true' : 'false',
      }}
    />
  );
}

function EvidenceFact({ fact, handlers }: { fact: CellReadingFact; handlers: CellReadingHandlers }) {
  return (
    <PlateFact
      accent={fact.accent}
      label={fact.label}
      value={fact.value}
      valueColor={fact.valueColor}
      note={fact.note}
      noteColor={fact.noteColor}
      span={fact.span}
      title={fact.title}
      onActivate={() => handlers.onEvidence?.(fact.on ? null : fact.sourceId ?? null)}
      selected={fact.on === true}
      disabled={handlers.onEvidence === undefined}
      attributes={{ 'data-cell-reading-fact': fact.key, 'data-memory-evidence-source': fact.sourceId }}
    />
  );
}

function ReadingFact({ fact, handlers }: { fact: CellReadingFact; handlers: CellReadingHandlers }) {
  if (fact.blank) return <PlateFactBlank span={fact.span} />;
  if (fact.field) return <RegisterFact fact={fact} handlers={handlers} />;
  if (fact.action === 'trace') return <TraceFact fact={fact} handlers={handlers} />;
  if (fact.action === 'evidence') return <EvidenceFact fact={fact} handlers={handlers} />;
  if (fact.copy) return <CopyFact fact={fact} handlers={handlers} />;
  return (
    <PlateFact
      accent={fact.accent}
      label={fact.label}
      value={fact.value}
      valueColor={fact.valueColor}
      aside={fact.aside}
      asideColor={fact.asideColor}
      note={fact.note}
      noteColor={fact.noteColor}
      span={fact.span}
      title={fact.title}
      pending={fact.pending}
      attributes={{ 'data-cell-reading-fact': fact.key }}
    />
  );
}

/** The page's own height, as the browser laid it out — the one number the
 *  reader needs and cannot ask the stage for. A page is sized by the plate,
 *  never by what stands on it, so reading it back cannot feed itself. 0 until
 *  a layout has happened (and in jsdom, always). */
function usePageHeight(): [RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => {
      const next = Math.round(node.clientHeight);
      setHeight((previous) => (previous === next ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, height];
}

function BytesPage({ render }: { render: (pageHeightPx: number) => ReactNode }) {
  const [ref, height] = usePageHeight();
  return (
    // The page itself never scrolls: the reader's dump is its scroller, and
    // the reader's byte map is that scroller's bar (D-5).
    <PlatePage id="bytes" scroll="none">
      <div ref={ref} data-cell-reading-bytes="true" style={{ height: '100%', minWidth: 0, padding: '0 10px 0 12px', boxSizing: 'border-box' }}>
        {render(height)}
      </div>
    </PlatePage>
  );
}

/**
 * The open page of a Cell's reading plate.
 *
 * FACTS declares that it fits (`scroll="none"`): six facts in three rows, each
 * a third of the page, is the arithmetic the plate's height was ruled for.
 * Every other fact page may outgrow its room on a rich record and declares
 * `auto`.
 */
export function CellReadingPageBody({ page, handlers, renderBytes, accent }: {
  page: CellReadingPage;
  handlers: CellReadingHandlers;
  /** The plate's accent, which a scrolling page's gauge wears. */
  accent?: string;
  /** The reader, handed the page's height. Absent, BYTES shows nothing. */
  renderBytes?: (pageHeightPx: number) => ReactNode;
}) {
  if (page.id === 'bytes') {
    return renderBytes ? <BytesPage render={renderBytes} /> : <PlatePage id="bytes" scroll="none">{null}</PlatePage>;
  }
  return (
    <PlatePage id={page.id} scroll={page.id === 'facts' ? 'none' : 'auto'} accent={accent}>
      <PlateFactGrid>
        {page.facts.map((fact) => (
          <ReadingFact key={fact.key} fact={fact} handlers={handlers} />
        ))}
      </PlateFactGrid>
    </PlatePage>
  );
}

/**
 * A phone's reading plate: the register's slot (`analysis`, SCAN·01's plate),
 * paged.
 *
 * It stands the same `ConstellationPanel` the desktop register stands in, at
 * the phone's measure and the stage's height (`sizedBy="stage"`, agent D's
 * geometry, unchanged), with the tag row as its head and the open page as its
 * body. The open page is THIS leaf's state — a press, keyed to the Cell as the
 * dossier keys its selected fact, so a new subject opens on FACTS — which is
 * why a page turn re-renders the plate and never the dossier around it.
 */
export function CellReadingInstrument({
  cellId,
  pages,
  traceShown,
  handles,
  accent,
  width,
  onClose,
  attributes,
  plateRef,
  sweep,
  handlers,
  renderBytes,
}: {
  cellId: number;
  pages: readonly CellReadingPage[];
  /** A recall is selected — its page opens the moment it is. */
  traceShown: boolean;
  handles: CellConstellationHandles;
  accent: string;
  width: number;
  onClose: () => void;
  attributes: Record<string, string | number | boolean | undefined>;
  /** The section the walk's sweep writes its state onto. */
  plateRef: MutableRefObject<HTMLElement | null>;
  sweep: ReactNode;
  handlers: CellReadingHandlers;
  renderBytes?: (pageHeightPx: number) => ReactNode;
}) {
  const [asked, setAsked] = useState<{ cellId: number; page: CellReadingPageId | null }>(
    () => ({ cellId, page: null }),
  );
  const open = cellReadingOpenPage(pages, asked.cellId === cellId ? asked.page : null);
  // A recall armed from ORIGIN opens its own page: the press asked to see it,
  // and on a phone there is no fourth plate to appear instead.
  const traceWasShown = useRef(false);
  useEffect(() => {
    if (traceShown && !traceWasShown.current) setAsked({ cellId, page: 'trace' });
    traceWasShown.current = traceShown;
  }, [cellId, traceShown]);
  const page = pages.find((entry) => entry.id === open) ?? pages[0];
  return (
    <ConstellationPanel
      slot="analysis"
      handles={handles}
      accent={accent}
      title="CKBYTES ANALYSIS"
      onClose={onClose}
      closeTitle="Close CKBYTES ANALYSIS"
      width={width}
      sizedBy="stage"
      pageTags={(
        <PlatePageTags
          pages={pages}
          open={open}
          onOpen={(id) => setAsked({ cellId, page: id as CellReadingPageId })}
          code={cellReadingShowsCode(pages) ? CELL_READING_PAGE_CODE[open] : null}
          accent={accent}
          label="Cell reading pages"
        />
      )}
      attributes={attributes}
    >
      <section
        ref={plateRef}
        aria-label="CKBytes analysis"
        data-cell-inspection-satellite="analysis"
        data-cell-reading-plate={page.id}
        style={{ position: 'relative', height: '100%', minWidth: 0 }}
      >
        {sweep}
        <CellReadingPageBody page={page} handlers={handlers} renderBytes={renderBytes} accent={accent} />
      </section>
    </ConstellationPanel>
  );
}
