// The cohort card WITH a week.
//
// ⚠️ ITS SIBLING SUITE IS IN `SightedNodeCard.test.tsx`, and deliberately: the
// card without a week is what every build before the ledger rendered, and it
// is tested beside the crawler-only dialect because those two are where the
// difference between "somebody named it" and "the chain proved it" has to stay
// legible. This file is the third source — an INDEXER — and the three states
// it can arrive in, which is one distinction more than a card usually has to
// draw:
//
//   no week at all       the plate is not there        (a lookup never made)
//   a week without this cohort   the plate dashes      (a lookup that came back empty)
//   a week with it       the plate reads
//
// ⚠️ THE LIVE FIGURES BELOW ARE DATED 2026-09-02 and are here for the property
// they carry, not for the amount: the balance is above `Number.MAX_SAFE_INTEGER`
// and the address is 97 characters, which is what the measure has to survive.

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MinerNodeCard, {
  minerRowGlosses,
  type MinerNodeSubject,
} from '../../../src/components/hud/MinerNodeCard';
import { HUD_COLORS, HUD_FONTS, HUD_MOTION, HUD_TYPE } from '../../../src/components/hud/hudTheme';
import { spatialPlate } from '../../../src/components/hud/primitives';
import type {
  ProducerLedgerStanding,
  ProducerLedgerWindow,
  ProducerStanding,
} from '../../../src/derives/blockProducers.derive';

afterEach(cleanup);

const LAST_SEEN_MS = 1_700_000_000_000;
const NOW_MS = LAST_SEEN_MS + 300_000;

const PRODUCER_KEY = `0x${'eb0c0007'}${'9f76e90b'.repeat(7)}`;
const DECLARED = '0.209.0 (d166e28 2026-07-29)  bpool';

/** The payout destination the indexer resolved for the largest cohort on
 *  2026-09-02. A public address on a public chain, and 97 characters — this
 *  card's KEY row is 66, so the address is the longest identity the measure
 *  has ever had to hold. */
const PAYOUT_ADDRESS = 'ckb1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq0tpsqq08mkay9ewrfrdwlcghv62qw704s93hhsj';

const WEEK: ProducerLedgerWindow = {
  days: 7,
  fromDate: '2026-08-26',
  toDate: '2026-09-01',
  totalBlocks: 67_800,
  fetchedAtMs: 1_756_800_000_000,
  indexedTip: 20_337_488,
};

/** 84.34 PH/s — mainnet difficulty over an 8.48 s mean, the figure
 *  `networkHashRate.test.ts` pins against the explorer's own. */
const NETWORK_HS = Number(715_193_027_957_320_751n) / 8.48;

function ledger(over: Partial<ProducerLedgerStanding> = {}): ProducerLedgerStanding {
  const blocks = over.blocks ?? 41_824;
  return {
    blocks,
    share: blocks / WEEK.totalBlocks,
    address: PAYOUT_ADDRESS,
    balanceShannons: '9829812162369360',
    liveCells: 155_450,
    txCount: 4_094_449,
    lastRewardShannons: null,
    lastRewardBlock: null,
    ...over,
  };
}

function standing(over: Partial<ProducerStanding> = {}): ProducerStanding {
  const blocks = over.blocks ?? 96;
  const windowBlocks = over.windowBlocks ?? 200;
  return {
    role: 'producer',
    key: PRODUCER_KEY,
    message: DECLARED,
    blocks,
    windowBlocks,
    share: windowBlocks === 0 ? 0 : blocks / windowBlocks,
    lastSeenMs: LAST_SEEN_MS,
    fan: { drawn: false, reason: 'modal', matchedVersion: null, matched: 0, shareOfVersioned: 0 },
    ledger: ledger(),
    ...over,
  };
}

function renderCard(subject: Partial<MinerNodeSubject> = {}) {
  return render(
    <MinerNodeCard
      subject={{
        producer: subject.producer ?? standing(),
        versionedRosterSize: subject.versionedRosterSize ?? 32,
        ledgerWindow: subject.ledgerWindow === undefined ? WEEK : subject.ledgerWindow,
        networkHashRateHs: subject.networkHashRateHs === undefined
          ? NETWORK_HS
          : subject.networkHashRateHs,
      }}
      layoutSide="left"
      nowMs={NOW_MS}
      onClose={() => {}}
    />,
  );
}

