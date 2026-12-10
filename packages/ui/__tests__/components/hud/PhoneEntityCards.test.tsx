// The four network dialects on a phone (T15): paged, seated, each fact once,
// at the phone's type floor and a hand's reach. The desktop cards render as
// they did (their own suites pin that); here, only that a card handed no
// phone is still the desktop card.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PeerLinkCard from '../../../src/components/hud/PeerLinkCard';
import NodeSelfCard from '../../../src/components/hud/NodeSelfCard';
import MinerNodeCard from '../../../src/components/hud/MinerNodeCard';
import SightedNodeCard from '../../../src/components/hud/SightedNodeCard';
import { HUD_TYPE } from '../../../src/components/hud/hudTheme';
import type { PeerMiningCandidacy } from '../../../src/derives/blockProducers.derive';
import type { PhoneCardMeasure } from '../../../src/components/sceneInspection';
import * as F from '../../derives/entityCardFixtures';

afterEach(cleanup);

const SEAT: PhoneCardMeasure = { width: 340, maxHeight: 300 };

const CANDIDACY = {
  role: 'candidate',
  oneOf: 6,
  version: F.LOCAL_VERSION,
  producerKeys: ['0xab'],
} as unknown as PeerMiningCandidacy;

function peerCard(props: Partial<Parameters<typeof PeerLinkCard>[0]> = {}) {
  return render(
    <PeerLinkCard
      peer={F.peer()}
      tip={F.TIP}
      localVersion={F.LOCAL_VERSION}
      sighting={F.sighting()}
      onClose={() => {}}
      phone
      phoneMeasure={SEAT}
      {...props}
    />,
  );
}

const CARDS = [
  { name: 'peer', render: () => peerCard({ candidacy: CANDIDACY }) },
  {
    name: 'local node',
    render: () => render(
      <NodeSelfCard node={F.node} chain={F.chain} peers={F.PEERS} sighting={F.sighting()} onClose={() => {}} phone phoneMeasure={SEAT} />,
    ),
  },
  {
    name: 'cohort',
    render: () => render(<MinerNodeCard subject={F.cohort()} nowMs={F.NOW_MS} onClose={() => {}} phone phoneMeasure={SEAT} />),
  },
  {
    name: 'sighted',
    render: () => render(
      <SightedNodeCard node={F.rosterNode()} sighting={F.sighting()} candidacy={CANDIDACY} nowMs={F.NOW_MS} onClose={() => {}} phone phoneMeasure={SEAT} />,
    ),
  },
];

const tags = (root: ParentNode) => Array.from(root.querySelectorAll<HTMLButtonElement>('[data-plate-page-tag]'));
const code = (root: ParentNode) => root.querySelector('[data-plate-page-code]')?.textContent;

/** Every text node's size: the nearest inline `font-size` up to the card (E's
 *  walk, `CellDetailPanel.phone.pages.test.tsx`). */
function textSizes(root: HTMLElement): Array<{ text: string; px: number }> {
  const out: Array<{ text: string; px: number }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    if (text === '') continue;
    let element: HTMLElement | null = node.parentElement;
    let px = 0;
    while (element && element !== root.parentElement) {
      const size = element.style.fontSize;
      if (size) { px = Number.parseFloat(size); break; }
      element = element.parentElement;
    }
    out.push({ text, px });
  }
  return out;
}

