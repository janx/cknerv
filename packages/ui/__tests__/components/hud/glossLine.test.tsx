// B-1 (T34b, D-9): a segmented bar's explanations are set by the HUD — the
// legend line under the bar swaps to the segment's gloss under a pointer, a
// keyboard's focus or a tap, in ink and never in layout, and the bar is one
// keyboard stop whose arrow keys walk its segments.
import type { EnrichmentSourceStatus, NetworkAtlasRecord, TransactionHorizonRecord } from '@cknerv/types';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GLOSS_TAP_HOLD_MS,
  GlossLine,
  GlossPlate,
  glossPlateAnchor,
  glossSegmentFilter,
  glossStep,
} from '../../../src/components/hud/glossLine';
import TaxonomyBar, { taxonomyBarGloss, taxonomySegmentGloss } from '../../../src/components/hud/TaxonomyBar';
import NetworkAtlasReadout, { bucketSegmentGloss, reachSegmentGloss } from '../../../src/components/hud/NetworkAtlasReadout';
import TransactionHorizonReadout, { horizonBarGloss, horizonHourGloss } from '../../../src/components/hud/TransactionHorizonReadout';
import { HUD_COLORS, HUD_MOTION } from '../../../src/components/hud/hudTheme';
import type { ScriptFamilyBucket } from '../../../src/derives/scriptFamilies.derive';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const pointer = (type: 'pointerover' | 'pointerout' | 'pointerdown', pointerType: string) => {
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
};
const hover = (target: Element) => fireEvent(target, pointer('pointerover', 'mouse'));
const leave = (target: Element) => fireEvent(target, pointer('pointerout', 'mouse'));
const line = (scope: Element) => scope.querySelector<HTMLElement>('[data-hud-gloss-line]')!;
const glossState = (scope: Element) => scope.querySelector<HTMLElement>('[data-hud-gloss]')!.dataset.hudGloss;

const bucket = (key: string, label: string, count: number, color: string): ScriptFamilyBucket => ({ key, label, count, color, named: true, families: 1 });
const BUCKETS = [
  bucket('ckb', 'CKB', 9_700, HUD_COLORS.cyanWire),
  bucket('token', 'TOKENS', 296, HUD_COLORS.orange),
  bucket('identity', 'IDENTITIES', 4, HUD_COLORS.goldInk),
];

const source: EnrichmentSourceStatus = {
  source: 'ckbadger',
  status: 'ready',
  capabilities: ['network_atlas', 'transaction_horizon'],
  validated_anchor: { block: 100, hash: `0x${'aa'.repeat(32)}` },
};
const atlas: NetworkAtlasRecord = {
  source: 'ckbadger',
  as_of: source.validated_anchor!,
  updated_at_ms: Date.now(),
  crawl_round: 7,
  crawl_finished_at_s: 1_700_000_000,
  candidate_peers: 61,
  last_round_reachable: 9,
  foreign_peers: 1,
  exhausted_candidates: 51,
  verified_unavailable_peers: 33,
  verified_retained_peers: 42,
  new_verified_peers: 3,
  indexed_peers: 42,
  countries: [{ label: 'SG', count: 28 }, { label: 'US', count: 14 }],
  versions: [{ label: '0.119.0', count: 30 }, { label: '0.118.0', count: 12 }],
};
const horizon: TransactionHorizonRecord = {
  source: 'ckbadger',
  as_of: source.validated_anchor!,
  updated_at_ms: Date.now(),
  current_hour: 300,
  current_day: 11_204,
  hourly_counts: [100, 0, 600, 300],
  daily_counts: [9_000],
};