function value(container: HTMLElement, row: string): string {
  return container.querySelector(`[data-miner-probe-value="${row}"]`)?.textContent ?? '';
}

function titleOf(container: HTMLElement, row: string): string | null {
  return container.querySelector(`[data-miner-probe-value="${row}"]`)?.getAttribute('title') ?? null;
}

/** T34c (B-1): a row's sentence is its GLOSS now — under a mouse it takes the
 *  footer's line (jsdom: a MouseEvent carrying the pointer's type). */
function glossOf(container: HTMLElement, row: string): string {
  const target = container.querySelector(`[data-miner-probe-fact="${row}"]`)!;
  const over = new MouseEvent('pointerover', { bubbles: true });
  Object.defineProperty(over, 'pointerType', { value: 'mouse' });
  fireEvent(target, over);
  const text = container.querySelector('[data-miner-probe-footer] [data-hud-gloss-line]')?.textContent ?? '';
  const out = new MouseEvent('pointerout', { bubbles: true });
  Object.defineProperty(out, 'pointerType', { value: 'mouse' });
  fireEvent(target, out);
  return text;
}

/** The row box. It is where the two probe hooks that used to ride a caption's
 *  span hang now, and where the MESSAGE row — the one with no value column —
 *  keeps its own hover. */
function rowOf(container: HTMLElement, row: string): Element | null {
  return container.querySelector(`[data-miner-probe-fact="${row}"]`);
}