describe('the link probe on a phone (T15)', () => {
  it('is one plate as wide as its seat and as tall as its tallest page, under a 44 px head and its tags', () => {
    const { container } = peerCard();
    const card = container.querySelector<HTMLElement>('[data-peer-probe-card][data-entity-card-phone]')!;
    expect(card).not.toBeNull();
    expect(card.style.width).toBe('340px');
    // Chrome 91 and DOSSIER's five 40 px rows: 291, under the seat's 300.
    expect(card.style.height).toBe('291px');
    expect(card.querySelector('[data-entity-card-title]')?.textContent).toBe('PEER // QmZgcFN3');
    expect(card.querySelector('[data-peer-probe-evidence]')?.textContent).toBe('LINKED');
    expect(tags(card).map((tag) => tag.textContent)).toEqual(['LINK', 'SIGNAL', 'DOSSIER']);
    expect(code(card)).toBe('LINK·01');
    // No plate of the desktop card stands on a phone.
    expect(card.querySelector('[data-peer-probe-module]')).toBeNull();
  });

  it('turns its pages by the tags, the code following the page', () => {
    const { container } = peerCard();
    fireEvent.click(tags(container)[1]);
    expect(container.querySelector('[data-plate-page="signal"]')).not.toBeNull();
    expect(container.querySelector('[data-peer-probe-compass]')).not.toBeNull();
    expect(code(container)).toBe('LINK·02');
    fireEvent.click(tags(container)[2]);
    expect(container.querySelector('[data-plate-page="dossier"]')).not.toBeNull();
    expect(code(container)).toBe('LINK·05');
    // The tags never moved: the card's height is the same on every page.
    expect(container.querySelector<HTMLElement>('[data-entity-card-phone]')!.style.height).toBe('291px');
  });

  it('opens a new peer on its first page', () => {
    const { container, rerender } = peerCard();
    fireEvent.click(tags(container)[2]);
    rerender(
      <PeerLinkCard peer={F.peer({ node_id: 'QmOtherPeer01234' })} tip={F.TIP} localVersion={F.LOCAL_VERSION}
        sighting={F.sighting()} onClose={() => {}} phone phoneMeasure={SEAT} />,
    );
    expect(container.querySelector('[data-plate-page="link"]')).not.toBeNull();
  });

  it('tints the tether from a LINE FACTS fact, as the desktop row does', () => {
    const onFacetChange = vi.fn();
    const { container } = peerCard({ onFacetChange });
    const sync = container.querySelector<HTMLButtonElement>('[data-entity-card-fact="sync"]')!;
    expect(sync.tagName).toBe('BUTTON');
    act(() => { sync.click(); });
    expect(onFacetChange).toHaveBeenLastCalledWith('sync');
    expect(sync.getAttribute('aria-pressed')).toBe('true');
    act(() => { sync.click(); });
    expect(onFacetChange).toHaveBeenLastCalledWith(null);
    // PING is a reading, never a facet.
    expect(container.querySelector('[data-entity-card-fact="ping"]')!.tagName).toBe('SPAN');
  });

  it('keeps LINK LOST and the mining question in the head', () => {
    const { container } = peerCard({ linkLost: true, candidacy: CANDIDACY });
    expect(container.querySelector('[data-peer-probe-evidence="lost"]')?.textContent).toBe('LINK LOST');
    expect(container.querySelector('[data-entity-card-head-line] [data-mining-candidacy]')?.textContent)
      .toBe('IN A MINING COHORT? · 1 OF 6 ON THIS BUILD');
    // A second head line is 20 px of chrome: 311 asked, 300 given.
    expect(container.querySelector<HTMLElement>('[data-entity-card-phone]')!.style.height).toBe('300px');
  });

  it('declares the page that runs past its room as the one thing that scrolls, by how much', () => {
    const { container } = peerCard({ phoneMeasure: { width: 340, maxHeight: 200 } });
    const card = container.querySelector<HTMLElement>('[data-entity-card-phone]')!;
    expect(card.style.height).toBe('200px');
    expect(card.style.overflowY).toBe('');
    const link = container.querySelector<HTMLElement>('[data-plate-page="link"]')!;
    expect(link.getAttribute('data-plate-page-scroll')).toBe('auto');
    expect(link.getAttribute('data-entity-card-overflow')).toBe(String(132 - (200 - 91)));
    fireEvent.click(tags(container)[1]);
    const signal = container.querySelector<HTMLElement>('[data-plate-page="signal"]')!;
    expect(signal.getAttribute('data-plate-page-scroll')).toBe('auto');
    const roomy = peerCard({ phoneMeasure: { width: 340, maxHeight: 400 } });
    expect(roomy.container.querySelector('[data-plate-page="link"]')!.getAttribute('data-plate-page-scroll')).toBe('none');
  });

  it('is the desktop card wherever it is handed no phone', () => {
    const { container } = render(
      <PeerLinkCard peer={F.peer()} tip={F.TIP} localVersion={F.LOCAL_VERSION} sighting={F.sighting()} onClose={() => {}} />,
    );
    expect(container.querySelector('[data-entity-card-phone]')).toBeNull();
    expect(container.querySelector('[data-peer-probe-module="facts"]')).not.toBeNull();
  });
});

