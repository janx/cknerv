import type {
  EnrichmentSourceStatus,
  NetworkAtlasBucket,
  NetworkAtlasRecord,
} from '@cknerv/types';
import type {
  NetworkAtlasReachOutcome,
  NetworkAtlasReachSegment,
} from '../../derives/networkAtlas.derive';
import {
  deriveNetworkAtlasVisual,
  networkAtlasVisualState,
} from '../../derives/networkAtlas.derive';
import type { CSSProperties } from 'react';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba, STALE_OPACITY } from './hudTheme';
import { barFillStyle } from './primitives';
import { GlossLine, glossSegmentFilter, useGloss } from './glossLine';
import { useReducedMotion } from './useReducedMotion';

const fmt = (value: number) => value.toLocaleString('en-US');

/** How much of a legend line the named buckets may spend before the rest of
 *  them become a count.
 *
 *  It used to be a bucket budget — the first four, always — which was written
 *  when every label here was a country code. A client version is
 *  `0.209.0 (d166e28 2026-07-29)`, so four of those is a paragraph under a 6px
 *  bar. Four is still the ceiling, because a fifth country tells a reader
 *  nothing the bar has not already drawn; the budget is what stops the ceiling
 *  from being reached with three long names. Characters, not pixels: this line
 *  is monospace, which is the one face where they are the same measurement. */
const LEGEND_CHAR_BUDGET = 54;
const LEGEND_MAX_ENTRIES = 4;

/** One legend entry: the name in the segment's own hue, the count in the
 *  caption tier. A hueless entry (the overflow tally) carries `color: null`. */
type LegendEntry = { label: string; count: string; color: string | null };

function legend(buckets: Array<NetworkAtlasBucket & { color: string }>): LegendEntry[] {
  const visible: LegendEntry[] = [];
  let spent = 0;
  for (const bucket of buckets) {
    if (visible.length >= LEGEND_MAX_ENTRIES) break;
    const entry = `${bucket.label} ${bucket.count}`;
    const cost = entry.length + (visible.length > 0 ? 3 : 0);
    // The leader is never budgeted away: a strip whose whole legend is
    // `+11 GROUPS` names nothing at all.
    if (visible.length > 0 && spent + cost > LEGEND_CHAR_BUDGET) break;
    visible.push({ label: bucket.label, count: String(bucket.count), color: bucket.color });
    spent += cost;
  }
  const rest = buckets.length - visible.length;
  if (rest > 0) visible.push({ label: `+${rest} GROUPS`, count: '', color: null });
  return visible;
}

/** What each outcome is called under a six-pixel bar, and what it means on the
 *  hover.
 *
 *  Short enough that all three fit on one legend line with their counts, which
 *  is what lets the bar keep the rule the five rows it replaced were built on:
 *  a cohort that resolves to zero stays on screen. A zero SEGMENT is zero
 *  pixels wide and invisible, so the legend is where zero is a reading — and
 *  because nothing is ever folded out of it, what the legend prints always adds
 *  up to the number in the caption, and a reader can check that.
 *
 *  `ANOTHER CHAIN` and `THIS CHAIN` are deliberately the same phrase twice.
 *  They are the two halves of one distinction — a peer that answered the dial
 *  perfectly well and named a different network, against one that named this
 *  one — and a reader who has to hold two unrelated words for that is being
 *  asked to remember which is which. */
const REACH_LABEL: Record<NetworkAtlasReachOutcome, string> = {
  exhausted: 'NO ANSWER',
  foreign: 'ANOTHER CHAIN',
  reachable: 'THIS CHAIN',
};

/** …and what each outcome MEANS, as its segment's gloss says it: short
 *  enough that the cohort, its count, its share and its meaning stand on the
 *  legend's one line (the legend's own 54-character budget). */
const REACH_MEANING: Record<NetworkAtlasReachOutcome, string> = {
  exhausted: 'NO ADDRESS ANSWERED A DIAL',
  foreign: 'IDENTIFIED ON ANOTHER NETWORK',
  reachable: 'IDENTIFIED ON THIS NETWORK',
};

/** A share of a strip's total, as a gloss prints it: a count that exists is
 *  never `0%`. */
function shareOf(count: number, total: number): string {
  if (total <= 0) return '0%';
  const pct = (count / total) * 100;
  return count > 0 && pct < 0.5 ? '<1%' : `${Math.round(pct)}%`;
}