describe('a gloss, as a rule', () => {
  it('walks bar → each segment → the last by the arrow keys, and back to the bar', () => {
    expect(glossStep(null, 'ArrowRight', 3)).toBe(0);
    expect(glossStep('bar', 'ArrowRight', 3)).toBe(0);
    expect(glossStep(0, 'ArrowRight', 3)).toBe(1);
    expect(glossStep(2, 'ArrowRight', 3)).toBe(2);
    expect(glossStep(1, 'ArrowLeft', 3)).toBe(0);
    expect(glossStep(0, 'ArrowLeft', 3)).toBe('bar');
    expect(glossStep('bar', 'Home', 3)).toBe(0);
    expect(glossStep(0, 'End', 3)).toBe(2);
    expect(glossStep(0, 'Enter', 3)).toBeNull();
    expect(glossStep('bar', 'ArrowRight', 0)).toBeNull();
  });

  it('lights the segment and dims its neighbours in ink, and asks nothing at rest', () => {
    expect(glossSegmentFilter(null, 0)).toBeUndefined();
    expect(glossSegmentFilter('bar', 0)).toBeUndefined();
    expect(glossSegmentFilter(1, 1)).toBe('brightness(1.5)');
    expect(glossSegmentFilter(1, 0)).toBe('brightness(0.55)');
  });

  it('says NAME count · share for each surface, a counted thing never 0%', () => {
    expect(taxonomySegmentGloss(BUCKETS[2], 10_000)).toEqual({ name: 'IDENTITIES', rest: ' 4 · <1%' });
    expect(taxonomyBarGloss(BUCKETS)).toBe('CKB 97% · TOKENS 3% · IDENTITIES <1%');
    expect(bucketSegmentGloss({ label: 'SG', count: 28 }, 42)).toEqual({ name: 'SG', rest: ' 28 · 67%' });
    expect(reachSegmentGloss({ outcome: 'foreign', peers: 1, color: '#fff' }, 61))
      .toEqual({ name: 'ANOTHER CHAIN', rest: ' 1 · 2% · IDENTIFIED ON ANOTHER NETWORK' });
    expect(horizonHourGloss(3, [100, 0, 600, 300])).toBe('THIS HOUR · 300 TX · 30%');
    expect(horizonHourGloss(0, [100, 0, 600, 300])).toBe('3H AGO · 100 TX · 10%');
    expect(horizonHourGloss(1, [100, 0, 600, 300])).toBe('2H AGO · 0 TX · 0%');
    expect(horizonBarGloss(21_224_000, 24)).toBe('VALIDATED AT #21,224,000 · 24 HOURLY BUCKETS, OLDEST TO NEWEST');
  });

  it('stands the legend and the gloss in one cell, in one type, crossing on flip', () => {
    const type = { fontFamily: 'mono', fontSize: 8, lineHeight: 1.5, marginTop: 3 };
    const { container, rerender } = render(<GlossLine id="g" gloss={null} lineStyle={type}><div data-rest>LEGEND</div></GlossLine>);
    const cell = container.firstElementChild as HTMLElement;
    const [rest, gloss] = Array.from(cell.children) as HTMLElement[];
    expect(cell.style.display).toBe('grid');
    expect(rest.style.gridArea).toBe(gloss.style.gridArea);
    expect(gloss.style.fontSize).toBe('8px');
    expect(gloss.style.lineHeight).toBe('1.5');
    expect(gloss.style.marginTop).toBe('3px');
    expect(gloss.style.whiteSpace).toBe('nowrap');
    expect(rest.style.opacity).toBe('1');
    expect(gloss.style.opacity).toBe('0');
    // No text at rest — the cell's box is the legend's, which is always laid
    // out, so the page's words are exactly what they were.
    expect(gloss.textContent).toBe('');
    expect(gloss.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    rerender(<GlossLine id="g" gloss="SG 28 · 67%" lineStyle={type}><div data-rest>LEGEND</div></GlossLine>);
    expect(cell.children[0]).toBe(rest);
    expect(rest.style.opacity).toBe('0');
    expect(gloss.style.opacity).toBe('1');
    expect(gloss.textContent).toBe('SG 28 · 67%');
    // The way back fades the last gloss out rather than emptying the line…
    vi.useFakeTimers();
    rerender(<GlossLine id="g" gloss={null} lineStyle={type}><div data-rest>LEGEND</div></GlossLine>);
    expect(gloss.textContent).toBe('SG 28 · 67%');
    expect(gloss.style.opacity).toBe('0');
    // …and lets it go once the fade is over: nothing read once stays in the page.
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(gloss.textContent).toBe('');
  });
});

// U-40 (batch H, G-a): a plate's gloss is INK over the plate, never room in it.
describe('a gloss plate over its footer', () => {
  it('hangs from the footer while it fits, rises from its foot where it would leave the viewport', () => {
    // HASHRATE's five lines (≈ 66 px) under a card well above the foot.
    expect(glossPlateAnchor({ top: 900, bottom: 934 }, 66, 1080)).toBe('below');
    // The same card clamped into the bottom band, 14 px off the edge: the
    // hanging plate's last 32 px would leave the viewport.
    expect(glossPlateAnchor({ top: 1032, bottom: 1066 }, 66, 1080)).toBe('above');
    // Ending exactly on the viewport's foot still hangs; a pixel past it rises.
    expect(glossPlateAnchor({ top: 1014, bottom: 1048 }, 66, 1080)).toBe('below');
    expect(glossPlateAnchor({ top: 1015, bottom: 1049 }, 66, 1080)).toBe('above');
    // A one-line gloss is never shorter than the footer it covers.
    expect(glossPlateAnchor({ top: 1032, bottom: 1066 }, 12, 1080)).toBe('below');
    // Neither side holds the whole of it: the side that shows more.
    expect(glossPlateAnchor({ top: 40, bottom: 74 }, 400, 300)).toBe('below');
    expect(glossPlateAnchor({ top: 250, bottom: 284 }, 400, 300)).toBe('above');
  });

  const PLATE = { padding: '5px 12px 6px 14px', fontSize: 8, lineHeight: 1.4, background: 'rgb(1, 2, 3)', clipPath: 'inset(0px)' };
  const renderPlate = (gloss: string | null) => (
    <GlossPlate id="f" gloss={gloss} plateStyle={PLATE} attributes={{ 'data-footer': true }}>
      FOOTER SAYS
    </GlossPlate>
  );

  it('stands the footer\'s box in every state and lays the gloss over it, out of flow, in the footer\'s own look', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(renderPlate(null));
    const seat = container.querySelector<HTMLElement>('[data-footer]')!;
    const [ground, plate] = Array.from(seat.children) as HTMLElement[];
    // The seat adds nothing to the box: no padding, no border, no margin.
    expect([seat.style.padding, seat.style.border, seat.style.margin]).toEqual(['', '', '']);
    // In flow: the footer's own plate and nothing else.
    const inFlow = () => Array.from(seat.children).filter((child) => (child as HTMLElement).style.position !== 'absolute');
    expect(inFlow()).toEqual([ground]);
    expect(ground.style.padding).toBe('5px 12px 6px 14px');
    expect(ground.style.clipPath).toBe('inset(0px)');
    expect(seat.textContent).toBe('FOOTER SAYS');
    expect(plate.style.position).toBe('absolute');
    expect([plate.style.left, plate.style.right, plate.style.top, plate.style.minHeight]).toEqual(['0px', '0px', '0px', '100%']);
    expect(plate.style.pointerEvents).toBe('none');
    // The footer's ground, cut, padding and type, worn by the gloss too.
    for (const key of ['padding', 'background', 'clipPath', 'fontSize', 'lineHeight'] as const) {
      expect(plate.style[key], key).toBe(ground.style[key]);
    }
    expect(plate.style.opacity).toBe('0');
    expect(plate.style.transition).toBe(`opacity ${HUD_MOTION.flip}ms ${HUD_MOTION.fadeEase}`);
    const restInk = ground.firstElementChild as HTMLElement;
    expect(restInk.style.opacity).toBe('1');
    const groundStyle = ground.getAttribute('style');

    rerender(renderPlate('A SENTENCE A READER ASKED FOR'));
    // The same in-flow box, its style untouched; only ink crossed.
    expect(inFlow()).toEqual([ground]);
    expect(ground.getAttribute('style')).toBe(groundStyle);
    expect(plate.textContent).toBe('A SENTENCE A READER ASKED FOR');
    const ink = document.createElement('div');
    ink.style.color = HUD_COLORS.ink;
    expect(plate.style.color).toBe(ink.style.color);
    expect(plate.style.opacity).toBe('1');
    expect(restInk.style.opacity).toBe('0');
    expect(ground.dataset.hudGloss).toBe('gloss');
    // jsdom lays nothing out: a zero box sits far above the foot — it hangs.
    expect(plate.dataset.hudGlossPlate).toBe('below');

    // The way back fades too, then lets the sentence go.
    rerender(renderPlate(null));
    expect(plate.textContent).toBe('A SENTENCE A READER ASKED FOR');
    expect(plate.style.opacity).toBe('0');
    expect(restInk.style.opacity).toBe('1');
    act(() => { vi.advanceTimersByTime(HUD_MOTION.flip); });
    expect(plate.textContent).toBe('');
    expect(seat.textContent).toBe('FOOTER SAYS');
  });

  it('decides its side once, when a gloss lights, from the footer\'s box and its own height', () => {
    const { container, rerender } = render(renderPlate(null));
    const seat = container.querySelector<HTMLElement>('[data-footer]')!;
    const plate = seat.lastElementChild as HTMLElement;
    // A card in the bottom band: the footer 14 px off the viewport's foot.
    const foot = window.innerHeight - 14;
    const box = vi.spyOn(seat, 'getBoundingClientRect').mockReturnValue({ top: foot - 34, bottom: foot, left: 0, right: 340, width: 340, height: 34, x: 0, y: foot - 34, toJSON: () => ({}) });
    Object.defineProperty(plate, 'offsetHeight', { configurable: true, get: () => 66 });
    rerender(renderPlate('HASHRATE SAYS FIVE LINES'));
    expect(box).toHaveBeenCalledTimes(1);
    expect(plate.dataset.hudGlossPlate).toBe('above');
    expect([plate.style.top, plate.style.bottom]).toEqual(['', '0px']);
    // Re-renders that light nothing new read nothing.
    rerender(renderPlate('HASHRATE SAYS FIVE LINES'));
    expect(box).toHaveBeenCalledTimes(1);
    // A short gloss on a card high on the stage hangs again.
    box.mockReturnValue({ top: 300, bottom: 334, left: 0, right: 340, width: 340, height: 34, x: 0, y: 300, toJSON: () => ({}) });
    rerender(renderPlate('KEY SAYS ONE LINE'));
    expect(plate.dataset.hudGlossPlate).toBe('below');
    expect([plate.style.top, plate.style.bottom]).toEqual(['0px', '']);
  });
});

