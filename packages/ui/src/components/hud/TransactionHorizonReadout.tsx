import { useMemo, type CSSProperties } from 'react';
import type {
  EnrichmentSourceStatus,
  TransactionHorizonRecord,
} from '@cknerv/types';
import {
  deriveTransactionHorizonVisual,
  transactionHorizonVisualState,
} from '../../derives/transactionHorizon.derive';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba, STALE_OPACITY } from './hudTheme';
import { barFillStyle, ReadoutHeader } from './primitives';
import { GlossLine, glossSegmentFilter, useGloss } from './glossLine';
import { useReducedMotion } from './useReducedMotion';

/** The line under the hours — HOUR / DAY / PEAK/H at rest — and the gloss that
 *  crosses it, in one type. */
const FOOT_LINE: CSSProperties = { marginTop: 3, fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.nav, color: HUD_COLORS.dim };

/**
 * What one hour says under a pointer (B-1): how long ago it was, its count,
 * and its share of the hours drawn. The record carries bare counts, oldest to
 * newest, with no hour of its own (U-26) — so an hour is named by its distance
 * from the newest, which is the hour the panel's HOUR figure counts.
 */
export function horizonHourGloss(index: number, counts: readonly number[]): string {
  const age = counts.length - 1 - index;
  const total = counts.reduce((sum, count) => sum + count, 0);
  const count = counts[index] ?? 0;
  const pct = total > 0 ? (count / total) * 100 : 0;
  const share = count > 0 && pct < 0.5 ? '<1%' : `${Math.round(pct)}%`;
  return `${age === 0 ? 'THIS HOUR' : `${age}H AGO`} · ${count.toLocaleString('en-US')} TX · ${share}`;
}

/** …and the strip as a whole: where its counts were read, and what it draws —
 *  the sentence that was the section's tooltip. */
export function horizonBarGloss(asOfBlock: number, hours: number): string {
  return `VALIDATED AT #${asOfBlock.toLocaleString('en-US')} · ${hours} HOURLY BUCKETS, OLDEST TO NEWEST`;
}

function compactCount(value: number): string {
  if (value < 1_000) return value.toLocaleString('en-US');
  if (value < 1_000_000) return `${(value / 1_000).toFixed(value < 10_000 ? 1 : 0)}K`;
  return `${(value / 1_000_000).toFixed(value < 10_000_000 ? 1 : 0)}M`;
}

export default function TransactionHorizonReadout({ source, record, compact = false, folded = false }: {
  source?: EnrichmentSourceStatus;
  record?: TransactionHorizonRecord | null;
  /** Header-only summary that preserves section order on short viewports. */
  compact?: boolean;
  /** The rail has collapsed (`RAILS_COLLAPSE_MAX_WIDTH_PX`): the section is
   *  its own header and the
   *  count in it, nothing more. Distinct from `compact`, which is the SHORT
   *  viewport's answer and keeps whatever the section can still afford —
   *  a narrow stage and a short one are two different shortages, and a panel
   *  that answered both with the same form would be guessing at one of them. */
  folded?: boolean;
}) {
  // Two 24-entry walks and four locale formats, on a record that moves every
  // 30–60 s inside a panel that re-renders once a block (report L4-3).
  const visual = useMemo(
    () => (record ? deriveTransactionHorizonVisual(record) : null),
    [record],
  );
  const reduced = useReducedMotion();
  const gloss = useGloss(visual?.hourlyCounts.length ?? 0, 'TX HORIZON');
  if (!source || !record) return null;
  const visualState = transactionHorizonVisualState(source, record);
  if (!visualState || !visual) return null;
  const stale = visualState === 'stale';
  const accent = stale ? HUD_COLORS.caution : HUD_COLORS.cyanWire;

  if (compact || folded) {
    return (
      <section
        aria-label="Transaction horizon"
        title={visual.title}
        data-transaction-horizon-state={visualState}
        style={{
          marginTop: 6,
          paddingTop: 5,
          borderTop: `1px solid ${rgba(accent, 0.16)}`,
          // A FRESH reading is printed at full, here as everywhere else. The
          // compact form used to sit at 0.9 for no stated reason, and 0.9
          // beside a `STALE_OPACITY` that now clears the legibility floor is
          // a distinction of two hundredths — i.e. no distinction at all. The
          // `· STALE` token in the header is what tells the two apart.
          opacity: stale ? STALE_OPACITY : 1,
        }}
      >
        <ReadoutHeader
          title="TX HORIZON"
          meta={`H${compactCount(visual.currentHour)}/D${compactCount(visual.currentDay)}`}
          accent={accent}
          stale={stale}
          compact
        />
      </section>
    );
  }

  const said = typeof gloss.hot === 'number'
    ? horizonHourGloss(gloss.hot, visual.hourlyCounts)
    : gloss.hot === 'bar' ? horizonBarGloss(record.as_of.block, visual.hourlyCounts.length) : null;
  return (
    <section
      aria-label="Transaction horizon"
      data-transaction-horizon-state={visualState}
      style={{
        marginTop: 8,
        paddingTop: 7,
        borderTop: `1px solid ${rgba(accent, 0.16)}`,
        opacity: stale ? STALE_OPACITY : 1,
      }}
    >
      <ReadoutHeader
        title="TX HORIZON"
        meta={`${visual.hourlyCounts.length}/24H`}
        accent={accent}
        stale={stale}
        compact
      />
      <div
        {...gloss.barProps}
        style={{
          height: 16,
          display: 'flex',
          alignItems: 'flex-end',
          gap: 2,
          padding: '2px 3px',
          background: HUD_COLORS.trackGround,
          border: `1px solid ${rgba(accent, 0.14)}`,
        }}
      >
        {visual.hourlyRatios.map((ratio, index) => (
          <span
            // Position is the stable identity of a fixed ordered time bucket.
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            data-transaction-hour-count={visual.hourlyCounts[index]}
            {...gloss.segmentProps(index)}
            style={{
              flex: 1,
              minWidth: 1,
              height: `${Math.max(1, ratio * 100)}%`,
              // The hour grows UP to its count, on the rung every fill in
              // the rails travels on. At the turn of an hour every slot takes
              // its neighbour's height, and they travel together.
              ...barFillStyle('height', reduced, true),
              filter: glossSegmentFilter(gloss.hot, index),
              background: accent,
              boxShadow: ratio > 0.65 ? `0 0 4px ${rgba(accent, 0.38)}` : undefined,
              opacity: ratio === 0 ? 0.16 : 0.32 + ratio * 0.68,
            }}
          />
        ))}
      </div>
      <GlossLine id={gloss.glossId} gloss={said} lineStyle={FOOT_LINE}>
        <div style={{ ...FOOT_LINE, display: 'flex', justifyContent: 'space-between' }}>
          <span>HOUR <b style={{ color: HUD_COLORS.ink, fontWeight: 400 }}>{visual.currentHour.toLocaleString('en-US')}</b></span>
          <span>DAY <b style={{ color: HUD_COLORS.ink, fontWeight: 400 }}>{visual.currentDay.toLocaleString('en-US')}</b></span>
          <span>PEAK/H <b style={{ color: HUD_COLORS.ink, fontWeight: 400 }}>{visual.maxHourly.toLocaleString('en-US')}</b></span>
        </div>
      </GlossLine>
    </section>
  );
}
