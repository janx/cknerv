// The app shell's chrome, held to the HUD's type discipline.
//
// `packages/ui/__tests__/components/hud/hudDiscipline.test.ts` keeps the HUD
// on one palette, one type ladder and the faces it ships, and it stops at the
// package boundary on purpose: `packages/ui` registers every `@font-face`, so
// a promise about coverage is that package's to make. The app shell draws
// chrome of its own in that same overlay — the empty-stage notice, SND·06, the
// stage notices, the dev panel's skin — and for as long as nothing read it,
// two of those surfaces re-typed the mono stack without the symbol face behind
// it and spelled sizes off the ladder, and a third set its root between two
// rungs. Nothing errored; a `↗` came out of whatever monospace the reader's
// machine had.
//
// So this is the same oracle, one directory over, built the way the other one
// learned to build itself. It reads source with its comments stripped, and it
// states GENERAL rules rather than a list of known offenders — the other file
// spent a year growing a ban list that only caught values somebody had already
// noticed, and deleted it. Three rules, over every `.tsx` under `src/` whose
// name does not contain `Lab` (the four review routes keep their own look),
// and anything they catch is fixed rather than listed:
//
//   (a) THE STACK COMES FROM `HUD_FONTS`. No string anywhere in the code names
//       a CSS generic family or quotes a family a HUD stack names, and every
//       `fontFamily`, `font-family` and `font:` shorthand reads its family
//       from the token. Asked of the whole file, not of `fontFamily:` sites
//       alone: a stack re-typed into a constant or a shorthand template is
//       exactly how F13's lived.
//
//   (b) EVERY SIZE IS A RUNG. Each `fontSize`, `font-size`, size table and
//       `font:` shorthand size is a `HUD_TYPE` rung written as a number, or a
//       reference to one.
//
//   (c) NO MARK THE HUD FACES CANNOT DRAW. Every character above ASCII in
//       RENDERED copy is carried by every DOM voice (the other oracle's DOM
//       tier: a chrome site may be restyled from one voice to another in a
//       line), or is Han in the mincho subset in a file that asks for
//       `HUD_FONTS.cjk`. The face inventory is READ from the other oracle,
//       where `src/fonts/README.md` says it lives and where it is ringed to
//       the bytes by SHA-256, not typed a second time here.
//
// There is no exemption list. `MICHELLE ♥` is a track's artist string —
// content, not copy — and it needs no exemption because it is not drawn: the
// artist reaches only the SoundCloud link's accessible name. That premise is
// pinned at the bottom of this file rather than assumed.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { HUD_FONTS, HUD_TYPE } from '@cknerv/ui';
import Jukebox, { JUKEBOX_TRACKS } from '../src/Jukebox';

const APP_DIR = resolve(process.cwd(), 'src');
const UI_DIR = resolve(process.cwd(), '../packages/ui');

/** The other oracle's stripper, deliberately the same one: a source with its
 *  comments taken out, because this repository's comments argue about the very
 *  stacks, sizes and glyphs the rules below ban, including the ones that were
 *  deleted. Its one blind spot is a `//` inside a string or JSX text, which it
 *  reads as a comment; in the chrome that is only ever a URL, or the header's
 *  `//` separator, which stands on a line of its own. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

type Source = { name: string; text: string };

function readSources(root: string): Source[] {
  const sources: Source[] = [];
  const walk = (directory: string, prefix: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(join(directory, entry.name), name);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name)) continue;
      sources.push({ name, text: readFileSync(join(directory, entry.name), 'utf8') });
    }
  };
  walk(root, '');
  return sources;
}

/** Everything under `src/`, for the one question that has to be asked of the
 *  whole app: who reads a field (rule c). */
const APP_SOURCES = readSources(APP_DIR);

/** The jurisdiction (D-8): every `.tsx` whose own name does not say `Lab`. */
function isChrome(name: string): boolean {
  const base = name.slice(name.lastIndexOf('/') + 1);
  return base.endsWith('.tsx') && !base.includes('Lab');
}

const CHROME = APP_SOURCES.filter((source) => isChrome(source.name));

/** A name bound straight to a token — `const MONO = HUD_FONTS.mono;` — reads
 *  the token as surely as the token does. */
function tokenAliases(text: string, token: 'HUD_FONTS' | 'HUD_TYPE'): Set<string> {
  const aliases = new Set<string>();
  const binding = new RegExp(`(?:const|let)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${token}\\.\\w+\\s*;`, 'g');
  for (const match of text.matchAll(binding)) aliases.add(match[1]);
  return aliases;
}