describe('MinerNodeCard with a week', () => {
  it('states the week, the fraction and the share in one value', () => {
    const { container } = renderCard();
    expect(value(container, 'week')).toBe('41,824 / 67,800 BLK · 62%');
    // The 240-block window is still its own row, in the same grammar over its
    // own denominator. Nothing on this card averages the two.
    expect(value(container, 'blocks')).toBe('96 / 200 BLK · 48%');
  });

  it('puts the days and the dates in the gloss, where a window shape belongs', () => {
    // The VALUE counts blocks, because blocks are what was counted; seven days
    // is the shape of the window they were counted over.
    const { container } = renderCard();
    const title = glossOf(container, 'week');
    expect(title).toContain('7 COMPLETE DAYS');
    expect(title).toContain('2026-08-26');
    expect(title).toContain('2026-09-01');
    expect(title).toContain('67,800');
  });

  it('scales the network rate by the share, and marks it as a scale', () => {
    const { container } = renderCard();
    expect(value(container, 'hashrate')).toBe('≈ 52.03 PH/s');
    expect(glossOf(container, 'hashrate')).toContain('DIFFICULTY');
    // ⭐ Nothing here measured a machine, and the row says so before the
    // number does.
    expect(value(container, 'hashrate').startsWith('≈')).toBe(true);
  });

  it('has no hash rate before the chain has a cadence', () => {
    // A boot, and every rebuild after one: `networkHashRateHs` has no answer
    // until the interval ring holds something, and a dash is what that is.
    const { container } = renderCard({ networkHashRateHs: null });
    expect(value(container, 'hashrate')).toBe('—');
    // …and the rest of the plate is untouched by it. One absent input takes
    // one row.
    expect(value(container, 'week')).toBe('41,824 / 67,800 BLK · 62%');
    expect(value(container, 'harvest')).toBe('98.3 M·CKB');
  });

  it('prints the payout address shortened, and keeps the whole of it in the title', () => {
    const { container } = renderCard();
    expect(value(container, 'payout')).toBe('ckb1qzda0cr08m…2qw704s93hhsj');
    // ⭐ THE TITLE IS THE VALUE'S OWN STRING, which is what a title on a
    // truncated value has always been for (D-9: clipped text), and the
    // sentence naming who did the resolving is the row's gloss, in the
    // footer's line, instead of printing under the row (T34c).
    expect(titleOf(container, 'payout')).toBe(PAYOUT_ADDRESS);
    expect(container.textContent).not.toContain('WHAT THE INDEXER RESOLVED THE KEY ABOVE TO');
    expect(glossOf(container, 'payout')).toContain('WHAT THE INDEXER RESOLVED THE KEY ABOVE TO');
    // ⚠️ The KEY row still carries the hash, unshortened and first in ITS
    // title. The address is that lock in another notation, resolved by somebody
    // else — this card computes none of it from the key.
    expect(titleOf(container, 'key')?.startsWith(PRODUCER_KEY)).toBe(true);
  });

  it('formats a balance no double can hold, and says what it is a balance of', () => {
    const { container } = renderCard();
    expect(value(container, 'harvest')).toBe('98.3 M·CKB');
    expect(container.querySelector('[data-miner-probe-harvest-caption]')?.textContent)
      .toBe('155,450 LIVE CELLS · 4,094,449 TXS');
    // The gloss is the disclaimer the row cannot fit: a balance is a fact
    // about an ADDRESS, and one address may be swept or shared.
    expect(glossOf(container, 'harvest')).toContain('ADDRESS');
  });

  it('shows the sampled payout only on the cohort the sample landed on', () => {
    expect(renderCard().container.querySelector('[data-miner-probe-fact="paid"]')).toBeNull();
    cleanup();
    const { container } = renderCard({
      producer: standing({
        ledger: ledger({ lastRewardShannons: '55981023159', lastRewardBlock: 20_337_476 }),
      }),
    });
    expect(value(container, 'paid')).toBe('559.81 CKB · #20,337,476');
  });

  it('carries a probe hook on every row it renders', () => {
    // The hooks are how the live leg reads this card off a real screen, so a
    // row that shipped without one is a row nobody can check.
    const { container } = renderCard({
      producer: standing({
        ledger: ledger({ lastRewardShannons: '55981023159', lastRewardBlock: 20_337_476 }),
      }),
    });
    const facts = Array.from(container.querySelectorAll('[data-miner-probe-fact]'))
      .map((row) => row.getAttribute('data-miner-probe-fact'));
    expect(facts).toEqual(['blocks', 'key', 'message', 'build', 'week', 'hashrate', 'payout', 'harvest', 'paid']);
    for (const fact of facts) {
      expect(container.querySelector(`[data-miner-probe-value="${fact}"]`), fact ?? '').not.toBeNull();
    }
  });

  it('closes the module count-off rather than opening a hole in it', () => {
    // ⭐ The plate is LAST because it is the one that can be absent. Put it in
    // evidence order — between the chain's record and what the cohort says
    // about itself — and a card without a week reads MINE·01, ·02, ·04.
    const { container } = renderCard();
    expect(Array.from(container.querySelectorAll('[data-miner-probe-module]'))
      .map((section) => section.getAttribute('data-miner-probe-module')))
      .toEqual(['header', 'record', 'build', 'week']);
    const text = container.textContent ?? '';
    for (const tag of ['MINE·01', 'MINE·02', 'MINE·03', 'MINE·04']) {
      expect(text).toContain(tag);
    }
  });

  it('never prints a share without the window it was measured over', () => {
    // §9.6 across the whole card, now that two windows are on it: every
    // element whose own text reaches a percentage also reaches a window unit.
    // Split `62%` off `41,824 / 67,800 BLK` to make the row narrower and the
    // leaf carrying the percentage alone fails here.
    const { container } = renderCard();
    const withPercent = Array.from(container.querySelectorAll<HTMLElement>('*'))
      .filter((element) => (element.textContent ?? '').includes('%'));
    expect(withPercent.length).toBeGreaterThan(0);
    for (const element of withPercent) {
      expect(element.textContent).toContain('BLK');
    }
  });

  it('prints no gloss under any of its values, and keeps every one a hover away', () => {
    // ⭐⭐ THE CARD USED TO EXPLAIN ITSELF TEN TIMES over nine rows, and a
    // reader walking down a column of figures had a line of prose between every
    // two of them. Not one sentence was cut: they are the rows' glosses
    // (`minerRowGlosses`), and this test is the pair of assertions that says
    // so — absent from what the card PRINTS, present in what it answers when
    // asked.
    const { container } = renderCard({
      producer: standing({
        ledger: ledger({ lastRewardShannons: '55981023159', lastRewardBlock: 20_337_476 }),
      }),
    });
    const text = container.textContent ?? '';
    for (const gloss of [
      'OF THE RECENT BLOCKS THAT NAMED WHO THEY PAID',
      'PAYOUT LOCK HASH · THE ONLY IDENTITY THE CHAIN ATTESTS',
      'ONE HASH MAY PAY MANY MACHINES · WHICH IS WHY THIS IS A COHORT',
      'WRITTEN BY THE COHORT INTO ITS OWN BLOCKS · NOT MEASURED, AND TRIVIALLY SPOOFED',
      'PEERS THE CRAWLER HOLDS A BUILD FOR',
      'THIS IS THE BUILD ALMOST EVERY PEER WE SEE RUNS',
      'COUNTED BY AN INDEXER OVER COMPLETE DAYS, NOT BY THIS NODE',
      'THE SHARE ABOVE × DIFFICULTY OVER BLOCK CADENCE · AN ESTIMATE',
      'WHAT THE INDEXER RESOLVED THE KEY ABOVE TO',
      'ONE SAMPLED CELLBASE · NOT A TOTAL AND NOT A RATE',
    ]) {
      expect(text, gloss).not.toContain(gloss);
    }

    // Each is the row's gloss (T34c): reachable by a pointer, a keyboard and a
    // tap on the row, and said in a plate laid over the footer (`GlossPlate`),
    // never on the card's face.
    for (const [row, gloss] of [
      ['blocks', 'OF THE RECENT BLOCKS THAT NAMED WHO THEY PAID'],
      ['key', 'PAYOUT LOCK HASH · THE ONLY IDENTITY THE CHAIN ATTESTS'],
      ['key', 'ONE HASH MAY PAY MANY MACHINES · WHICH IS WHY THIS IS A COHORT'],
      ['build', 'PEERS THE CRAWLER HOLDS A BUILD FOR'],
      ['build', 'THIS IS THE BUILD ALMOST EVERY PEER WE SEE RUNS'],
      ['payout', 'WHAT THE INDEXER RESOLVED THE KEY ABOVE TO'],
    ] as ReadonlyArray<[string, string]>) {
      expect(glossOf(container, row), `${row}: ${gloss}`).toContain(gloss);
      expect(rowOf(container, row)?.querySelector('[data-hud-gloss-mark]'), `${row} wears no ◇`).not.toBeNull();
    }

    // MESSAGE, which has no value column, glosses from the row as the rest do.
    expect(glossOf(container, 'message'))
      .toBe('WRITTEN BY THE COHORT INTO ITS OWN BLOCKS · NOT MEASURED, AND TRIVIALLY SPOOFED');
    expect(rowOf(container, 'message')?.hasAttribute('title')).toBe(false);

    // ⚠️ AND THREE ROWS ALREADY SAID IT, so nothing was appended to those. A
    // gloss that carries the sentence twice is the thing this change was
    // against, one surface over — the rule is that the gloss is REACHABLE, not
    // that it is written wherever it would fit.
    expect(glossOf(container, 'week')).toContain('THE INDEXER ATTRIBUTED');
    expect(glossOf(container, 'hashrate')).toContain('DIFFICULTY OVER THE MEAN INTERVAL');
    expect(glossOf(container, 'paid')).toContain('IT IS NOT A TOTAL AND NOT A RATE');
    for (const [row, gloss] of [
      ['week', 'COUNTED BY AN INDEXER'],
      ['hashrate', 'THE SHARE ABOVE'],
      ['paid', 'ONE SAMPLED CELLBASE'],
    ] as ReadonlyArray<[string, string]>) {
      expect(glossOf(container, row), `${row} says it twice`).not.toContain(gloss);
      // …and no title carries an explanation any more (D-9).
      expect(titleOf(container, row), `${row} keeps a tooltip`).toBeNull();
    }
  });

  it('keeps the probe hooks that used to ride a caption', () => {
    // Both captions carrying a hook are gone, and both hooks are on their rows
    // with the same reading — the live leg reads this card off a real screen,
    // so a hook that vanished with its caption is a fact nobody can check.
    const { container } = renderCard();
    expect(rowOf(container, 'key')?.getAttribute('data-miner-probe-cohort-reason'))
      .toBe('ONE HASH MAY PAY MANY MACHINES · WHICH IS WHY THIS IS A COHORT');
    expect(rowOf(container, 'build')?.getAttribute('data-miner-probe-narrowing')).toBe('modal');
    // The harvest's second reading is the one line still printed under a value,
    // and it is DATA rather than a gloss: live cells and transactions are a
    // second reading of the address, not an explanation of the first.
    expect(container.querySelectorAll('[data-miner-probe-harvest-caption]')).toHaveLength(1);
  });

  it('says none of the words it is not allowed to say', () => {
    // ⚠️ THE VOCABULARY GUARD, ASKED OF THE WHOLE CARD. `MINER` claims a
    // machine and this subject may be any number of them; `PRODUCER` is the
    // derive's own name for the fact and no reader has ever seen it. The week
    // added five rows and an entire plate, which is exactly the kind of edit
    // that reintroduces a word.
    const { container } = renderCard({
      producer: standing({
        ledger: ledger({ lastRewardShannons: '55981023159', lastRewardBlock: 20_337_476 }),
      }),
    });
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/\bMINERS?\b/i);
    expect(text).not.toMatch(/producer/i);
    expect(text).toContain('POW COHORT // eb0c0007');
  });
});

