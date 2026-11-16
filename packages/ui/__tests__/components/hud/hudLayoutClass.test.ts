import { describe, expect, it } from 'vitest';
import {
  HUD_PHONE_MAX_HEIGHT_PX,
  HUD_PHONE_MAX_WIDTH_PX,
  HUD_PHONE_QUERY,
  PHONE_DOCK_RIGHT_QUERY,
  hudLayoutClassAt,
  phoneDockAt,
} from '../../../src/components/hud/hudLayoutClass';

/** The query string itself, evaluated the way a browser reads it: a comma is
 *  OR, and `max-*` is inclusive. Only the two features the query uses are
 *  understood — anything else would be a query this table does not cover, and
 *  the evaluator says so rather than guessing. */
function queryMatches(query: string, width: number, height: number): boolean {
  return query.split(',').some((clause) => {
    const m = /^\s*\(max-(width|height):\s*(\d+)px\)\s*$/.exec(clause);
    if (!m) throw new Error(`unread clause: ${clause}`);
    return (m[1] === 'width' ? width : height) <= Number(m[2]);
  });
}

// Every page the phone review measured, the tablets either side of the line,
// and the four edges of the two thresholds.
const TABLE: readonly [string, number, number, 'phone' | 'rails'][] = [
  ['iPhone 15 portrait', 393, 852, 'phone'],
  ['the mock, portrait', 393, 659, 'phone'],
  ['small Android, portrait', 360, 668, 'phone'],
  ['the mock, on its side', 852, 393, 'phone'],
  ['iPhone Pro Max, on its side', 932, 430, 'phone'],
  ['the widest phone width', HUD_PHONE_MAX_WIDTH_PX, 900, 'phone'],
  ['one px wider', HUD_PHONE_MAX_WIDTH_PX + 1, 900, 'rails'],
  ['the tallest phone height', 900, HUD_PHONE_MAX_HEIGHT_PX, 'phone'],
  ['one px taller', 900, HUD_PHONE_MAX_HEIGHT_PX + 1, 'rails'],
  ['iPad mini, portrait', 744, 1133, 'rails'],
  ['iPad mini, on its side', 1133, 744, 'rails'],
  ['iPad Air 11", portrait', 820, 1180, 'rails'],
  ['iPad Air 11", on its side', 1180, 820, 'rails'],
  ['10.2" iPad, on its side', 1080, 810, 'rails'],
  ['laptop', 1280, 800, 'rails'],
  ['desktop', 1920, 1080, 'rails'],
];

describe('the HUD layout class', () => {
  it('is one query: a phone in portrait or a phone on its side', () => {
    expect(HUD_PHONE_QUERY).toBe('(max-width: 560px), (max-height: 500px)');
  });

  it.each(TABLE)('reads %s (%i×%i) as %s', (_name, width, height, expected) => {
    expect(hudLayoutClassAt(width, height)).toBe(expected);
    // …and the query a browser is handed says the same thing.
    expect(queryMatches(HUD_PHONE_QUERY, width, height) ? 'phone' : 'rails').toBe(expected);
  });

  it('docks a sheet under the stage in portrait and beside it on its side', () => {
    expect(phoneDockAt(393, 852)).toBe('bottom');
    expect(phoneDockAt(360, 668)).toBe('bottom');
    expect(phoneDockAt(852, 393)).toBe('right');
    // A square page has no height to spare either.
    expect(phoneDockAt(500, 500)).toBe('right');
    expect(PHONE_DOCK_RIGHT_QUERY).toBe('(min-aspect-ratio: 1/1)');
  });
});
