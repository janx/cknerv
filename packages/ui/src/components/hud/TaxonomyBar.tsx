import type { CSSProperties } from 'react';
import type { ScriptFamilyBucket } from '../../derives/scriptFamilies.derive';
import { HUD_COLORS, HUD_FONTS, HUD_TYPE, rgba } from './hudTheme';
import { barFillStyle, SCOPE_TAG, SUBHEAD } from './primitives';
import { GlossLine, glossSegmentFilter, useGloss } from './glossLine';
import { useReducedMotion } from './useReducedMotion';

/** Mainnet is 99% one lock family, so every other family rounds to zero and a
 *  bar naming 120 real cells would read "JoyID 0%" — present in the legend and
 *  claiming to be absent. A bucket that exists says so. */
function share(count: number, total: number): string {
  const pct = (count / total) * 100;
  return pct < 0.5 ? '<1%' : `${Math.round(pct)}%`;
}

/** The legend's type, worn by the gloss that crosses it (`GlossLine`). */
const LEGEND_LINE: CSSProperties = { fontFamily: HUD_FONTS.mono, fontSize: HUD_TYPE.tech, color: HUD_COLORS.legendInk, marginTop: 3, lineHeight: 1.5 };

/** What a family's segment says under a pointer: its name, its Cells and its
 *  share — the name in its own hue (B-1). */
export function taxonomySegmentGloss(bucket: ScriptFamilyBucket, total: number): { name: string; rest: string } {
  return { name: bucket.label, rest: ` ${bucket.count.toLocaleString('en-US')} · ${share(bucket.count, total)}` };
}

/** What the bar says as a whole — every family it draws and its share, which
 *  used to be its tooltip. */
export function taxonomyBarGloss(buckets: ScriptFamilyBucket[]): string {
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return buckets
    .filter((bucket) => bucket.count > 0)
    .map((bucket) => `${bucket.label} ${share(bucket.count, total)}`)
    .join(' · ');
}

/** One bar over a population's script families, legend naming only what a
 *  reader can see. A 99%-one-family bar turns a legend of every sub-percent
 *  name into a list of things the bar does not show; those collapse into one
 *  honest tail count — and every family, the tail's too, is named under the
 *  pointer, by its own segment, in the legend's own line (`GlossLine`).
 *
 *  `scope` is the population, wherever the bar is not the panel's own: this
 *  bar has been fed by two different ones, and the whole failure it was
 *  built to end is a distribution over the retained window drawn under a
 *  panel that says STAGE. Under CELL CENSUS the population IS the panel's —
 *  the chain — and a tag saying so was noise; the slot there carries only
 *  the one word a reader must not miss, STALE, and nothing otherwise. */
export default function TaxonomyBar({ title, scope, buckets }: {
  title: string;
  scope?: string;
  buckets: ScriptFamilyBucket[];
}) {
  const reduced = useReducedMotion();
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const nonZero = buckets.filter((bucket) => bucket.count > 0);
  const gloss = useGloss(nonZero.length, title);
  if (total <= 0) return null;
  let named = nonZero.filter((bucket) => (bucket.count / total) * 100 >= 0.5);
  if (named.length === 0) {
    named = [[...nonZero].sort((a, b) => b.count - a.count)[0]];
  }
  const tail = nonZero.filter((bucket) => !named.includes(bucket));
  const tailFamilies = tail.reduce((sum, bucket) => sum + bucket.families, 0);
  const lit = typeof gloss.hot === 'number' ? nonZero[gloss.hot] : null;
  const said = lit
    ? (() => {
      const { name, rest } = taxonomySegmentGloss(lit, total);
      return <><span style={{ color: lit.color }}>{name}</span>{rest}</>;
    })()
    : gloss.hot === 'bar' ? taxonomyBarGloss(nonZero) : null;
  return (
    <div data-taxonomy-bar={title} style={{ marginTop: 7 }}>
      {/* Qualifier right after the label, never a third column — same rule
          the funnel rows follow, and for the same reason. */}
      <div style={{ ...SUBHEAD, display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span {...gloss.captionProps}>{title}</span>
        {scope ? <span data-taxonomy-scope={title} style={SCOPE_TAG}>{scope}</span> : null}
      </div>
      <div
        {...gloss.barProps}
        style={{ display: 'flex', height: 6, border: `1px solid ${rgba(HUD_COLORS.cyanWire, 0.14)}`, background: HUD_COLORS.trackGround }}
      >
        {nonZero.map((bucket, index) => (
          <span
            key={bucket.key}
            data-taxonomy-segment={bucket.key}
            {...gloss.segmentProps(index)}
            style={{ width: `${(bucket.count / total) * 100}%`, minWidth: 1, background: bucket.color, filter: glossSegmentFilter(gloss.hot, index), ...barFillStyle('width', reduced, true) }}
          />
        ))}
      </div>
      {/* Qualitative: one hue per script family, so the name carries the hue.
          The tail count stays `dim` — it names no segment. */}
      <GlossLine id={gloss.glossId} gloss={said} lineStyle={LEGEND_LINE}>
        <div
          data-taxonomy-legend="qualitative"
          style={{ ...LEGEND_LINE, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {named.map((bucket, index) => (
            <span key={bucket.key}>
              {index > 0 ? ' · ' : null}
              <span data-taxonomy-legend-name style={{ color: bucket.color }}>{bucket.label}</span>
              {` ${share(bucket.count, total)}`}
            </span>
          ))}
          {tailFamilies > 0 ? (
            <span style={{ color: HUD_COLORS.dim }}>{` · +${tailFamilies} <1%`}</span>
          ) : null}
        </div>
      </GlossLine>
    </div>
  );
}
