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
