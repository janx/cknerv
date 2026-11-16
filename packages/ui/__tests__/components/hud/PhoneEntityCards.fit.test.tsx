// T15b on the card itself: LINK stands its six facts in three rows and does
// not scroll in the smallest room measured live; SIGNAL's compass takes its
// page's height instead of the page scrolling (O-27, O-28). The desktop card
// keeps its 128 px compass (`PeerLinkCard.test.tsx` pins the rest).
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import PeerLinkCard from '../../../src/components/hud/PeerLinkCard';
import { entityCardChromePx } from '../../../src/derives/entityCardPages.derive';
import * as F from '../../derives/entityCardFixtures';

afterEach(cleanup);

/** A seat whose page room is `room` px under a one-line head. */
const seatFor = (room: number) => ({ width: 340, maxHeight: room + entityCardChromePx(1) });

function peerCard(room: number, overrides: Parameters<typeof F.peer>[0] = {}) {
  return render(
    <PeerLinkCard
      peer={F.peer({ version: '0.210.0 (2592ddf 2026-09-17)', addr: '::ffff:52.29.8.248:8114', ...overrides })}
      tip={F.TIP}
      localVersion={F.LOCAL_VERSION}
      sighting={F.sighting()}
      onClose={() => {}}
      phone
      phoneMeasure={seatFor(room)}
    />,
  );
}
const tag = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`[data-plate-page-tag="${id}"]`)!;

describe('a peer\'s card on a phone, fitted to its seat (T15b)', () => {
  it('stands LINK in a 133 px page without a scroller: six facts, three rows, each printed whole', () => {
    const { container } = peerCard(133);
    const link = container.querySelector<HTMLElement>('[data-plate-page="link"]')!;
    expect(link.getAttribute('data-plate-page-scroll')).toBe('none');
    expect(link.getAttribute('data-entity-card-overflow')).toBe('0');
    const value = (key: string) => container.querySelector(`[data-entity-card-fact="${key}"] [data-plate-fact-value]`)?.textContent;
    const note = (key: string) => container.querySelector(`[data-entity-card-fact="${key}"] [data-plate-fact-note]`)?.textContent;
    expect(value('sync')).toBe('1 BEHIND');
    expect(note('sync')).toBe(`#${(F.TIP - 1).toLocaleString('en-US')}`);
    expect(value('version')).toBe('0.210.0');
    expect(note('version')).toBe('2592ddf');
    expect(value('addr')).toBe('52.29.8.248');
    expect(note('addr')).toBe(':8114');
    expect(link.textContent).not.toContain('2026-09-17');
    expect(link.textContent).not.toContain(F.TIP.toLocaleString('en-US'));
  });

  it('stands a 21-character IPv4 peer\'s LINK in a 133 px page too: the host the value, the port its note (O-35)', () => {
    const { container } = peerCard(133, { addr: '120.152.236.172:54308' });
    const link = container.querySelector<HTMLElement>('[data-plate-page="link"]')!;
    expect(link.getAttribute('data-plate-page-scroll')).toBe('none');
    expect(link.getAttribute('data-entity-card-overflow')).toBe('0');
    const addr = container.querySelector('[data-entity-card-fact="addr"]')!;
    expect(addr.querySelector('[data-plate-fact-value]')?.textContent).toBe('120.152.236.172');
    expect(addr.querySelector('[data-plate-fact-note]')?.textContent).toBe(':54308');
  });

  it('lets only a true IPv6 peer\'s LINK scroll, by the row its address takes', () => {
    const { container } = peerCard(133, { addr: '2a01:4f8:c17:2b4d::1:8115' });
    const link = container.querySelector<HTMLElement>('[data-plate-page="link"]')!;
    expect(link.getAttribute('data-plate-page-scroll')).toBe('auto');
    expect(link.getAttribute('data-entity-card-overflow')).toBe(String(4 * 44 - 133));
  });

  it('draws SIGNAL\'s compass to its page in a 133 px room, and the page does not scroll', () => {
    const { container } = peerCard(133);
    fireEvent.click(tag(container, 'signal'));
    const signal = container.querySelector<HTMLElement>('[data-plate-page="signal"]')!;
    expect(signal.getAttribute('data-plate-page-scroll')).toBe('none');
    const page = container.querySelector<HTMLElement>('[data-peer-probe-signal-page]')!;
    expect(page.style.height).toBe('133px');
    expect(page.dataset.peerProbeCompassSize).toBe('121');
    const compass = container.querySelector<SVGElement>('[data-peer-probe-compass]')!;
    expect(compass.getAttribute('width')).toBe('121');
    expect(compass.getAttribute('height')).toBe('121');
    expect(compass.getAttribute('viewBox')).toBe('0 0 128 128');
  });

  it('keeps the compass at its own 128 where the room holds it', () => {
    const { container } = peerCard(195);
    fireEvent.click(tag(container, 'signal'));
    expect(container.querySelector<HTMLElement>('[data-peer-probe-signal-page]')!.style.height).toBe('140px');
    expect(container.querySelector('[data-peer-probe-compass]')!.getAttribute('width')).toBe('128');
  });

  it('leaves the desktop card\'s compass at 128', () => {
    const { container } = render(
      <PeerLinkCard peer={F.peer()} tip={F.TIP} localVersion={F.LOCAL_VERSION} sighting={F.sighting()} onClose={() => {}} />,
    );
    const compass = container.querySelector('[data-peer-probe-compass]')!;
    expect(compass.getAttribute('width')).toBe('128');
    expect(compass.getAttribute('height')).toBe('128');
  });
});