/** `${HUD_TYPE.x}` or `HUD_TYPE.x`, or a name bound to one. */
function isTokenReference(expression: string, token: 'HUD_FONTS' | 'HUD_TYPE', aliases: Set<string>): boolean {
  const bare = expression.trim().replace(/^\$\{\s*/, '').replace(/\s*\}$/, '').trim();
  return new RegExp(`^${token}\\.\\w+$`).test(bare) || aliases.has(bare);
}

// ——— (a) the stack ——————————————————————————————————————————————————————

/** CSS's generic families. In code, any of them is a stack being typed: an
 *  identifier cannot hold a hyphen, and none of these words is chrome copy. */
const GENERIC_FAMILY = /(?<![\w-])(?:ui-monospace|ui-sans-serif|ui-serif|ui-rounded|monospace|sans-serif|serif|system-ui|cursive|fantasy)(?![\w-])/g;

/** Every family a HUD stack names, read off the token itself, so a face added
 *  to `HUD_FONTS` is covered the day it is added. */
const HUD_FAMILY_NAMES: readonly string[] = [...new Set(
  Object.values(HUD_FONTS).flatMap((stack) => [...stack.matchAll(/'([^']+)'/g)].map((match) => match[1])),
)];

/** A `font:` shorthand, in all three places it is written: a style prop's
 *  template or string, and a stylesheet string's declaration. */
const FONT_SHORTHAND = /(?<![\w$-])font\s*:\s*(`(?:[^`\\]|\\.)*`|'[^'\n]*'|"[^"\n]*"|(?:\$\{[^}]*\}|[^;}`'"\n,])+)/g;

/** Where a family is named on its own: the style prop, the JSX/SVG attribute,
 *  and the CSS spelling. */
const FAMILY_SITE = /(?<![\w$-])(?:fontFamily\s*:\s*([^,}\n]+)|fontFamily=\{([^}]*)\}|fontFamily=(["'][^"'\n]*["'])|font-family\s*:\s*((?:\$\{[^}]*\}|[^;}`'"\n])+))/g;

function unquote(value: string): string {
  return /^[`'"]/.test(value) ? value.slice(1, -1) : value;
}