/** The legend line's type, worn by the gloss that crosses it. */
const LEGEND_LINE: CSSProperties = { fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.nav, color: HUD_COLORS.legendInk, marginTop: 3, lineHeight: 1.45 };

/** What a reach segment says under a pointer (B-1): the cohort, its peers, its
 *  share of the round, and what the cohort MEANS — the sentence that was the
 *  bar's tooltip, said where the bar is read. */
export function reachSegmentGloss(segment: NetworkAtlasReachSegment, total: number): { name: string; rest: string } {
  return {
    name: REACH_LABEL[segment.outcome],
    rest: ` ${fmt(segment.peers)} · ${shareOf(segment.peers, total)} · ${REACH_MEANING[segment.outcome]}`,
  };
}

/** …and the bar as a whole: the one count that cannot be a segment because it
 *  cuts across two of them — first, because it is printed nowhere else — then
 *  where the round's numbers come from. */
export function reachBarGloss(provenance: string, remembered: number): string {
  return `${fmt(remembered)} STILL HELD VERIFIED FROM AN EARLIER ROUND · ${provenance}`;
}

/** What a bucket says under a pointer: its name, its peers and its share. */
export function bucketSegmentGloss(bucket: NetworkAtlasBucket, total: number): { name: string; rest: string } {
  return { name: bucket.label, rest: ` ${fmt(bucket.count)} · ${shareOf(bucket.count, total)}` };
}

/** …and the strip as a whole: where its numbers come from and how many groups
 *  it draws — each group names itself under the pointer, or the arrow keys. */
export function bucketBarGloss(provenance: string, buckets: NetworkAtlasBucket[]): string {
  return `${provenance} · ${buckets.length} GROUPS`;
}

/**
 * A legend line under a segmented bar.
 *
 * ⚠️ ONE RULE, AND IT TURNS ON WHAT THE BAR'S COLOURS MEAN. On an ORDINAL bar
 * — one hue stepping in brightness, the segments in a fixed progression — the
 * order is the mapping and the words are captions, so they stay in
 * `legendInk`. On a QUALITATIVE bar the hues are the ONLY mapping there is:
 * COUNTRIES draws twenty slivers from a six-slot ramp handed out by hash, and
 * a reader looking at grey words under it cannot tell which sliver is HK
 * (report A, A-9). So a qualitative legend tints the NAME in its segment's own
 * hue — the count stays in the caption tier, because the count is a caption
 * and the name is the key.
 */
function LegendLine({ entries, tinted }: { entries: LegendEntry[]; tinted: boolean }) {
  return (
    <div
      data-atlas-legend={tinted ? 'qualitative' : 'ordinal'}
      style={LEGEND_LINE}
    >
      {entries.map((entry, index) => (
        <span key={entry.label}>
          {index > 0 ? ' · ' : null}
          <span
            data-atlas-legend-name
            style={{ color: tinted && entry.color ? entry.color : undefined }}
          >
            {entry.label}
          </span>
          {entry.count ? ` ${entry.count}` : null}
        </span>
      ))}
    </div>
  );
}

/** The round's peers, laid along how far the crawler got with each.
 *
 *  `BucketStrip`'s sibling and NOT a third call of it, because the rules the
 *  two follow are opposites.
 *
 *  It counts a DIFFERENT POPULATION. This bar totals every peer the network
 *  named, which is more than twice what the strips below it total — those count
 *  only the peers the crawler holds a verification for. Two proportional bars
 *  with different denominators, stacked, is the one thing a reader must not get
 *  wrong here, and three things say it: the caption states its own total and
 *  the unit that total is in, the bar sits up here with the round it decomposes
 *  rather than down there with the index scan the census is folded from, and it
 *  is painted in one hue stepping in brightness where the two below it are
 *  unrelated hues.
 *
 *  It is never sorted. The segments run from the peers the crawler never got an
 *  answer out of to the peers that answered on this chain, and that progression
 *  IS the reading — a bar re-ordered by size would be a different statement
 *  about the same three numbers.
 *
 *  It replaced five rows of one number each, at the user's word that they spent
 *  too much of the panel to say what a bar says at a glance. Four of those rows
 *  are here. The fifth — the peers still held verified from an earlier round —
 *  could never be a segment: it cuts across two of these three rather than
 *  joining them, and adding it would count those peers twice. It is the
 *  bar's own gloss instead (its caption under a pointer, the bar under a
 *  keyboard's focus), worded on its own verb, where it costs no lines at all. */
