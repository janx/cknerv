// D-13: an id's head starts after the prefix every id of its kind shares — a
// peer id's `Qm`, a key's `0x` — so a masthead's eight characters all say
// which node it is.
import { describe, expect, it } from 'vitest';
import { ID_HEAD_LENGTH, idHead } from '../../src/derives/idHead.derive';

describe('an id\'s head (D-13)', () => {
  it('prints eight characters after the constant Qm and 0x, and eight of anything else', () => {
    expect(ID_HEAD_LENGTH).toBe(8);
    expect(idHead('QmZgcFN3ab0123456789')).toBe('ZgcFN3ab');
    expect(idHead(`0x${'eb0c0007'}${'9f76e90b'.repeat(7)}`)).toBe('eb0c0007');
    expect(idHead('12D3KooWabcdefgh')).toBe('12D3KooW');
    // Short ids print whole after their prefix; nothing is invented.
    expect(idHead('QmAb')).toBe('Ab');
    expect(idHead('')).toBe('');
  });
});