/** What rule (a) says about one source text. */
function stackFindings(text: string): string[] {
  const findings: string[] = [];
  for (const match of text.matchAll(GENERIC_FAMILY)) {
    findings.push(`types the generic family \`${match[0]}\``);
  }
  for (const family of HUD_FAMILY_NAMES) {
    if (new RegExp(`['"]${family.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(text)) {
      findings.push(`quotes the family '${family}'`);
    }
  }
  const aliases = tokenAliases(text, 'HUD_FONTS');
  for (const match of text.matchAll(FAMILY_SITE)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (!isTokenReference(value, 'HUD_FONTS', aliases)) {
      findings.push(`names a family that is not HUD_FONTS: ${value}`);
    }
  }
  for (const match of text.matchAll(FONT_SHORTHAND)) {
    const value = unquote(match[1].trim()).trim();
    const family = /\$\{([^}]*)\}$/.exec(value);
    if (family === null || !isTokenReference(family[1], 'HUD_FONTS', aliases)) {
      findings.push(`a font shorthand whose family is not HUD_FONTS: ${value}`);
    }
  }
  return findings;
}

// ——— (b) the ladder —————————————————————————————————————————————————————

const RUNGS: ReadonlySet<number> = new Set(Object.values(HUD_TYPE));

/** The style prop and its relatives on a tokens object (`codeFontSizePx`). */
const SIZE_PROP = /(?<![\w$-])\w*[Ff]ontSize(?:Px)?\s*:\s*([^,}\n]+)/g;
/** The JSX/SVG attribute. */
const SIZE_ATTRIBUTE = /(?<![\w$-])fontSize=(\{[^}]*\}|"[^"]*"|'[^']*')/g;
/** A size TABLE — the form a third-party theme takes (leva's `fontSizes`). */
const SIZE_TABLE = /(?<![\w$-])\w*[Ff]ontSizes\s*:\s*\{((?:\$\{[^}]*\}|[^{}])*)\}/g;
const TABLE_ENTRY = /([\w$]+)\s*:\s*(`[^`]*`|'[^']*'|"[^"]*"|[^,\n]+)/g;
/** The CSS spelling, for stylesheet strings. */
const SIZE_CSS = /(?<![\w-])font-size\s*:\s*((?:\$\{[^}]*\}|[^;}`'"\n])+)/g;

/** A size inside a `font:` shorthand: the length before the slash, or with no
 *  line height the first length there is. `400` is a weight, not a size, and
 *  the line height after the slash belongs to no ladder. */
const SHORTHAND_SIZE_BEFORE_SLASH = /(\$\{[^}]*\}|\d*\.?\d+)([a-z%]+)\s*\//;
const SHORTHAND_FIRST_SIZE = /(\$\{[^}]*\}|\d*\.?\d+)([a-z%]+)/;

type SizeSite = { form: string; expression: string };

function sizeSites(text: string): SizeSite[] {
  const sites: SizeSite[] = [];
  for (const match of text.matchAll(SIZE_PROP)) sites.push({ form: 'prop', expression: match[1] });
  for (const match of text.matchAll(SIZE_ATTRIBUTE)) {
    sites.push({ form: 'attribute', expression: match[1].replace(/^\{|\}$/g, '') });
  }
  for (const table of text.matchAll(SIZE_TABLE)) {
    for (const entry of table[1].matchAll(TABLE_ENTRY)) {
      sites.push({ form: 'table', expression: entry[2] });
    }
  }
  for (const match of text.matchAll(SIZE_CSS)) sites.push({ form: 'css', expression: match[1] });
  for (const match of text.matchAll(FONT_SHORTHAND)) {
    const value = unquote(match[1].trim());
    const size = value.includes('/')
      ? SHORTHAND_SIZE_BEFORE_SLASH.exec(value)
      : SHORTHAND_FIRST_SIZE.exec(value);
    sites.push({ form: 'shorthand', expression: size === null ? '' : `${size[1]}${size[2]}` });
  }
  return sites;
}

/** What rule (b) says about one size: every number in it is a rung (in px),
 *  and a size with no number in it reads `HUD_TYPE`. */
function sizeFinding(site: SizeSite, aliases: Set<string>): string | null {
  const expression = unquote(site.expression.trim());
  if (expression === '') return `a ${site.form} size this oracle cannot read`;
  const references = expression.replace(/\$\{\s*([^}]*?)\s*\}/g, ' $1 ');
  const numbers = [...references.replace(/HUD_TYPE\.\w+/g, ' ')
    .matchAll(/(?<![\w$.])(\d*\.?\d+)([a-z%]*)/g)];
  for (const [, value, unit] of numbers) {
    if (unit !== '' && unit !== 'px') return `${expression}: a size in ${unit} is off the px ladder`;
    if (!RUNGS.has(Number(value))) return `${expression}: ${value}px is not a rung of HUD_TYPE`;
  }
  if (numbers.length > 0) return null;
  const named = /HUD_TYPE\.\w+/.test(references)
    || [...aliases].some((alias) => new RegExp(`(?<![\\w$.])${alias}(?![\\w$])`).test(references));
  return named ? null : `${expression}: not a HUD_TYPE rung or a reference to one`;
}

function sizeFindings(text: string): string[] {
  const aliases = tokenAliases(text, 'HUD_TYPE');
  return sizeSites(text)
    .map((site) => sizeFinding(site, aliases))
    .filter((finding): finding is string => finding !== null);
}

// ——— (c) the marks ——————————————————————————————————————————————————————

/** One face of the HUD and what it carries above ASCII, read off the other
 *  oracle's `FACE_COVERAGE` table. */
type Face = { family: string; file: string; nonAscii: ReadonlySet<number> };

const DISCIPLINE_PATH = join(UI_DIR, '__tests__/components/hud/hudDiscipline.test.ts');
const FONT_DIR = join(UI_DIR, 'src/fonts');

function codepoints(spec: string): ReadonlySet<number> {
  const set = new Set<number>();
  for (const token of spec.split(/\s+/).filter((part) => part !== '')) {
    const [from, to] = token.split('-');
    const start = Number.parseInt(from, 16);
    const end = to === undefined ? start : Number.parseInt(to, 16);
    for (let cp = start; cp <= end; cp += 1) set.add(cp);
  }
  return set;
}

/** The inventory, parsed rather than copied. A second copy of a table that is
 *  a claim about seven binaries is the drift the other oracle closed with a
 *  SHA ring; reading the one copy inherits that ring. The pin below fails if
 *  the parse stops finding the table. */
function faceInventory(): Face[] {
  const text = readFileSync(DISCIPLINE_PATH, 'utf8');
  const start = text.indexOf('= [', text.indexOf('const FACE_COVERAGE'));
  const table = text.slice(start, text.indexOf('\n];', start));
  const cjkFace = /const CJK_FACE = '([^']+)';/.exec(text)?.[1] ?? 'CJK_FACE';
  const row = /\{\s*family:\s*'([^']+)',\s*file:\s*([^,\n]+),\s*nonAscii:\s*((?:\s*\+?\s*'[^']*')+)\s*,?\s*\}/g;
  return [...table.matchAll(row)].map((match) => ({
    family: match[1],
    file: match[2].trim() === 'CJK_FACE' ? cjkFace : match[2].trim().replace(/^'|'$/g, ''),
    nonAscii: codepoints([...match[3].matchAll(/'([^']*)'/g)].map((part) => part[1]).join('')),
  }));
}

const FACES = faceInventory();

/** What a FAMILY promises: the intersection of the faces registered under it
 *  (Chakra ships two weights, and a glyph in one is not the family's). */
function familyCoverage(family: string): ReadonlySet<number> {
  const sets = FACES.filter((face) => face.family === family).map((face) => face.nonAscii);
  if (sets.length === 0) return new Set();
  return new Set([...sets[0]].filter((cp) => sets.every((set) => set.has(cp))));
}

/** A stack resolved the way a browser resolves one, per character down the
 *  list. Names nothing ships (`ui-monospace`, the system serifs) add nothing,
 *  which is the point: they are where the silent fallback happened. */
function stackCoverage(stack: string): ReadonlySet<number> {
  const carries = new Set<number>();
  for (const entry of stack.split(',')) {
    for (const cp of familyCoverage(entry.trim().replace(/^['"]|['"]$/g, ''))) carries.add(cp);
  }
  return carries;
}

/** The three voices DOM chrome is written in. A mark has to clear all three,
 *  as in the other oracle's DOM tier: a site can change voice in one line. */
const DOM_VOICES = (['display', 'tech', 'mono'] as const)
  .map((voice) => ({ voice, carries: stackCoverage(HUD_FONTS[voice]) }));
const CJK_CARRIES = stackCoverage(HUD_FONTS.cjk);

/** Attributes whose value no HUD face draws: an accessible name or a tooltip
 *  — spoken, or drawn by the browser in the system's own face — and the two
 *  URL attributes. Recognised POSITIVELY, and everything else counts as copy:
 *  a classifier that guessed "not drawn" when it could not tell would hand
 *  every future glyph a pass. `aria-*` anywhere (a component forwards it);
 *  the other four only on an intrinsic element, where the browser owns them —
 *  a component's `title` may well be a heading it draws. */
const UNDRAWN_ATTRIBUTE = /(?<![\w$.-])(aria-[a-z]+|title|alt|href|src)=/g;

/** The JSX element whose attribute list an offset sits in, or `null` in
 *  element content: the last `<` opens a tag we are still inside exactly when
 *  no `>` has closed one since. The other oracle's recogniser, unchanged; an
 *  arrow function earlier in the tag makes it answer `null`, which falls to
 *  the strict side. */
function openElementTag(before: string): string | null {
  const open = before.lastIndexOf('<');
  if (open < 0 || open < before.lastIndexOf('>')) return null;
  const name = /^<\/?([A-Za-z][\w.]*)/.exec(before.slice(open, open + 48));
  return name ? name[1] : null;
}

/** The value spans of every undrawn attribute in a source, `[from, to)`. */
function undrawnSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const match of text.matchAll(UNDRAWN_ATTRIBUTE)) {
    const at = match.index ?? 0;
    if (!match[1].startsWith('aria-')) {
      const tag = openElementTag(text.slice(0, at));
      if (tag === null || !/^[a-z]/.test(tag)) continue;
    }
    const from = at + match[0].length;
    const open = text[from];
    if (open === '"' || open === "'") {
      const close = text.indexOf(open, from + 1);
      if (close > from) spans.push([at, close + 1]);
      continue;
    }
    if (open !== '{') continue;
    let depth = 0;
    for (let index = from; index < text.length; index += 1) {
      if (text[index] === '{') depth += 1;
      else if (text[index] === '}' && --depth === 0) {
        spans.push([at, index + 1]);
        break;
      }
    }
  }
  return spans;
}

const within = (spans: Array<[number, number]>, at: number): boolean =>
  spans.some(([from, to]) => at >= from && at < to);

/** The fields of the app's data tables that are never drawn, which is the
 *  half a positional reading cannot see: `artist: 'MICHELLE ♥'` sits in a
 *  table forty lines above the `aria-label` that reads it.
 *
 *  The other oracle's binding rule, one construct over ("a name whose every
 *  consumer is a material construct is material"): a field is undrawn when it
 *  is read at least once, every read anywhere in `src/` is inside an undrawn
 *  attribute, and the name appears nowhere else but as an object key. A
 *  destructured, indexed, or JSX-child use makes it copy, as does a read the
 *  span finder could not place — the strict side, on purpose. */
function undrawnFields(): Set<string> {
  const reads = new Map<string, boolean[]>();
  const texts = APP_SOURCES.map((source) => code(source.text));
  for (const text of texts) {
    const spans = undrawnSpans(text);
    for (const match of text.matchAll(/(?<=[\w$)\]]\??)\.([A-Za-z_$][\w$]*)/g)) {
      const list = reads.get(match[1]) ?? [];
      list.push(within(spans, match.index ?? 0));
      reads.set(match[1], list);
    }
  }
  const undrawn = new Set<string>();
  for (const [field, inSpan] of reads) {
    if (!inSpan.every(Boolean)) continue;
    const elsewhere = texts.some((text) => [...text.matchAll(
      new RegExp(`(?<![\\w$.])${field.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'),
    )].some((mention) => !/^\s*:/.test(text.slice((mention.index ?? 0) + field.length))));
    if (!elsewhere) undrawn.add(field);
  }
  return undrawn;
}

const UNDRAWN_FIELDS = undrawnFields();

/** A source as the mark rule sees it: undrawn attribute values blanked, and
 *  the literal values of undrawn fields blanked where they are defined.
 *  Blanked with spaces, so every other offset stays true. */
function renderedText(text: string, fields: ReadonlySet<string> = UNDRAWN_FIELDS): string {
  let masked = text;
  const blank = (from: number, to: number): void => {
    masked = masked.slice(0, from) + ' '.repeat(to - from) + masked.slice(to);
  };
  for (const [from, to] of undrawnSpans(text)) blank(from, to);
  for (const field of fields) {
    const definition = new RegExp(
      `(?<![\\w$.])${field.replace(/\$/g, '\\$')}\\s*:\\s*(\`[^\`]*\`|'[^'\\n]*'|"[^"\\n]*")`,
      'g',
    );
    for (const match of text.matchAll(definition)) {
      const literal = match[1];
      const from = (match.index ?? 0) + match[0].length - literal.length;
      blank(from, from + literal.length);
    }
  }
  return masked;
}

/** Characters written as escapes or entities are the same characters drawn:
 *  `'∞'` and `&infin;` are `∞`. Decoded after the masking, so an escape
 *  in an accessible name stays out of it. Named entities go through the DOM's
 *  own table rather than a list kept here. */
function decoded(text: string): string {
  const entity = document.createElement('textarea');
  return text
    .replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g,
      (_, braced, four, two) => String.fromCodePoint(Number.parseInt(braced ?? four ?? two, 16)))
    .replace(/&#x([0-9a-fA-F]+);|&#(\d+);/g,
      (_, hex, decimal) => String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(decimal)))
    .replace(/&[A-Za-z][A-Za-z0-9]*;/g, (name) => {
      entity.innerHTML = name;
      return entity.value;
    });
}

