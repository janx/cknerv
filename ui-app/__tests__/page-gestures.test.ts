import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/** Every declaration block the shell's stylesheet gives one selector, joined:
 *  a property may live in any of them. */
function rulesFor(selector: 'html' | 'body'): string {
  const pattern = new RegExp(`(?:^|\\s)${selector}\\s*\\{([^}]*)\\}`, 'gm');
  return Array.from(INDEX_HTML.matchAll(pattern), (match) => match[1]).join(';');
}

describe('index.html — the page keeps its gestures off the instrument (B-6)', () => {
  it('draws no tap rectangle over a press the HUD answers itself', () => {
    expect(rulesFor('html')).toMatch(/-webkit-tap-highlight-color\s*:\s*transparent/);
  });

  it('lets no drag on the chrome rubber-band the document', () => {
    expect(rulesFor('html')).toMatch(/overscroll-behavior\s*:\s*none/);
    expect(rulesFor('body')).toMatch(/overscroll-behavior\s*:\s*none/);
  });
});
