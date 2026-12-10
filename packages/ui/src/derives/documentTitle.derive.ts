import type { StreamHealthChannels } from './streamHealth.derive';

// The tab is a readout (report E, E-13): `CKNERV · #<tip>`, and the hosted
// name between them when the dashboard is public. A background tab is most of
// what a chain visualiser is for, and the tip is the one number that answers
// "is it still alive" without switching windows — which it could not answer
// NO to (report E, E-11; C-9): a page whose data plane had frozen ten minutes
// earlier read exactly as a live one. While the data is frozen the title says
// so first, in the HUD's case, before the tip it can no longer vouch for.

export const FROZEN_TITLE_PREFIX = 'FROZEN · ';

export function hudDocumentTitle(
  hostedName: string | undefined,
  tip: number,
  frozen: boolean,
): string {
  const name = hostedName === undefined ? 'CKNERV' : `CKNERV · ${hostedName}`;
  const title = `${name} · #${tip.toLocaleString('en-US')}`;
  return frozen ? `${FROZEN_TITLE_PREFIX}${title}` : title;
}

/**
 * Whether the TIP the title carries is frozen — the one thing `FROZEN · `
 * says (U-30).
 *
 * The prefix is a statement about the number beside it, not about the data
 * plane at large. With only the semantics (or the cells) stream stale the tip
 * still advances, and a tab reading `FROZEN · CKNERV · #…` over a moving
 * number contradicts itself; the band, which names WHICH channel froze, is
 * where that outage is told. Two readings freeze the tip itself:
 *
 * - the chain stream is stale — the socket the tip arrives on has gone quiet;
 * - the node is unreachable — the server's adapter has died, the chain socket
 *   stays perfectly live, and the server heartbeats a tip that cannot move
 *   (`StreamHealthChannels.node`). That is the commonest real fault of a
 *   local tool, and the tab is exactly where it went unnoticed.
 *
 * A quarantined projection is not one of them: the node still produces blocks
 * and the tip still advances while one view of it stops being built.
 */
export function titleTipFrozen(channels: StreamHealthChannels | undefined): boolean {
  if (channels === undefined) return false;
  return channels.chain.phase === 'stale' || channels.node?.fault?.kind === 'unreachable';
}