describe('MinerNodeCard when the week says nothing', () => {
  it('drops the whole plate when no week reached the view', () => {
    // ⭐ A lookup that was NEVER MADE — no source declares the capability, its
    // route answered 404, or what it sent contradicted itself. The card is
    // then byte-for-byte what it was before the ledger existed, which is what
    // makes the fallback a shape rather than a hope.
    const { container } = renderCard({ ledgerWindow: null, producer: standing({ ledger: null }) });
    expect(container.querySelector('[data-miner-probe-module="week"]')).toBeNull();
    expect(container.querySelectorAll('[data-miner-probe-module]')).toHaveLength(3);
    for (const row of ['week', 'hashrate', 'payout', 'harvest', 'paid']) {
      expect(container.querySelector(`[data-miner-probe-fact="${row}"]`), row).toBeNull();
    }
    // And nothing of the week's vocabulary leaks into the card that has none.
    const text = container.textContent ?? '';
    expect(text).not.toContain('HARVEST');
    expect(text).not.toContain('ckb1');
    expect(text).not.toContain('PH/s');
  });

  it('keeps the plate and dashes the rows when the week names other cohorts', () => {
    // ⚠️ THE OTHER ABSENCE, AND IT IS A DIFFERENT SENTENCE. The week was
    // counted; this cohort is not in it — newer than the seven days, or
    // smaller than the smallest row the record carries. That is a lookup that
    // came back empty, and the house dash is what says so.
    const { container } = renderCard({ producer: standing({ ledger: null }) });
    expect(container.querySelector('[data-miner-probe-module="week"]')).not.toBeNull();
    expect(value(container, 'week')).toBe('—');
    expect(value(container, 'payout')).toBe('—');
    expect(value(container, 'harvest')).toBe('—');
    expect(container.querySelector('[data-miner-probe-harvest-caption]')).toBeNull();
    expect(container.querySelector('[data-miner-probe-fact="paid"]')).toBeNull();
    expect(glossOf(container, 'week')).toContain('NONE OF ITS ROWS');

    // …and the hash rate still reads, off the 240-block window's share, which
    // is the one window that does name this cohort. 48% of 84.34 PH/s.
    expect(value(container, 'hashrate')).toBe('≈ 40.48 PH/s');
  });

  it('dashes one row at a time when the address lookup failed', () => {
    // The ledger keeps the row and drops that row's optionals — an address
    // record that would not answer never costs the week its blocks.
    const { container } = renderCard({
      producer: standing({
        ledger: ledger({
          address: null, balanceShannons: null, liveCells: null, txCount: null,
        }),
      }),
    });
    expect(value(container, 'week')).toBe('41,824 / 67,800 BLK · 62%');
    expect(value(container, 'hashrate')).toBe('≈ 52.03 PH/s');
    expect(value(container, 'payout')).toBe('—');
    expect(value(container, 'harvest')).toBe('—');
    expect(container.querySelector('[data-miner-probe-harvest-caption]')).toBeNull();
  });
});

