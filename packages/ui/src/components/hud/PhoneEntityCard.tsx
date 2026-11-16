// A PHONE'S ENTITY CARD — the shell the four network dialects wear on a phone
// (the plan's T15). The pages and their facts are `entityCardPages.derive.ts`;
// the paging idiom is the Cell reading plate's (`PlatePages.tsx`: the tag row,
// the page, the fact grid; `PlateFact`, `PlateModuleCode`): one idiom, two
// instruments.
//
// The card is one plate: a 44 px head (the identity, its evidence chip, the
// close at a hand's reach), the tag row, and the open page. Its height is what
// it asks for (its chrome and its tallest page) or the room its seat gives it,
// whichever is less — fixed across page turns, so the tags never move under a
// thumb — and only the page body scrolls, never the card and never the page
// it stands on.
import { type ReactNode, useState } from 'react';
import { formatAge } from './cellFormat';
import { useHudClockSelector } from './hudClock';
import {
  HUD_COLORS,
  HUD_FONTS,
  HUD_TYPE,
  rgba,
} from './hudTheme';
import {
  CloseButton,
  PlateFact,
  spatialPlate,
} from './primitives';
import { PlateFactGrid, PlatePage, PlatePageTags } from './PlatePages';
import { formatNetworkSpan } from './PeerSightingPlate';
import {
  ENTITY_CARD_HEAD_LINE_PX,
  ENTITY_CARD_HEAD_PX,
  entityCardChromePx,
  entityCardHeightPx,
  entityCardPageOverflowPx,
  type EntityCardClock,
  type EntityCardFact,
  type EntityCardPage,
  type EntityCardText,
} from '../../derives/entityCardPages.derive';
import { formatLinkUptime, type PeerLinkFacet } from '../../derives/peerLinkInstrument.derive';
import type { PhoneCardMeasure } from '../sceneInspection';

/** A clock's reading at an instant — the leaf's text, and the tests'. */
export function entityCardClockAt(clock: EntityCardClock, nowMs: number): string {
  switch (clock.kind) {
    case 'age':
      return formatAge(clock.atMs, nowMs);
    case 'network-span':
      return formatNetworkSpan(Math.max(0, nowMs - clock.sinceMs));
    default:
      return formatLinkUptime(
        clock.baseMs + (clock.sinceMs === null ? 0 : Math.max(0, nowMs - clock.sinceMs)),
      );
  }
}

/** A card text at an instant, as it prints. */
export function entityCardTextAt(text: EntityCardText, nowMs: number): string {
  return typeof text === 'string'
    ? text
    : `${text.prefix}${entityCardClockAt(text.clock, nowMs)}${text.suffix}`;
}

/** The seconds, in a leaf: the shared HUD clock reaches this span and nothing
 *  around it. */
function ClockText({ text }: { text: Exclude<EntityCardText, string> }) {
  const reading = useHudClockSelector((clock) => entityCardClockAt(text.clock, clock));
  return <>{text.prefix}{reading}{text.suffix}</>;
}

export function EntityCardTextView({ text }: { text: EntityCardText }) {
  return typeof text === 'string' ? <>{text}</> : <ClockText text={text} />;
}

/** One fact of a card page — the reading plate's fact, in the card's accent
 *  unless the fact names its own rail. A LINE FACTS facet is a button: it
 *  tints the tether, as its desktop row does. */
function EntityFactView({
  fact,
  accent,
  selectedFacet,
  onFacet,
}: {
  fact: EntityCardFact;
  accent: string;
  selectedFacet: PeerLinkFacet | null;
  onFacet?: (facet: PeerLinkFacet) => void;
}) {
  const facet = fact.facet;
  return (
    <PlateFact
      accent={fact.accent ?? accent}
      label={fact.label}
      value={<EntityCardTextView text={fact.value} />}
      valueColor={fact.valueColor}
      note={fact.note !== undefined ? <EntityCardTextView text={fact.note} /> : undefined}
      noteColor={fact.noteColor}
      span={fact.span}
      title={fact.title ?? (typeof fact.value === 'string' ? fact.value : undefined)}
      onActivate={facet && onFacet ? () => onFacet(facet) : undefined}
      selected={facet !== undefined && facet === selectedFacet}
      attributes={{ 'data-entity-card-fact': fact.key }}
    />
  );
}