function ReachStrip({ segments, total, remembered, provenance }: {
  segments: NetworkAtlasReachSegment[];
  total: number;
  remembered: number;
  provenance: string;
}) {
  const reduced = useReducedMotion();
  const gloss = useGloss(segments.length, 'NAMED BY THE NETWORK');
  // A round that considered nobody. There is no shape to draw and no
  // denominator to draw it against; the panel's own measured rows are still
  // the whole story above.
  if (total === 0) return null;
  const named = (segment: NetworkAtlasReachSegment): LegendEntry =>
    ({ label: REACH_LABEL[segment.outcome], count: fmt(segment.peers), color: segment.color });
  const lit = typeof gloss.hot === 'number' ? segments[gloss.hot] : null;
  // An ORDINAL bar: its names are captions, so its gloss is in caption ink.
  const said = lit
    ? (() => { const { name, rest } = reachSegmentGloss(lit, total); return `${name}${rest}`; })()
    : gloss.hot === 'bar' ? reachBarGloss(provenance, remembered) : null;
  return (
    <div style={{ marginTop: 6 }} data-network-atlas-strip="reach">
      <div style={{ fontFamily: HUD_FONTS.tech, fontSize: HUD_TYPE.micro, letterSpacing: 1.2, color: HUD_COLORS.dim, marginBottom: 2 }}>
        <span {...gloss.captionProps}>NAMED BY THE NETWORK · {fmt(total)} PEERS</span>
      </div>
      <div {...gloss.barProps} style={{ display: 'flex', height: 6, background: HUD_COLORS.trackGround, border: `1px solid ${rgba(HUD_COLORS.peerWire, 0.14)}` }}>
        {segments.map((segment, index) => (
          <span
            key={segment.outcome}
            data-reach-segment={segment.outcome}
            {...gloss.segmentProps(index)}
            // No glow, unlike the qualitative strips below. Theirs separates
            // unrelated hues; here the neighbours are one hue two steps apart,
            // and a 5px bleed would smear exactly the edge the ranking is read
            // from.
            // ⚠️ The floor is for a segment that HAS peers. This bar's own
            // argument is that a cohort resolving to zero stays on screen in
            // the LEGEND — so a zero here draws nothing, and a non-zero one
            // never disappears under a rounding.
            style={{ width: `${(segment.peers / total) * 100}%`, minWidth: segment.peers > 0 ? 1 : 0, background: segment.color, filter: glossSegmentFilter(gloss.hot, index), ...barFillStyle('width', reduced, true) }}
          />
        ))}
      </div>
      {/* Ordinal: three steps of one hue in a fixed progression, so the ORDER
          is the mapping and the words stay captions. */}
      <GlossLine id={gloss.glossId} gloss={said} lineStyle={LEGEND_LINE}>
        <LegendLine entries={segments.map(named)} tinted={false} />
      </GlossLine>
    </div>
  );
}

function BucketStrip({ label, buckets, total, provenance }: {
  label: string;
  buckets: Array<NetworkAtlasBucket & { color: string }>;
  total: number;
  provenance: string;
}) {
  const reduced = useReducedMotion();
  const gloss = useGloss(buckets.length, label);
  if (total === 0) return null;
  const lit = typeof gloss.hot === 'number' ? buckets[gloss.hot] : null;
  // A QUALITATIVE bar: the name is the key, in its segment's hue.
  const said = lit
    ? (() => { const { name, rest } = bucketSegmentGloss(lit, total); return <><span style={{ color: lit.color }}>{name}</span>{rest}</>; })()
    : gloss.hot === 'bar' ? bucketBarGloss(provenance, buckets) : null;
  return (
    <div style={{ marginTop: 6 }} data-network-atlas-strip={label}>
      <div style={{ fontFamily: HUD_FONTS.tech, fontSize: HUD_TYPE.micro, letterSpacing: 1.2, color: HUD_COLORS.dim, marginBottom: 2 }}>
        <span {...gloss.captionProps}>{label}</span>
      </div>
      <div {...gloss.barProps} style={{ display: 'flex', height: 6, background: HUD_COLORS.trackGround, border: `1px solid ${rgba(HUD_COLORS.peerWire, 0.14)}` }}>
        {buckets.map((bucket, index) => (
          <span
            key={bucket.label}
            data-atlas-bucket={bucket.label}
            {...gloss.segmentProps(index)}
            style={{
              width: `${(bucket.count / total) * 100}%`,
              // A bar that omits what its legend names breaks the promise this
              // panel makes twice over — that the legend adds up to the caption
              // and that a reader can check it. One pixel is the floor, and a
              // zero still draws nothing.
              minWidth: bucket.count > 0 ? 1 : 0,
              background: bucket.color,
              boxShadow: `0 0 5px ${rgba(bucket.color, 0.25)}`,
              filter: glossSegmentFilter(gloss.hot, index),
              ...barFillStyle('width', reduced, true),
            }}
          />
        ))}
      </div>
      <GlossLine id={gloss.glossId} gloss={said} lineStyle={LEGEND_LINE}>
        <LegendLine entries={legend(buckets)} tinted />
      </GlossLine>
    </div>
  );
}