// B-2 (T33): the payout key and the address it resolves to are the cohort's
// two identities; each is printed shortened and copied whole.
describe('MinerNodeCard — the identities a reader takes away', () => {
  it('copies the whole payout key and the whole payout address', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { container } = renderCard();
    const key = rowOf(container, 'key') as HTMLElement;
    expect(key.getAttribute('role')).toBe('button');
    expect(key.getAttribute('aria-label')).toBe(`Copy key: ${PRODUCER_KEY}`);
    await act(async () => { fireEvent.click(key); });
    expect(writeText).toHaveBeenLastCalledWith(PRODUCER_KEY);
    expect(key.querySelector('[data-hud-copy-said]')?.textContent).toBe('COPIED');
    const payout = rowOf(container, 'payout') as HTMLElement;
    await act(async () => { fireEvent.click(payout); });
    expect(writeText).toHaveBeenLastCalledWith(PAYOUT_ADDRESS);
    // A row that prints its value whole is not a copy control.
    expect(rowOf(container, 'blocks')?.getAttribute('role')).toBeNull();
  });
});

// T34c (B-1, D-9): the card's sentences are glosses — a row that carries one
// wears the proof's dim ◇, and under a pointer, a keyboard's focus or a tap the
// footer's line reads the row's sentence, in a cell as tall as the longest of
// them, then returns to the footer's own.
describe('MinerNodeCard — its explanations, set by the HUD', () => {
  it('decides each row\'s sentence where the card decides what it draws', () => {
    const base = { declared: true, buildShare: '6 OF 32', narrowingText: 'THE COHORT MAY INCLUDE ANY OF THEM, OR NONE', ledgerWindow: WEEK, lastPaid: true };
    const all = minerRowGlosses(standing(), base);
    expect(Object.keys(all).sort()).toEqual(['blocks', 'build', 'harvest', 'hashrate', 'key', 'message', 'paid', 'payout', 'week']);
    expect(all.build).toBe('PEERS THE CRAWLER HOLDS A BUILD FOR · THE COHORT MAY INCLUDE ANY OF THEM, OR NONE');
    // A row the card does not draw has nothing to say.
    expect(Object.keys(minerRowGlosses(standing(), { ...base, declared: false, ledgerWindow: null, lastPaid: false })).sort())
      .toEqual(['blocks', 'build', 'key']);
    expect(minerRowGlosses(standing(), { ...base, buildShare: null }).build).toBe(base.narrowingText);
    // Every sentence is in the HUD's one case now that the HUD prints it.
    for (const text of Object.values(all)) expect(text).toBe(text?.toUpperCase());
  });

  it('marks every glossed row, puts it on the keyboard, and reads it in the footer on focus and on a tap', () => {
    vi.useFakeTimers();
    try {
      const { container } = renderCard();
      const footer = container.querySelector<HTMLElement>('[data-miner-probe-footer]')!;
      const line = footer.querySelector<HTMLElement>('[data-hud-gloss-line]')!;
      const glossed = Array.from(container.querySelectorAll<HTMLElement>('[data-miner-probe-fact]'))
        .filter((row) => row.querySelector('[data-hud-gloss-mark]'));
      expect(glossed.map((row) => row.dataset.minerProbeFact)).toEqual(['blocks', 'key', 'message', 'build', 'week', 'hashrate', 'payout', 'harvest']);
      for (const row of glossed) {
        expect(row.tabIndex).toBe(0);
        expect(row.getAttribute('aria-describedby')).toBe(line.id);
      }
      // Nothing is reserved for the sentences (U-40): the line they stand in
      // is a plate laid over the footer, out of flow.
      expect(footer.querySelector('[data-hud-gloss-reserve]')).toBeNull();
      expect(line.style.position).toBe('absolute');
      expect(footer.textContent).toBe('POSITION IS SCENE PLACEMENT · NONE OF ITS NODES OBSERVED · ITS MACHINES MAY ALSO STAND AS PEERS ABOVE');
      // A keyboard's focus.
      const hashrate = glossed.find((row) => row.dataset.minerProbeFact === 'hashrate')!;
      fireEvent.focus(hashrate);
      expect(line.textContent).toContain('NOTHING HERE MEASURED A MACHINE');
      expect(footer.querySelector('[data-hud-gloss]')?.getAttribute('data-hud-gloss')).toBe('gloss');
      fireEvent.blur(hashrate);
      expect(footer.querySelector('[data-hud-gloss]')?.getAttribute('data-hud-gloss')).toBe('rest');
      // A finger's tap holds it for a hold.
      const blocks = glossed[0];
      const press = new MouseEvent('pointerdown', { bubbles: true });
      Object.defineProperty(press, 'pointerType', { value: 'touch' });
      fireEvent(blocks, press);
      expect(line.textContent).toBe('OF THE RECENT BLOCKS THAT NAMED WHO THEY PAID');
      act(() => { vi.advanceTimersByTime(HUD_MOTION.hold); });
      expect(footer.querySelector('[data-hud-gloss]')?.getAttribute('data-hud-gloss')).toBe('rest');
    } finally {
      vi.useRealTimers();
    }
  });

  // U-40 (batch H, G-a): T34c reserved the footer at the height of its longest
  // sentence and stood the card 31.5 px taller at rest. The footer is the
  // plate it was before the glosses came — jsdom lays nothing out, so that is
  // stated as structure: the footer's box is one plate, styled exactly as the
  // footer was at `7402cf94`, holding exactly its own sentence; and a lit gloss
  // changes no element in flow, only ink.
  it('costs no room at rest: the footer is the plate it was, and a gloss is ink laid over it', () => {
    const { container } = renderCard();
    const footer = container.querySelector<HTMLElement>('[data-miner-probe-footer]')!;
    const inFlow = () => Array.from(footer.children).filter((child) => (child as HTMLElement).style.position !== 'absolute') as HTMLElement[];
    const [plate] = inFlow();
    expect(inFlow()).toHaveLength(1);
    // The seat itself adds nothing to the box.
    expect([footer.style.padding, footer.style.border, footer.style.margin, footer.style.minHeight, footer.style.height]).toEqual(['', '', '', '', '']);
    // …and the plate is the pre-T34c footer, property for property.
    const before = document.createElement('div');
    Object.assign(before.style, {
      padding: '5px 12px 6px 14px',
      fontFamily: HUD_FONTS.tech,
      fontSize: `${HUD_TYPE.micro}px`,
      letterSpacing: '1.2px',
      lineHeight: '1.4',
      color: HUD_COLORS.dim,
    }, Object.fromEntries(Object.entries(spatialPlate(HUD_COLORS.dim)).map(([key, value]) => [key, String(value)])));
    for (const key of ['padding', 'fontFamily', 'fontSize', 'letterSpacing', 'lineHeight', 'color', 'borderLeft', 'borderTop', 'borderBottom', 'background', 'clipPath'] as const) {
      expect(plate.style[key], key).toBe(before.style[key]);
    }
    expect(plate.textContent).toBe('POSITION IS SCENE PLACEMENT · NONE OF ITS NODES OBSERVED · ITS MACHINES MAY ALSO STAND AS PEERS ABOVE');
    const atRest = plate.getAttribute('style');
    // Every gloss the card carries, lit in turn: the same in-flow plate, its
    // style untouched; the sentence stands in the plate laid over it.
    const line = footer.querySelector<HTMLElement>('[data-hud-gloss-line]')!;
    for (const row of ['blocks', 'key', 'message', 'build', 'week', 'hashrate', 'payout', 'harvest']) {
      const target = rowOf(container, row)!;
      const over = new MouseEvent('pointerover', { bubbles: true });
      Object.defineProperty(over, 'pointerType', { value: 'mouse' });
      fireEvent(target, over);
      expect(inFlow(), row).toEqual([plate]);
      expect(plate.getAttribute('style'), row).toBe(atRest);
      expect(line.textContent?.length, row).toBeGreaterThan(20);
      expect(line.style.opacity, row).toBe('1');
      const out = new MouseEvent('pointerout', { bubbles: true });
      Object.defineProperty(out, 'pointerType', { value: 'mouse' });
      fireEvent(target, out);
    }
  });
});
