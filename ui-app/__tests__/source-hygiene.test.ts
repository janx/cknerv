// Source files are text, byte for byte.
//
// `App.tsx` once carried two raw NUL bytes inside string literals (the
// `ckbNodeIdsSig` join/split separator). The code ran exactly as meant, but
// every tool that sniffs for binary content stopped treating the file as text:
// a plain `rg ckbNodeIdsSig ui-app/src` printed nothing for it, `grep` said
// "binary file matches", and a diff viewer folded it away. The separator is
// now spelled `'\u0000'`, which evaluates to the same one-character string.
//
// THE RULE: no byte 0x00 in any source file of the frontend packages. A NUL a
// string needs is written as an escape. Font binaries shipped beside the
// source are assets, not source, and are the one thing the sweep skips.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(process.cwd(), '..');
const SOURCE_ROOTS = [
  'ui-app/src',
  'packages/ui/src',
  'packages/cache/src',
  'packages/types/src',
];
/** Binary assets that live under a source root. Everything else is text. */
const BINARY_ASSET_EXTENSIONS = new Set(['.woff2']);

function sourceFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (!BINARY_ASSET_EXTENSIONS.has(extname(entry.name))) {
        files.push(path);
      }
    }
  };
  walk(root);
  return files;
}

describe('source hygiene', () => {
  const files = SOURCE_ROOTS.flatMap((root) => sourceFiles(resolve(REPO_ROOT, root)))
    .map((path) => relative(REPO_ROOT, path));

  it('walks the source roots it names', () => {
    // A sweep that found nothing would pass for the wrong reason.
    for (const root of SOURCE_ROOTS) {
      expect(files.some((file) => file.startsWith(`${root}/`)), root).toBe(true);
    }
    expect(files).toContain('ui-app/src/App.tsx');
  });

  it('no source file contains a NUL byte', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const bytes = readFileSync(resolve(REPO_ROOT, file));
      for (let offset = bytes.indexOf(0); offset !== -1; offset = bytes.indexOf(0, offset + 1)) {
        offenders.push(`${file} @ byte ${offset}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