describe('the four entity cards on a phone (T15)', () => {
  it('pages the self probe SELF · DOSSIER, its chain and role in the masthead', () => {
    const { container } = CARDS[1].render();
    expect(container.querySelector('[data-node-probe-card][data-entity-card-phone]')).not.toBeNull();
    expect(tags(container).map((tag) => tag.textContent)).toEqual(['SELF', 'DOSSIER']);
    expect(code(container)).toBe('SELF·01');
    expect(container.querySelector('[data-node-probe-role]')?.textContent).toBe('CKB · OBSERVER');
    expect(container.querySelector('[data-entity-card-fact="lag"]')?.textContent).toContain('WE LAG 6 BLOCKS');
  });

  it('pages the cohort RECORD · BUILD · WEEK, its chip and last block on the head\'s second line', () => {
    const { container } = CARDS[2].render();
    expect(tags(container).map((tag) => tag.textContent)).toEqual(['RECORD', 'BUILD', 'WEEK']);
    const line = container.querySelector('[data-entity-card-head-line]')!;
    expect(line.querySelector('[data-miner-probe-evidence="chain"]')?.textContent).toBe('CHAIN ATTESTED');
    expect(line.querySelector('[data-miner-probe-last-block]')?.textContent).toBe('LAST BLOCK 5M 00S');
  });

  it('pages the sighted node RECORD · DOSSIER under the word its evidence earns', () => {
    const { container } = CARDS[3].render();
    expect(container.querySelector('[data-entity-card-title]')?.textContent).toBe('SIGHTED // QmSighte');
    expect(container.querySelector('[data-sighted-probe-evidence="named"]')?.textContent).toBe('NAMED');
    expect(tags(container).map((tag) => tag.textContent)).toEqual(['RECORD', 'DOSSIER']);
    expect(code(container)).toBe('SGHT·02');
  });

  it.each(CARDS)('sets nothing under the phone\'s floor, on any page — $name', ({ render: draw }) => {
    const { container } = draw();
    const card = container.querySelector<HTMLElement>('[data-entity-card-phone]')!;
    for (let index = 0; index < tags(card).length; index += 1) {
      fireEvent.click(tags(card)[index]);
      const small = textSizes(card).filter((entry) => entry.px < HUD_TYPE.section);
      expect(small).toEqual([]);
      // Values at the title rung.
      for (const value of Array.from(card.querySelectorAll<HTMLElement>('[data-plate-fact-value]'))) {
        expect(value.style.fontSize).toBe(`${HUD_TYPE.title}px`);
      }
    }
  });

  it.each(CARDS)('gives a hand its reach: 44 px tags, a 44 × 44 close, 44 px rows where a fact is pressed — $name', ({ render: draw }) => {
    const { container } = draw();
    const card = container.querySelector<HTMLElement>('[data-entity-card-phone]')!;
    for (const tag of tags(card)) {
      expect(tag.style.height).toBe('44px');
      expect(tag.style.minWidth).toBe('44px');
    }
    const close = card.querySelector<HTMLElement>('button[aria-label="close"]')!;
    expect(close.style.width).toBe('44px');
    expect(close.style.height).toBe('44px');
    for (let index = 0; index < tags(card).length; index += 1) {
      fireEvent.click(tags(card)[index]);
      const grid = card.querySelector<HTMLElement>('[data-plate-fact-grid]');
      if (!grid) continue;
      const pressed = grid.querySelector('button[data-plate-fact]') !== null;
      expect(grid.style.gridAutoRows).toBe(pressed ? '44px' : '40px');
    }
  });
});