export interface PhoneEntityCardProps {
  /** The seat's measure, or null until a phone frame has seated the card. */
  measure: PhoneCardMeasure | null;
  accent: string;
  /** The masthead: `PEER // QmZgcFN3`. */
  title: string;
  /** The masthead's full identity, for a reader who asks. */
  titleHint?: string;
  /** The evidence chip on the head's first line, when it fits there. */
  chip?: ReactNode;
  /** A second head line: a cohort's chip and clock, a peer's mining question. */
  headLine?: ReactNode;
  pages: readonly EntityCardPage[];
  /** Resets the open page: a new subject opens on the first. */
  subjectKey: string;
  /** What the tag row is, for assistive technology. */
  tagsLabel: string;
  /** A page that is not facts (the link probe's SIGNAL), handed the room
   *  its page has in this card, so a picture can fit it (O-28). */
  renderPage?: (page: EntityCardPage, roomPx: number) => ReactNode;
  selectedFacet?: PeerLinkFacet | null;
  onFacet?: (facet: PeerLinkFacet) => void;
  onClose: () => void;
  /** The dialect's own DOM vocabulary on the card's root. */
  attributes: Record<string, string | boolean | undefined>;
  ariaLabel: string;
}

export default function PhoneEntityCard({
  measure,
  accent,
  title,
  titleHint,
  chip,
  headLine,
  pages,
  subjectKey,
  tagsLabel,
  renderPage,
  selectedFacet = null,
  onFacet,
  onClose,
  attributes,
  ariaLabel,
}: PhoneEntityCardProps) {
  // The open page belongs to one subject: a card that is handed another
  // opens on its first page without an effect to reset it.
  const [openState, setOpenState] = useState<{ subject: string; page: string } | null>(null);
  const asked = openState && openState.subject === subjectKey ? openState.page : null;
  const page = pages.find((candidate) => candidate.id === asked) ?? pages[0];
  const headLines = headLine ? 2 : 1;
  const height = measure ? entityCardHeightPx(pages, headLines, measure.maxHeight) : 0;
  const overflow = page ? entityCardPageOverflowPx(page, height, headLines) : 0;
  return (
    <div
      {...attributes}
      data-entity-card-phone="true"
      data-entity-card-page={page?.id}
      role="region"
      aria-label={ariaLabel}
      style={{
        position: 'relative',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        width: measure?.width,
        height: measure ? height : undefined,
        visibility: measure ? 'visible' : 'hidden',
        minWidth: 0,
        pointerEvents: 'auto',
        color: HUD_COLORS.ink,
        fontFamily: HUD_FONTS.mono,
        filter: `drop-shadow(0 8px 16px ${rgba(HUD_COLORS.ground, 0.56)})`,
        ...spatialPlate(accent),
      }}
    >
      <div
        data-entity-card-head="true"
        style={{
          position: 'relative',
          flex: '0 0 auto',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          height: ENTITY_CARD_HEAD_PX,
          minWidth: 0,
          padding: `0 ${ENTITY_CARD_HEAD_PX}px 0 12px`,
          boxSizing: 'border-box',
        }}
      >
        <span
          data-entity-card-title="true"
          title={titleHint ?? title}
          style={{
            flex: '0 1 auto',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: accent,
            fontFamily: HUD_FONTS.display,
            fontSize: HUD_TYPE.title,
            fontWeight: 600,
            letterSpacing: 1.2,
          }}
        >
          {title}
        </span>
        {chip}
        <CloseButton onClose={onClose} title="Close · ESC or tap the stage" />
      </div>
      {headLine ? (
        <div
          data-entity-card-head-line="true"
          style={{
            flex: '0 0 auto',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: ENTITY_CARD_HEAD_LINE_PX,
            minWidth: 0,
            padding: '0 12px',
            boxSizing: 'border-box',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            fontFamily: HUD_FONTS.mono,
            fontSize: HUD_TYPE.section,
            letterSpacing: 0.6,
            color: HUD_COLORS.dim,
          }}
        >
          {headLine}
        </div>
      ) : null}
      <PlatePageTags
        pages={pages.map((candidate) => ({ id: candidate.id, tag: candidate.tag }))}
        open={page?.id ?? ''}
        onOpen={(id) => setOpenState({ subject: subjectKey, page: id })}
        code={page?.code ?? null}
        accent={accent}
        label={tagsLabel}
      />
      <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 0 }}>
        {page ? (
          <PlatePage
            id={page.id}
            scroll={overflow > 0 ? 'auto' : 'none'}
            accent={accent}
            attributes={{ 'data-entity-card-overflow': Math.ceil(overflow) }}
          >
            {page.kind === 'signal' && renderPage ? renderPage(page, height - entityCardChromePx(headLines)) : (
              <PlateFactGrid rowHeight={`${page.rowPx}px`}>
                {page.facts.map((fact) => (
                  <EntityFactView
                    key={fact.key}
                    fact={fact}
                    accent={accent}
                    selectedFacet={selectedFacet}
                    onFacet={onFacet}
                  />
                ))}
              </PlateFactGrid>
            )}
          </PlatePage>
        ) : null}
      </div>
    </div>
  );
}
