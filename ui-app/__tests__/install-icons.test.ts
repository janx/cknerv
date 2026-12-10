import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import identity from '../../packages/ui/src/brandIdentity.json';

// The install icons are generated (`scripts/generate-brand-assets.mjs` writes
// `app-icon.svg`; `docs/development.md` rasterises it), so what has to hold is
// a property of the PIXELS: every size is the same picture. The source once
// carried an intrinsic 180 px size, and the rasteriser drew a 180 px picture
// into every window — the 512 tile held an 84 px speck in its top-left corner
// and the 192 sat 6 px up-left of centre (report E, E-2). Read the bytes.

interface Raster { width: number; height: number; rgb: (x: number, y: number) => [number, number, number] }

/** A PNG reader for exactly what the recipe writes: 8-bit RGB or RGBA, not
 *  interlaced. Anything else is a recipe change, and fails loudly here. */
function readPng(path: string): Raster {
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  let offset = 8;
  let width = 0, height = 0, channels = 0;
  const idat: Buffer[] = [];
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const [depth, colour, , , interlace] = [data[8], data[9], data[10], data[11], data[12]];
      expect({ depth, interlace }).toEqual({ depth: 8, interlace: 0 });
      expect([2, 6]).toContain(colour);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      idat.push(data);
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? pixels[y * stride + i - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const c = y > 0 && i >= channels ? pixels[(y - 1) * stride + i - channels] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + i] = (line[i] + predictor) & 0xff;
    }
  }
  return {
    width,
    height,
    rgb: (x, y) => {
      const i = y * stride + x * channels;
      return [pixels[i], pixels[i + 1], pixels[i + 2]];
    },
  };
}

const ground = identity.colors.ground.replace('#', '').match(/../g)!.map((h) => parseInt(h, 16));
/** Ink: any pixel the ground colour does not account for. */
const isInk = ([r, g, b]: [number, number, number]) =>
  Math.max(Math.abs(r - ground[0]), Math.abs(g - ground[1]), Math.abs(b - ground[2])) > 24;

function inkBox(png: Raster) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (!isInk(png.rgb(x, y))) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { x0, y0, x1, y1 };
}

const PUBLIC = resolve(process.cwd(), 'public');
const MANIFEST = JSON.parse(readFileSync(resolve(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};
const PNG_ICONS = [
  { src: '/apple-touch-icon.png', sizes: '180x180' },
  ...MANIFEST.icons.filter((icon) => icon.type === 'image/png'),
];

describe('install icons: one mark, at every size', () => {
  it.each(PNG_ICONS.map((icon) => [`${icon.src} ${icon.purpose ?? 'any'}`, icon] as const))(
    '%s is the declared size, on a full-bleed ground, with the mark centred and at its own proportion',
    (_name, icon) => {
      const png = readPng(resolve(PUBLIC, icon.src.slice(1)));
      expect(`${png.width}x${png.height}`).toBe(icon.sizes);
      // Full bleed: a maskable launcher crops a ground, it never finds a
      // transparent or foreign edge.
      for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) {
        expect(isInk(png.rgb(x, y)), `corner ${x},${y}`).toBe(false);
      }
      const box = inkBox(png);
      const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
      // Centred within 2 % of the tile.
      expect(Math.abs(cx - (png.width - 1) / 2) / png.width).toBeLessThanOrEqual(0.02);
      expect(Math.abs(cy - (png.height - 1) / 2) / png.height).toBeLessThanOrEqual(0.02);
      // The same picture scaled: the mark spans ~47 % of every tile, never a
      // speck in a large one.
      const span = (box.x1 - box.x0 + 1) / png.width;
      expect(span).toBeGreaterThan(0.42);
      expect(span).toBeLessThan(0.52);
    },
  );

  it('offers a maskable icon whose mark stands inside the safe circle', () => {
    const maskable = MANIFEST.icons.filter((icon) => icon.purpose === 'maskable');
    expect(maskable.length).toBeGreaterThan(0);
    for (const icon of maskable) {
      // Its own entry: `"any maskable"` would show the padded art unmasked.
      expect(icon.purpose).toBe('maskable');
      const png = readPng(resolve(PUBLIC, icon.src.slice(1)));
      const r = png.width * 0.4; // the maskable spec's safe zone
      const cx = (png.width - 1) / 2, cy = (png.height - 1) / 2;
      for (let y = 0; y < png.height; y += 1) {
        for (let x = 0; x < png.width; x += 1) {
          if (isInk(png.rgb(x, y))) expect(Math.hypot(x - cx, y - cy)).toBeLessThan(r);
        }
      }
    }
  });

  it('is generated from a source with a viewBox and no intrinsic size', () => {
    const svg = readFileSync(resolve(process.cwd(), 'app-icon.svg'), 'utf8');
    const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
    expect(root).toContain('viewBox="0 0 180 180"');
    expect(root).not.toMatch(/\swidth=/);
    expect(root).not.toMatch(/\sheight=/);
  });
});