describe('every segmented bar in the rails answers in its own line', () => {
  it('TYPES: a segment under a mouse names itself in its hue, and leaving returns the legend', () => {
    const { container } = render(<TaxonomyBar title="TYPES" buckets={BUCKETS} />);
    const bar = container.querySelector('[data-taxonomy-bar]')!;
    const legendBefore = bar.querySelector('[data-taxonomy-legend]')!;
    expect(bar.hasAttribute('title')).toBe(false);
    expect(glossState(bar)).toBe('rest');
    const identity = bar.querySelector('[data-taxonomy-segment="identity"]')!;
    expect(identity.hasAttribute('data-hud-answers')).toBe(true);
    hover(identity);
    expect(glossState(bar)).toBe('gloss');
    expect(line(bar).textContent).toBe('IDENTITIES 4 · <1%');
    expect((line(bar).firstElementChild as HTMLElement).style.color).not.toBe('');
    expect((identity as HTMLElement).style.filter).toBe('brightness(1.5)');
    expect((bar.querySelector('[data-taxonomy-segment="ckb"]') as HTMLElement).style.filter).toBe('brightness(0.55)');
    leave(identity);
    expect(glossState(bar)).toBe('rest');
    expect((identity as HTMLElement).style.filter).toBe('');
    // The legend is the same element throughout: nothing was re-laid out.
    expect(bar.querySelector('[data-taxonomy-legend]')).toBe(legendBefore);
  });

  it('TYPES: a finger\'s tap holds the gloss for a hold, then lets it go', () => {
    vi.useFakeTimers();
    const { container } = render(<TaxonomyBar title="TYPES" buckets={BUCKETS} />);
    const bar = container.querySelector('[data-taxonomy-bar]')!;
    const token = bar.querySelector('[data-taxonomy-segment="token"]')!;
    // A finger's enter is not a hover…
    fireEvent(token, pointer('pointerover', 'touch'));
    expect(glossState(bar)).toBe('rest');
    // …its press is the ask.
    fireEvent(token, pointer('pointerdown', 'touch'));
    expect(line(bar).textContent).toBe('TOKENS 296 · 3%');
    act(() => { vi.advanceTimersByTime(GLOSS_TAP_HOLD_MS - 1); });
    expect(glossState(bar)).toBe('gloss');
    act(() => { vi.advanceTimersByTime(1); });
    expect(glossState(bar)).toBe('rest');
  });

  it('TYPES: the bar is one keyboard stop, its own gloss on focus, its segments by the arrows', () => {
    const { container } = render(<TaxonomyBar title="TYPES" buckets={BUCKETS} />);
    const track = container.querySelector<HTMLElement>('[data-hud-gloss-bar]')!;
    expect(track.tabIndex).toBe(0);
    expect(track.getAttribute('role')).toBe('group');
    expect(track.getAttribute('aria-describedby')).toBe(line(container).id);
    // A keyboard's focus: `:focus-visible`, which jsdom does not decide.
    vi.spyOn(track, 'matches').mockImplementation((selector: string) => selector === ':focus-visible');
    fireEvent.focus(track);
    expect(line(container).textContent).toBe('CKB 97% · TOKENS 3% · IDENTITIES <1%');
    fireEvent.keyDown(track, { key: 'ArrowRight' });
    expect(line(container).textContent).toBe('CKB 9,700 · 97%');
    fireEvent.keyDown(track, { key: 'End' });
    expect(line(container).textContent).toBe('IDENTITIES 4 · <1%');
    fireEvent.blur(track);
    expect(glossState(container)).toBe('rest');
  });

  it('the atlas: its caption answers with the strip\'s provenance, a bucket with itself', () => {
    const { container } = render(<NetworkAtlasReadout source={source} record={atlas} />);
    const strips = Array.from(container.querySelectorAll('[data-network-atlas-strip]'));
    expect(strips.map((strip) => strip.getAttribute('data-network-atlas-strip')))
      .toEqual(['reach', 'COUNTRIES · ALL 42 VERIFIED PEERS', 'CLIENT VERSIONS']);
    for (const strip of strips) expect(strip.hasAttribute('title')).toBe(false);
    const caption = strips[1].querySelector('[data-hud-answers]')!;
    hover(caption);
    expect(line(strips[1]).textContent).toBe('CRAWLER ROUND 7 · AS OF #100 · 2 GROUPS');
    leave(caption);
    hover(strips[1].querySelector('[data-atlas-bucket="US"]')!);
    expect(line(strips[1]).textContent).toBe('US 14 · 33%');
    hover(strips[0].querySelector('[data-reach-segment="reachable"]')!);
    expect(line(strips[0]).textContent).toBe('THIS CHAIN 9 · 15% · IDENTIFIED ON THIS NETWORK');
  });

  it('TX HORIZON: an hour says how long ago it was, its count and its share', () => {
    const { container } = render(<TransactionHorizonReadout source={source} record={horizon} />);
    const section = container.querySelector('section')!;
    expect(section.hasAttribute('title')).toBe(false);
    const hours = Array.from(container.querySelectorAll('[data-transaction-hour-count]'));
    hover(hours[2]);
    expect(line(container).textContent).toBe('1H AGO · 600 TX · 60%');
    leave(hours[2]);
    expect(glossState(container)).toBe('rest');
    const track = container.querySelector<HTMLElement>('[data-hud-gloss-bar]')!;
    vi.spyOn(track, 'matches').mockImplementation((selector: string) => selector === ':focus-visible');
    fireEvent.focus(track);
    expect(line(container).textContent).toBe('VALIDATED AT #100 · 4 HOURLY BUCKETS, OLDEST TO NEWEST');
    // A pointer's focus (a press on an hour) is not a keyboard's: it does not
    // take the hour's gloss away.
    fireEvent.blur(track);
    vi.spyOn(track, 'matches').mockImplementation(() => false);
    hover(hours[0]);
    fireEvent.focus(track);
    expect(line(container).textContent).toBe('3H AGO · 100 TX · 10%');
  });
});
