/**
 * A long identity's head, as a masthead prints it: the eight characters that
 * tell two of them apart.
 *
 * Every peer id on the wire is a base58 multihash, and every one of them opens
 * `Qm` — the hash's own header, the same two characters on every node in the
 * colony. A payout key opens `0x`, which is notation. Both are chrome rather
 * than identity, and they cost two of the eight characters a masthead has room
 * for: `PEER // QmZgcFN3` told a reader six things about a node and twice told
 * them it was a node (D-13; the cohort card already stripped its `0x` for the
 * same reason). So the head starts after whichever of the two stands there.
 *
 * ONE function for every id the HUD shortens — the link probe's, the sighted
 * card's and the cohort's mastheads, their accessible names and the phone's —
 * so two cards can never print the same node two ways.
 */
export const ID_HEAD_LENGTH = 8;

/** The prefixes that are the same on every id of their kind. */
const CONSTANT_ID_PREFIXES = ['Qm', '0x'] as const;

export function idHead(id: string): string {
  const prefix = CONSTANT_ID_PREFIXES.find((candidate) => id.startsWith(candidate));
  return (prefix ? id.slice(prefix.length) : id).slice(0, ID_HEAD_LENGTH);
}