/** Every character above ASCII a source draws. */
function renderedMarks(text: string, fields?: ReadonlySet<string>): string[] {
  return [...new Set(decoded(renderedText(text, fields)))]
    .filter((mark) => (mark.codePointAt(0) ?? 0) > 0x7e)
    .sort();
}

/** What rule (c) says about one source. */
function markFindings(text: string, fields?: ReadonlySet<string>): string[] {
  const asksForCjk = text.includes('HUD_FONTS.cjk');
  return renderedMarks(text, fields).flatMap((mark) => {
    const cp = mark.codePointAt(0) ?? 0;
    if (asksForCjk && CJK_CARRIES.has(cp)) return [];
    const hex = cp.toString(16).toUpperCase().padStart(4, '0');
    return DOM_VOICES
      .filter(({ carries }) => !carries.has(cp))
      .map(({ voice }) => `${mark} (U+${hex}) is in no face of HUD_FONTS.${voice}`
        + ' — draw it as a mark, or say it in words');
  });
}

// ——— the oracle ————————————————————————————————————————————————————————

const findingsIn = (rule: (text: string) => string[]) => CHROME
  .flatMap((source) => rule(code(source.text)).map((finding) => `${source.name}: ${finding}`));

describe('the chrome the app draws itself', () => {
  it('reads every chrome file, and no review route', () => {
    // A source oracle pointed at nothing passes everything.
    const names = CHROME.map((source) => source.name);
    expect(names.length).toBeGreaterThanOrEqual(8);
    expect(names).toEqual(expect.arrayContaining([
      'App.tsx',
      'CameraFraming.tsx',
      'Jukebox.tsx',
      'StageNotice.tsx',
      'TopBarSiteLink.tsx',
      'Tweaks.tsx',
      'main.tsx',
      'startup.tsx',
    ]));
    // …and the four review routes are out by their names, which only means
    // something while they are there to be left out.
    const labs = APP_SOURCES.map((source) => source.name).filter((name) => /Lab[^/]*\.tsx$/.test(name));
    expect(labs).toEqual(expect.arrayContaining([
      'CellFormLab.tsx', 'CellIdentityProofLab.tsx', 'CellRelicLab.tsx', 'ProtocolEventLab.tsx',
    ]));
    expect(names.filter((name) => name.includes('Lab'))).toEqual([]);
  });

  it('finds every form a stack is re-typed in, and lets the token be', () => {
    expect(stackFindings("const MONO = \"'Share Tech Mono', ui-monospace, monospace\";"))
      .toEqual(expect.arrayContaining([
        'types the generic family `ui-monospace`',
        "quotes the family 'Share Tech Mono'",
      ]));
    expect(stackFindings("font: `400 8.5px/1 'Saira', sans-serif`,")).toHaveLength(3);
    expect(stackFindings("fontFamily: 'Comic Sans MS',")).toEqual([
      "names a family that is not HUD_FONTS: 'Comic Sans MS'",
    ]);
    expect(stackFindings('.x{font:400 9px/1 Menlo}')).toHaveLength(1);
    expect(stackFindings([
      'const VOICE = HUD_FONTS.mono;',
      'fontFamily: HUD_FONTS.mono,',
      'fontFamily: VOICE,',
      'font: `400 ${HUD_TYPE.tech}px/1 ${HUD_FONTS.mono}`,',
      'fonts: { mono: HUD_FONTS.mono },',
    ].join('\n'))).toEqual([]);
    expect(HUD_FAMILY_NAMES).toEqual(expect.arrayContaining(['Share Tech Mono', 'JetBrains Mono Local']));
  });

  it('reads a size in every form it is written in', () => {
    const synthetic = [
      'fontSize: 10,',
      'font: `400 14px/16px x`,',
      "fontSizes: { root: '10px' },",
      'fontSize={8}',
      "'.x{font-size:6px}'",
      'fontSize: SIZE,',
      "fontSize: '0.8em',",
    ].join('\n');
    expect(sizeSites(synthetic).map((site) => site.form).sort())
      .toEqual(['attribute', 'css', 'prop', 'prop', 'prop', 'shorthand', 'table']);
    expect(sizeFindings(synthetic)).toEqual([
      '10: 10px is not a rung of HUD_TYPE',
      'SIZE: not a HUD_TYPE rung or a reference to one',
      '0.8em: a size in em is off the px ladder',
      '10px: 10px is not a rung of HUD_TYPE',
      '6px: 6px is not a rung of HUD_TYPE',
    ]);
    // …and a reference, in each of the forms a reference takes, is a rung.
    expect(sizeFindings([
      'const RUNG = HUD_TYPE.label;',
      'fontSize: HUD_TYPE.label,',
      'fontSize: RUNG,',
      'font: `400 ${HUD_TYPE.tech}px/15px ${HUD_FONTS.mono}`,',
      'fontSizes: { root: `${HUD_TYPE.label}px` },',
      'fontSize: 8.5,',
    ].join('\n'))).toEqual([]);
  });

  it('reads the face inventory the HUD oracle holds, and it is the one on disk', () => {
    // The parse is the pin: a table it stopped finding would leave every mark
    // "carried by nothing" or, worse, an empty list of voices to clear.
    const onDisk = readdirSync(FONT_DIR).filter((name) => name.endsWith('.woff2')).sort();
    expect(FACES.map((face) => face.file).sort()).toEqual(onDisk);
    expect(FACES.every((face) => face.nonAscii.size > 0)).toBe(true);
    // The two readings T12 turned on: `↗` reaches every voice through the
    // symbol face behind it, and `∞` is in no face at all.
    expect(familyCoverage('Share Tech Mono').has(0x2197)).toBe(false);
    expect(familyCoverage('JetBrains Mono Local').has(0x2197)).toBe(true);
    for (const { carries } of DOM_VOICES) {
      expect(carries.has(0x2197)).toBe(true);
      expect(carries.has(0x221e)).toBe(false);
      expect(carries.has(0x2665)).toBe(false);
    }
  });

  it('tells a drawn string from one only the browser draws', () => {
    const table = [
      "const MODES = [{ label: 'A ∞', hint: 'B ♥' }];",
      '<a aria-label={`by ${m.hint}`} title="t ∅" href="h ◆">{m.label}</a>',
      '<Panel title="P ▦" />',
      "const ESCAPED = '\\u2190';",
      '<span>&hearts;</span>',
    ].join('\n');
    const fields = new Set(['hint']);
    expect(renderedMarks(table, fields)).toEqual(['←', '∞', '▦', '♥'].sort());
    // `♥` above is the entity, not the hint: blank the entity and it goes.
    expect(renderedMarks(table.replace('&hearts;', ''), fields)).not.toContain('♥');

    // On the real app: the Jukebox's accessible names, tooltips and URLs are
    // undrawn, and the fields it puts on screen are copy.
    expect([...UNDRAWN_FIELDS]).toEqual(expect.arrayContaining([
      'artist', 'frameTitle', 'selectorLabel', 'trackUrl', 'embedUrl',
    ]));
    for (const drawn of ['label', 'name', 'duration']) {
      expect(UNDRAWN_FIELDS.has(drawn), `${drawn} is drawn`).toBe(false);
    }
    const jukebox = code(CHROME.find((source) => source.name === 'Jukebox.tsx')?.text ?? '');
    const marks = renderedMarks(jukebox);
    // Drawn, and carried: the module code's interpunct, the link's arrow, the
    // close button's cross.
    expect(marks).toEqual(expect.arrayContaining(['·', '↗', '×']));
    // Not drawn: the artist's heart and the player titles' kana.
    expect(marks).not.toContain('♥');
    expect(marks).not.toContain('を');
  });

  it('(a) every stack comes from HUD_FONTS', () => {
    expect(findingsIn(stackFindings)).toEqual([]);
  });

  it('(b) every size is a HUD_TYPE rung', () => {
    expect(findingsIn(sizeFindings)).toEqual([]);
    // The population: a rule that read no size would pass a file full of them.
    const sites = CHROME.flatMap((source) => sizeSites(code(source.text)));
    expect(sites.length).toBeGreaterThanOrEqual(10);
    expect(new Set(sites.map((site) => site.form))).toEqual(new Set(['prop', 'shorthand', 'table']));
  });

  it('(c) every mark the chrome draws is one the HUD faces carry', () => {
    expect(findingsIn(markFindings)).toEqual([]);
  });
});

describe('the premise the mark rule rests on', () => {
  afterEach(() => cleanup());

  it('draws no artist string, so the glyph in MICHELLE ♥ is never asked of a face', () => {
    // `♥` is in no face the HUD ships, and it is not an exemption because it
    // is never drawn: the artist reaches only the SoundCloud link's accessible
    // name. The day an artist is drawn, this goes red (and so does rule (c)
    // above), and the glyph question — ruled on 2026-11-16 as "the heart is
    // track data and stays" (D-6 of the frontend review) — comes back for a
    // ruling. It is not answered here by an exemption.
    const { container } = render(createElement(Jukebox));
    fireEvent.click(screen.getByRole('button', {
      name: 'Open Jukebox and play default SoundCloud track',
    }));
    expect(JUKEBOX_TRACKS.some((track) => track.artist.includes('♥'))).toBe(true);
    for (const track of JUKEBOX_TRACKS) {
      fireEvent.click(screen.getByRole('button', { name: track.selectorLabel }));
      expect(screen.getByRole('link').getAttribute('aria-label')).toContain(track.artist);
      expect(container.textContent).not.toContain(track.artist);
    }
  });
});