// PEER·02 has one subject, seen from two distances: the rows above are measured
// over our own links, these are indexed by the crawler's last round. Same
// network, so they join the panel flow as ordinary rows — a titled sub-frame
// would only split one subject into two instruments. The provenance every
// indexed number shares costs no line: it is each strip's own gloss (its
// caption under a pointer, the bar under a keyboard's focus — `GlossLine`,
// B-1), and staleness speaks only when it is true.
//
// Strictly additive: with no usable crawler record the panel's own measured
// rows are the whole story, so absence renders nothing rather than a substitute
// readout.
//
// Every number here is a BAR now rather than a row of digits. Three of them
// used to be rows and are segments of the first one; two more were bars of
// their own and are gone, on the user's ruling that how far a dial got and
// which cloud a peer is hosted in were not questions this panel was being asked
// — which is also why the address population they counted is no longer read off
// the wire at all.
//
// What may be here is a fact about the NETWORK; what may not is a fact about
// the crawl that read it. The line used to be drawn by listing whatever was
// currently left out — three different lists in three commits, each naming the
// thing its own author had not built, and two of the three named something a
// later commit then put on screen. A list of exclusions is a changelog, not a
// rule, so the rule is written instead: the median crawler dial went because it
// measured the crawler's distance from the fleet; `frontier drained` went
// because it is the run loop's own state; the peers verified for the first time
// in a round is the crawler's knowledge changing rather than the network's
// shape.
export default function NetworkAtlasReadout({ source, record }: {
  source?: EnrichmentSourceStatus;
  record?: NetworkAtlasRecord | null;
}) {
  if (!source || !record) return null;
  const visualState = networkAtlasVisualState(source, record);
  const visual = deriveNetworkAtlasVisual(record);
  if (!visualState || !visual) return null;
  const stale = visualState === 'stale';
  // Said in the HUD's own line now (the strips' gloss, B-1), so in its case.
  const provenance = `CRAWLER ROUND ${fmt(record.crawl_round)} · AS OF #${fmt(record.as_of.block)}`;

  return (
    <div
      data-network-detail-mode="indexed"
      data-network-atlas-state={visualState}
      style={{ marginTop: 6 }}
    >
      <div data-network-atlas-rows style={{ opacity: stale ? STALE_OPACITY : 1 }}>
        {/* The reach bar, and the reason it sits HERE rather than under the
            census below. It belongs to the round, on the round's clock and the
            round's evidence; the two strips below are folded out of a
            node-store scan taken when the request arrived. Two clocks, in
            order, with the boundary where a reader can see it — and two
            denominators, which is the same boundary said twice. */}
        <ReachStrip
          segments={visual.reach}
          total={record.candidate_peers}
          remembered={record.verified_unavailable_peers}
          provenance={provenance}
        />
        {/* One denominator, stated once, on the first strip that spends THIS
            one — the same place the sample size used to ride. The two strips
            fold the same peers two ways, so repeating it under each would read
            as two different populations. The bar above states a different one,
            over a different set, which is why it says so in its own caption
            rather than inheriting this. */}
        <BucketStrip
          label={`COUNTRIES · ALL ${fmt(record.indexed_peers)} VERIFIED PEERS`}
          buckets={visual.countries}
          total={record.indexed_peers}
          provenance={provenance}
        />
        <BucketStrip
          label="CLIENT VERSIONS"
          buckets={visual.versions}
          total={record.indexed_peers}
          provenance={provenance}
        />
      </div>
      {stale ? (
        <div
          data-network-atlas-caution
          style={{ fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.nav, letterSpacing: 0.35, color: HUD_COLORS.caution, marginTop: 5 }}
        >
          ATLAS STALE · AS OF #{fmt(record.as_of.block)}
        </div>
      ) : null}
    </div>
  );
}
