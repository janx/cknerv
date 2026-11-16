import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

describe('index.html — no text inflation (T10)', () => {
  it('tells the browser to leave the HUD\'s type at 100%, in both spellings', () => {
    // iOS Safari reads only the prefix; the standard spelling is for the rest.
    const rule = /(?:^|\s)html\s*\{([^}]*)\}/m.exec(INDEX_HTML)?.[1] ?? '';
    expect(rule).toMatch(/-webkit-text-size-adjust\s*:\s*100%/);
    expect(rule).toMatch(/(?<!-webkit-)text-size-adjust\s*:\s*100%/);
  });
});
