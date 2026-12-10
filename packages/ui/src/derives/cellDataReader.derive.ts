// The arithmetic behind CKBYTES (SCAN·02), written before the reader that
// spends it. Everything here is a pure function of numbers the caller already
// holds — bytes, a scroll offset, a row height, a segment list — because the
// surface that will read it lives in jsdom for its tests and has no layout:
// a virtualiser that asks `getBoundingClientRect` what row it is on cannot be
// driven by a test, and a reader that cannot be driven by a test is a reader
// nobody can pin.
//
// It also settles a disagreement that was already shipping. The READING and the
// portrait's byte rail both colour the SAME decoded segments, and they did it
// two different ways: the DOM window took `index % 6` off the qualitative ramp
// (position in the record's list), the overlay took `labelHash % 4` (a hash of
// the label, into four of the ramp's six slots). So one Cell's `content_type`
// was slot 4 in the window and slot 1 on the portrait, and a reader moving
// their eye between the two surfaces was reading two different claims about the
// same bytes. There is one rule now and it lives here, where a third surface —
// the dump — asks it too. The window has since moved into this reader
// (2026-09-08), which makes two of those three surfaces one column apart and
// the shared rule the only thing keeping them honest.

import type { SemanticContentSegment } from '@cknerv/types';
import { QUALITATIVE_BUCKET_COLORS } from '../components/hud/hudTheme';

/** The dump's row, in bytes. Sixteen is what a hex dump has been since `od`,
 *  and it is what makes the offset gutter's last digit a column a reader can
 *  count on: every row starts at a multiple of 16, so the low nibble of an
 *  offset IS the column the byte sits in. */
export const READER_BYTES_PER_ROW = 16;

/** …and on a PHONE's BYTES page, eight (the plan's T14). A 377 px plate holds
 *  sixteen bytes a row only at a type size under the phone floor; eight at the
 *  `value` rung is 40 characters, and the low digit of every offset is still
 *  a column a reader can count on — it reads 0 or 8. Everything below that
 *  divides a payload into rows takes the row as a parameter, defaulting to the
 *  card's sixteen, so the card's arithmetic is the arithmetic it always was. */
export const READER_PHONE_BYTES_PER_ROW = 8;

/** A hex dump keeps a group gap every eight bytes. */
const READER_GROUP_BYTES = 8;

/**
 * A row's width in characters, derived from how many bytes it holds:
 *
 *     5 offset + 2 gap + hex + 2 gap + one ASCII cell a byte
 *
 * where the hex is two digits a byte, a one-character gap between bytes, and
 * one more at every group boundary. Sixteen bytes: 5 + 2 + 48 + 2 + 16 = 73,
 * the card's measure. Eight: 5 + 2 + 23 + 2 + 8 = 40 — one group, no inner
 * group gap, which is why it is 40 and not the 41 the plan wrote.
 */
export function readerRowCh(bytesPerRow: number = READER_BYTES_PER_ROW): number {
  const bytes = readerRowBytes(bytesPerRow);
  const groups = Math.ceil(bytes / READER_GROUP_BYTES);
  const hex = bytes * 2 + (bytes - 1) + (groups - 1);
  return 5 + 2 + hex + 2 + bytes;
}

/** The gap after one byte's hex cell, in characters: none after the row's last
 *  byte, two at a group boundary, one between bytes. */
export function readerHexGapCh(column: number, bytesPerRow: number = READER_BYTES_PER_ROW): number {
  const bytes = readerRowBytes(bytesPerRow);
  if (column >= bytes - 1) return 0;
  return column % READER_GROUP_BYTES === READER_GROUP_BYTES - 1 ? 2 : 1;
}

/** A row's byte count, as a whole positive number whatever was handed in. */
function readerRowBytes(bytesPerRow: number): number {
  return Number.isFinite(bytesPerRow) && bytesPerRow >= 1
    ? Math.trunc(bytesPerRow)
    : READER_BYTES_PER_ROW;
}

/** Rows the dump shows when nothing has been measured yet — the frame before
 *  the analysis plate's ResizeObserver has answered, and every jsdom test,
 *  which lays nothing out. `readerRowsUnderScan` replaces it with the plate's
 *  own remainder one frame later; the reader is HANDED the number rather than
 *  measuring it, so the same arithmetic runs in a browser and in a test. */
export const READER_VISIBLE_ROWS = 24;

/** …and the floor of the ROOM, six rows (the user's R2-5 ruling of 2026-09-05).
 *
 *  This is what the reader asks of the plate — and, under the narrow card,
 *  what it is given outright. It is not the height of the framed box, which
 *  ends at the last row it has bytes for and has its own floor
 *  (`READER_BOX_MIN_ROWS`).
 *
 *  Six rows is 96 bytes. It was eight — 128 — for as long as the reader was a
 *  satellite that opened over the card and could take whatever height it
 *  wanted; under the CELL SCAN square it takes what the analysis plate LEAVES,
 *  and a bare CKB-only card's plate leaves about 120 px. A floor of eight over
 *  that plate would make the reader taller than the space it was given, which
 *  is the one thing this whole placement exists to prevent, so the floor drops
 *  to where a short plate can still honour it.
 *
 *  It is still a floor rather than a zero: six rows is enough to see a molecule
 *  header and the start of what follows it, which is the least a thing calling
 *  itself a reader may show. */
export const READER_MIN_VISIBLE_ROWS = 6;

/** The floor of the framed BOX, two rows — thirty-two bytes.
 *
 *  A different question from the room's floor above, so a different number:
 *  the room asks how much dump is worth mounting, the box asks how much void
 *  may stand under the last row. A one-row payload in a six-row box measured
 *  13 ink pixel rows of 166 live; in two rows it is the same ink over a
 *  quarter of the height. See `readerBoxRows` for why it is not one. */
export const READER_BOX_MIN_ROWS = 2;

/** …and the ceiling, sixty-four rows.
 *
 *  Sixty-four rows is 1,024 bytes — a kilobyte of payload standing at once,
 *  which is more dump than any plate this card builds is tall enough to ask
 *  for today. It is a valve rather than a budget: the plate's height is the
 *  real governor, and this is here so that a future dossier twice as tall does
 *  not silently mount a two-thousand-row dump. */
export const READER_MAX_VISIBLE_ROWS = 64;

/** Rows mounted above and below the viewport. A wheel gesture moves several
 *  rows per frame and React cannot mount a row inside the same frame the
 *  browser scrolled it into view, so a virtualiser with no overscan flashes
 *  blank at the leading edge. Eight rows is one wheel notch's worth on both
 *  sides at the app's default row height. */
export const READER_OVERSCAN_ROWS = 8;

/** The offset gutter's own width: FIVE upper-case hex digits, no `0x`.
 *
 *  Five reaches 0xFFFFF — 1,048,575 — and a CKB Cell's data cannot get there:
 *  the consensus limit on a whole block is far under a mebibyte, and the
 *  largest payload the staged set holds is 37,314 B, which is 0x91C1. Six was
 *  a guess made before anyone had asked how big the number could be, and it
 *  cost the dump a column it had no use for — under the CELL SCAN square the
 *  row is 408 px wide and every character in it is spent.
 *
 *  What the fixed width buys is the same either way: every row's offset lines
 *  up under the one above it. A gutter that grew a digit mid-payload would
 *  shift the entire dump one column right, mid-scroll, which is the one thing
 *  a hex dump may never do.
 *
 *  The `0x` is the caller's: the gutter prints bare digits (the column is
 *  obviously hex once it has a heading), the foot line prints
 *  `0x${formatReaderOffset(n)}` because a value quoted inside a sentence has
 *  to say what base it is in. */
export function formatReaderOffset(byte: number): string {
  const exact = Number.isFinite(byte) ? Math.max(0, Math.trunc(byte)) : 0;
  return exact.toString(16).toUpperCase().padStart(5, '0');
}

/** FNV-1a over the label, 32-bit. Moved here from
 *  `cellSemanticMorphology.derive.ts`, which was the only caller and is now
 *  one of three: a hash that decides a colour has to be the SAME hash on every
 *  surface that colours the thing, and a private copy in the file that
 *  happened to need it first is how it stopped being that. */
export function segmentLabelHash(label: string): number {
  let hash = 0x811c_9dc5;
  for (let index = 0; index < label.length; index += 1) {
    hash ^= label.charCodeAt(index);
    hash = Math.imul(hash, 0x0100_0193);
  }
  return hash >>> 0;
}

/** Byte order, with the input's own index kept: the rule below walks segments
 *  the way the BYTES run, but every caller indexes its own array. */
function inByteOrder(
  segments: readonly SemanticContentSegment[],
): { segment: SemanticContentSegment; index: number }[] {
  return segments
    .map((segment, index) => ({ segment, index }))
    .sort((left, right) => (
      left.segment.start_byte - right.segment.start_byte
      || left.segment.end_byte - right.segment.end_byte
      || left.segment.label.localeCompare(right.segment.label)
      || left.index - right.index
    ));
}

/** The one rule three surfaces ask: which slot of `QUALITATIVE_BUCKET_COLORS`
 *  a decoded segment wears.
 *
 *  Seeded by a hash of `label/meaning` rather than by position, because a slot
 *  handed out by position is a slot that MOVES: a record whose decode gains a
 *  field renumbers every segment after it, and the same `amount` is suddenly a
 *  different colour on the same Cell. Hashing the label pins the colour to the
 *  thing rather than to its place in a list, which is the whole reason the
 *  qualitative ramp exists — a slot means nothing except "other than its
 *  neighbour", so the only thing it has to be is STABLE.
 *
 *  And then the one thing a hash cannot promise: that two neighbours differ.
 *  A spore's seven header fields hash to `5 5 3 1 0 1 0`, and the first two
 *  landing on one slot puts `total_size` and `offset_content_type` — adjacent
 *  in the byte map, adjacent in the dump, adjacent in the table of contents —
 *  in the same colour, which is exactly the reading the ramp is there to
 *  prevent. So a repeat steps one slot on. Only against the PREVIOUS segment:
 *  stepping against the whole set would turn the rule into an assignment
 *  problem whose answer changes when any segment changes, and the stability
 *  above is worth more than a guarantee about segments a reader is not looking
 *  at together.
 *
 *  Order-independent by construction. The rule walks BYTE order, but the
 *  answers come back at the caller's own indices, so the DATA window (record
 *  order), the portrait overlay (sorted) and the reader (record order) all get
 *  the same slot for the same segment. That is the difference between one rule
 *  and three implementations of one sentence. */
export function segmentColorSlots(
  segments: readonly SemanticContentSegment[],
): number[] {
  const slots = new Array<number>(segments.length).fill(0);
  let previous = -1;
  for (const { segment, index } of inByteOrder(segments)) {
    let slot = segmentLabelHash(`${segment.label}/${segment.meaning}`)
      % QUALITATIVE_BUCKET_COLORS.length;
    if (slot === previous) {
      slot = (slot + 1) % QUALITATIVE_BUCKET_COLORS.length;
    }
    slots[index] = slot;
    previous = slot;
  }
  return slots;
}

/**
 * Which segment owns each byte, once, so the dump can colour 40 rows without
 * asking 7 half-open range questions per byte.
 *
 * `-1` is "no segment names this byte" — the norm rather than the exception: a
 * spore's decode leaves the four molecule padding words and the gap before
 * `content_type` unmapped, and those bytes are real payload the reader must
 * still draw. They go out in ink.
 *
 * FIRST wins where two segments claim a byte. `contentSegmentAtByte` already
 * answers overlaps that way (`findIndex` over the record's own order), and the
 * two have to agree or the DATA window and the reader would disagree about
 * which decode a byte belongs to — the same defect this file exists to close
 * one axis over. Which segment is "first" is therefore the record's order, not
 * byte order: ckbadger emits its segments in the order its decoder found them,
 * and the earlier find is the more specific reading.
 */
export function buildSegmentIndex(
  segments: readonly SemanticContentSegment[],
  totalBytes: number,
): Int16Array {
  const length = Number.isFinite(totalBytes)
    ? Math.max(0, Math.trunc(totalBytes))
    : 0;
  const index = new Int16Array(length).fill(-1);
  for (let segment = 0; segment < segments.length; segment += 1) {
    const { start_byte: start, end_byte: end } = segments[segment];
    const from = Math.max(0, Math.trunc(start));
    const to = Math.min(length, Math.trunc(end));
    for (let byte = from; byte < to; byte += 1) {
      if (index[byte] === -1) index[byte] = segment;
    }
  }
  return index;
}

export interface ReaderRowWindow {
  /** First row mounted, inclusive. */
  firstRow: number;
  /** One past the last row mounted. Half-open, like every byte range on this
   *  card: `for (let r = firstRow; r < lastRow; r += 1)` is the whole window,
   *  and `lastRow - firstRow` is how many rows the DOM is holding. */
  lastRow: number;
  /** Rows the whole payload has — `ceil(totalBytes / 16)`, which is what the
   *  scroll spacer is sized from. Read off `Cell.data_bytes` and NEVER off the
   *  prefix the browser is holding: a Cell whose bytes have not arrived yet
   *  still has all of its rows, drawn as ghosts. */
  rowCount: number;
}

/**
 * Which rows of the dump are mounted at a given scroll offset.
 *
 * The largest staged payload is 37,314 B = 2,333 rows, and 2,333 rows of
 * sixteen hex cells and sixteen ASCII cells is 74,656 DOM nodes — an order of
 * magnitude past what the card can mount and still open in a frame. So the
 * dump is one absolutely-positioned window inside a spacer of the full height:
 * the scrollbar tells the truth about the payload's size, and the DOM only
 * ever holds `visibleRows + 2 · overscan` rows.
 *
 * Everything it needs is a parameter. `rowHeight` in particular: the reader
 * knows it as `HUD_TYPE.label * 1.5`, but a derive that reached for the rung
 * itself would be a derive that cannot be asked "what if the row were 20 px",
 * and — the load-bearing half — a derive the jsdom tests could not drive,
 * because jsdom lays nothing out and every height it would measure is zero.
 */
export function readerRowWindow(
  scrollTop: number,
  rowHeight: number,
  totalBytes: number,
  visibleRows: number,
  overscan: number,
  bytesPerRow: number = READER_BYTES_PER_ROW,
): ReaderRowWindow {
  const bytes = Number.isFinite(totalBytes)
    ? Math.max(0, Math.trunc(totalBytes))
    : 0;
  const rowCount = Math.ceil(bytes / readerRowBytes(bytesPerRow));
  if (rowCount === 0) return { firstRow: 0, lastRow: 0, rowCount: 0 };
  const height = Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 1;
  const overscanRows = Number.isFinite(overscan)
    ? Math.max(0, Math.trunc(overscan))
    : 0;
  const span = Math.max(1, Math.trunc(visibleRows)) + overscanRows * 2;
  const top = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
  const firstRow = Math.min(
    rowCount - 1,
    Math.max(0, Math.floor(top / height) - overscanRows),
  );
  return { firstRow, lastRow: Math.min(rowCount, firstRow + span), rowCount };
}

export interface ReaderByte {
  /** Two upper-case hex digits, always — `0F`, never `F`. */
  hex: string;
  /** The byte's own character, or the interpunct the whole HUD spells an
   *  absence with. */
  ascii: string;
  printable: boolean;
}

/** One byte, as the two columns a dump prints it in.
 *
 *  Printable is `0x20–0x7E` and nothing else — the window `decodeCellDataHex`
 *  already uses for the preview's ASCII line, and deliberately narrower than
 *  "what a font could draw": high bytes are not Latin-1 here, they are the
 *  second half of a UTF-8 sequence or a length prefix or PNG pixels, and
 *  rendering them as accented letters would be the reader inventing a text
 *  that is not there. The inspector's UTF-8 field is where a reader asks that
 *  question, over a range they chose. */
export function readerByte(value: number): ReaderByte {
  const byte = Number.isFinite(value) ? Math.trunc(value) & 0xff : 0;
  const printable = byte >= 0x20 && byte <= 0x7e;
  return {
    hex: byte.toString(16).toUpperCase().padStart(2, '0'),
    ascii: printable ? String.fromCharCode(byte) : '·',
    printable,
  };
}

export interface ReaderInspection {
  /** Low end of the selection. */
  offset: number;
  length: number;
  /** Segment owning the byte at `offset`, or null where none does. */
  segment: number | null;
  /** The WHOLE selection, read as ONE little-endian integer of its own width.
   *  Null when nothing is selected, and null past sixteen bytes: u128 is the
   *  widest number CKB writes, and a 37,000-byte "integer" is not a reading
   *  anybody asked for. */
  integer: bigint | null;
  utf8: string;
}

/** Little-endian read of `size` bytes at `from`, or null past the end. */
function readLE(bytes: Uint8Array, from: number, size: number): bigint | null {
  if (from < 0 || from + size > bytes.length) return null;
  let value = 0n;
  for (let index = size - 1; index >= 0; index -= 1) {
    value = (value << 8n) | BigInt(bytes[from + index]);
  }
  return value;
}

/** The longest run the foot line decodes as text. A selection can be the whole
 *  37 KB payload, and a line that tries to decode it would spend the frame on
 *  a string nothing can show. (The line PRINTS far fewer than this; the rest
 *  goes in its `title`.) */
const READER_UTF8_LIMIT = 256;

/** The widest selection that reads as one integer: sixteen bytes, u128, which
 *  is the widest number CKB writes anywhere — the UDT amount. Past it a
 *  selection is a run of bytes rather than a value, and printing a 296-digit
 *  "integer" for a spore's `content` would be arithmetic nobody asked for. */
const READER_INTEGER_MAX_BYTES = 16;

/** Everything the foot line says about one selection: what it is, and what it
 *  says as a number and as text.
 *
 *  ONE integer, of the selection's OWN width (the user's R2-3 ruling of
 *  2026-09-05). This used to be a fan-out — `u8`, `u16 LE`, `u32 LE`,
 *  `u64 LE`, `u128 LE`, all read at the caret whatever was selected, plus a
 *  sixth reading for a width none of them covered. That is what a general data
 *  inspector does, and it was five numbers of which at most one was the
 *  answer: a reader who selects sixteen bytes of an xUDT amount is ASKING for
 *  the u128 and has no use for the u8 at the same offset, and a reader who
 *  selects eight bytes of a DAO field is asking for the u64. The selection
 *  states the width; the reading follows it, and the strip that printed five
 *  numbers over two lines is one clause of one line now.
 *
 *  Little-endian and only little-endian, because CKB is — the UDT amount, the
 *  DAO field, every Molecule offset — and offering both ends would invite
 *  reading the wrong one.
 *
 *  `utf8` is non-fatal — a decoder that threw would leave the line blank over
 *  exactly the bytes a reader most wants a guess about — and every control
 *  character, `DEL`, and the replacement character the decoder emits for a bad
 *  sequence collapse to the interpunct, so a segment full of zero padding
 *  reads as padding rather than as an empty string. */
export function inspectSelection(
  bytes: Uint8Array,
  start: number,
  end: number,
  segmentIndex: Int16Array,
): ReaderInspection {
  const clamp = (value: number): number => (
    Number.isFinite(value)
      ? Math.min(bytes.length, Math.max(0, Math.trunc(value)))
      : 0
  );
  // A selection has two ends and no direction: the caller's anchor may be
  // either one of them, and the reader extends in both.
  const low = Math.min(clamp(start), clamp(end));
  const high = Math.max(clamp(start), clamp(end));
  const width = high - low;
  const owner = low < segmentIndex.length ? segmentIndex[low] : -1;
  const inspection: ReaderInspection = {
    offset: low,
    length: width,
    segment: owner === -1 ? null : owner,
    // Zero bytes are not the number zero. A selection of nothing reads as
    // nothing rather than as `LE 0`, which is a value some Cell really holds.
    integer: width > 0 && width <= READER_INTEGER_MAX_BYTES
      ? readLE(bytes, low, width)
      : null,
    utf8: '',
  };

  if (width > 0) {
    const text = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(low, Math.min(high, low + READER_UTF8_LIMIT)));
    inspection.utf8 = text.replace(/[\u0000-\u001f\u007f\ufffd]/g, '·');
  }
  return inspection;
}

export interface ReaderByteMapBand {
  /** Top edge, in pixels down the map. */
  y0: number;
  /** Bottom edge, exclusive. Never equal to `y0`. */
  y1: number;
  slot: number;
}

/**
 * The byte map's bands: where each decoded segment lands on a strip as tall as
 * the dump, in the slot `segmentColorSlots` gave it.
 *
 * The map is a scale drawing of the payload, which at a spore's proportions
 * means the seven header fields share the first pixel and `content` is the
 * other 323. That is the true shape and the map's whole job — a reader glancing
 * at it should see "this Cell is one enormous blob with a tail", not seven
 * tidy stripes that imply seven comparable parts.
 *
 * But a band that rounds to zero pixels is a band that is not drawn at all,
 * and `cluster_id` — 32 bytes at the very end of 37,314 — rounds to zero. A
 * segment the decode FOUND has to appear, so every band is at least one pixel
 * and the last one is pushed up against the bottom edge rather than off it.
 * Floor on the top edge and ceil on the bottom, so a band never covers fewer
 * bytes than it has.
 *
 * Bands come out in byte order because that is the order they are painted in,
 * and painting them in the record's order would let a later segment's colour
 * land under an earlier one's on an overlap.
 */
export function readerByteMapBands(
  segments: readonly SemanticContentSegment[],
  slots: readonly number[],
  totalBytes: number,
  heightPx: number,
): ReaderByteMapBand[] {
  const total = Number.isFinite(totalBytes)
    ? Math.max(0, Math.trunc(totalBytes))
    : 0;
  const height = Number.isFinite(heightPx) ? Math.trunc(heightPx) : 0;
  if (total === 0 || height <= 0) return [];
  const bands: ReaderByteMapBand[] = [];
  for (const { segment, index } of inByteOrder(segments)) {
    const start = Math.min(total, Math.max(0, Math.trunc(segment.start_byte)));
    const end = Math.min(total, Math.max(start, Math.trunc(segment.end_byte)));
    if (end <= start) continue;
    const y0 = Math.min(height - 1, Math.floor((start / total) * height));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.ceil((end / total) * height)));
    bands.push({ y0, y1, slot: slots[index] ?? 0 });
  }
  return bands;
}

/**
 * Whether the map's drawing has anything to say — one band over the whole
 * strip has not.
 *
 * The map is two things (the user's R2-4 ruling): a scale drawing of the
 * payload's segments and the dump's scrollbar. A payload whose only decoded
 * segment covers all of it draws the first as a solid lavender bar, which is
 * the same picture as "no information" and reads as a fill rather than as a
 * drawing. The scrollbar half still has work to do — that is why the strip is
 * there at all when a long payload scrolls — so the answer is not to hide it
 * but to draw the band as a MARK: one dot, at the middle of the run it names,
 * in the segment's own colour. A reader sees a strip with a mark on it and a
 * viewport band over it, which is exactly what the strip is.
 *
 * Stated over the BANDS rather than over the segment list because that is what
 * the canvas paints: two segments that both round to the whole strip are the
 * same defect as one, and a band on a payload nobody has decoded is not.
 */
export function readerMapIsFlat(
  bands: readonly ReaderByteMapBand[],
  heightPx: number,
): boolean {
  const height = Number.isFinite(heightPx) ? Math.trunc(heightPx) : 0;
  if (height <= 0 || bands.length !== 1) return false;
  const [band] = bands;
  return band.y0 <= 0 && band.y1 >= height;
}

/**
 * What a key does to the caret, in bytes, or which end of the payload it jumps
 * to. `null` for every key the dump does not claim — the caller passes those
 * through rather than swallowing them, so Tab still leaves the dump and Escape
 * still closes the card.
 *
 * Shift is not asked about here on purpose. Whether a step MOVES the caret or
 * EXTENDS the selection from the anchor is a fact about the reader's selection
 * state, not about the key, and a step function that returned two different
 * things for the same key would have to be told about an anchor it has no
 * business holding. The caller reads `event.shiftKey` and decides.
 */
export function readerKeyStep(
  key: string,
  visibleRows: number,
  bytesPerRow: number = READER_BYTES_PER_ROW,
): number | 'home' | 'end' | null {
  const row = readerRowBytes(bytesPerRow);
  // A page is never zero rows: a PageDown that moves nothing reads as a key
  // the reader swallowed.
  const page = Math.max(1, Math.trunc(visibleRows)) * row;
  switch (key) {
    case 'ArrowUp': return -row;
    case 'ArrowDown': return row;
    case 'ArrowLeft': return -1;
    case 'ArrowRight': return 1;
    case 'PageUp': return -page;
    case 'PageDown': return page;
    case 'Home': return 'home';
    case 'End': return 'end';
    default: return null;
  }
}

/**
 * What COPY takes, and whether it is all of what it names (B-5).
 *
 * COPY names the selection when there is one and the whole payload when there
 * is not — and it can only put on the clipboard bytes the browser HOLDS. While
 * the node is still answering, or after it could not, the held prefix is short
 * of that, and the copy is partial: the command says so (`COPY HELD`, and the
 * count it took — `readerCopyWord`) rather than `COPIED` for bytes it never
 * had. Pure: the selection's half-open range (or none), the bytes held and the
 * payload's length in; the half-open range copied and whether it is whole out.
 */
export function readerCopyRange(
  selection: { start: number; end: number } | null,
  heldBytes: number,
  totalBytes: number,
): { from: number; to: number; whole: boolean } {
  const start = selection === null ? 0 : selection.start;
  const end = selection === null ? totalBytes : selection.end;
  const from = Math.max(0, start);
  const to = Math.max(from, Math.min(end, heldBytes));
  return { from, to, whole: to - from === end - start };
}

/**
 * COPY's word. At rest `COPY` — or `COPY HELD` while what it names is only
 * partly held. After a press, for one hold, what the press did: `BLOCKED`,
 * `COPIED` for the whole of what it named, or `COPIED 4,096 B` — the count it
 * actually took — for a partial one. `pressed` is the range as it stood AT the
 * press, since the held prefix can grow under the acknowledgement.
 */
export function readerCopyWord(
  said: 'COPIED' | 'BLOCKED' | null,
  pressed: { whole: boolean; bytes: number } | null,
  wholeNow: boolean,
): string {
  if (said === null) return wholeNow ? 'COPY' : 'COPY HELD';
  if (said === 'BLOCKED' || pressed === null || pressed.whole) return said;
  return `COPIED ${formatReaderInteger(pressed.bytes)} B`;
}

/** An integer the inspector prints, grouped — `340,282,366,920,938,463,463`.
 *
 *  Locale pinned to `en-US` for the reason the rest of the card's formatters
 *  pin it: grouping drifts with the viewer's runtime, and a HUD that says what
 *  a u128 holds must say the same thing on every machine. It also keeps the
 *  separator an ASCII comma — a narrow no-break space is what several locales
 *  group with, and no face the HUD ships carries one.
 *
 *  A `number` goes through `BigInt` rather than printing itself, because a
 *  Number over 1e21 prints as `1e+21` and a hex reader that answers "what does
 *  this field say" with an exponent has not answered. Nothing this reader
 *  hands over gets there — u8/u16/u32 are all it passes as numbers — but the
 *  door costs one conversion to close for good. */
export function formatReaderInteger(value: bigint | number): string {
  if (typeof value === 'bigint') return value.toLocaleString('en-US');
  const exact = Number.isFinite(value) ? Math.trunc(value) : 0;
  return BigInt(exact).toLocaleString('en-US');
}

/**
 * Rows the reader has ROOM for standing UNDER the CELL SCAN square, against a
 * MEASURED analysis plate.
 *
 * The user's ruling of 2026-09-05: CKBYTES is a zone of the card rather than a
 * satellite, it stands under the 280 px specimen square, and the ZONE's bottom
 * is the analysis plate's bottom. So the room the dump may take is what the
 * plate's height leaves after two subtractions and nothing else:
 *
 *   `aboveReaderPx` — the square and the seam over it. Handed in by the panel
 *   (`PORTRAIT_COLUMN_PX + CARD_SEAM_PX` = 288) rather than restated here,
 *   because a derive that spelled a card constant out would be a second place
 *   the card's geometry is written down, and the two would drift.
 *
 *   `chromePx` — everything in the reader that is not a row of bytes: its
 *   header, its foot line, its padding, its border. `CellDataReader` exports
 *   that number with the table it was computed from.
 *
 * The remainder that does not divide into a whole row is absorbed by the
 * section's bottom padding rather than by half a row of bytes.
 *
 * ⚠️ This is a CEILING on the dump's box, not the box's height. The user's D-7
 * ruling of 2026-09-05: the framed box ends at the last row it has bytes for
 * (`readerBoxRows`), and the plate's remainder under it is plain plate ground.
 * A payload of sixteen bytes standing in three hundred and sixty-five pixels
 * of framed void was the largest single surface on the card, and it said
 * nothing. "As tall as the plate" was always a claim about the ZONE — which
 * still stretches to it — and never about the frame drawn inside it.
 *
 * `plateHeightPx` of 0 means nobody has measured yet — the frame before the
 * ResizeObserver's first callback, and every jsdom test, which lays nothing
 * out. That is not a plate of zero height, so it is not answered with the
 * floor: it is answered with the declared count, the same number the reader
 * has always opened at, and the measurement replaces it one frame later.
 */
export function readerRowsUnderScan(
  plateHeightPx: number,
  aboveReaderPx: number,
  chromePx: number,
  rowHeight: number,
): number {
  const height = Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 1;
  const plate = Number.isFinite(plateHeightPx) ? plateHeightPx : 0;
  if (plate <= 0) return READER_VISIBLE_ROWS;
  const above = Number.isFinite(aboveReaderPx) ? aboveReaderPx : 0;
  const chrome = Number.isFinite(chromePx) ? chromePx : 0;
  const rows = Math.floor((plate - above - chrome) / height);
  return Math.max(
    READER_MIN_VISIBLE_ROWS,
    Math.min(READER_MAX_VISIBLE_ROWS, rows),
  );
}

/**
 * Rows the dump's FRAMED BOX stands — where the border, the background and the
 * scroll viewport end.
 *
 * The user's D-7 ruling of 2026-09-05. `readerRowsUnderScan` says how much room
 * the analysis plate leaves; this says how much of it the box takes, and the
 * answer is the payload's own height, floored at `READER_BOX_MIN_ROWS` and
 * capped at the room. A sixteen-byte Cell — a thousand of them are staged —
 * drew one row of bytes inside a twenty-seven-row frame; measured live, seven
 * of the box's 367 pixel rows carried ink.
 *
 * The floor is TWO rows and not the reader's six (the user's ruling of
 * 2026-09-05, answering what a six-row floor still measured live: 13 ink pixel
 * rows of 166, an eighth of the box). Six is what the READER asks of a plate —
 * how much dump is worth mounting a virtualiser for — and it was borrowed here
 * for a frame, where the question is different: how much void may stand under
 * the last row before the frame stops being a box drawn around bytes and
 * becomes a bordered emptiness with a caption in the corner. Two rows is the
 * least height at which the border still reads as a frame around a TABLE
 * rather than as a rule under a line of text, and it is the least void a
 * one-row payload can be asked to sit in.
 *
 * The cap is the room, so a 37 KB payload still scrolls inside the plate
 * rather than pushing the card's bottom down.
 */
export function readerBoxRows(
  totalBytes: number,
  roomRows: number,
  roomFloorRows: number = READER_MIN_VISIBLE_ROWS,
  bytesPerRow: number = READER_BYTES_PER_ROW,
): number {
  const bytes = Number.isFinite(totalBytes)
    ? Math.max(0, Math.trunc(totalBytes))
    : 0;
  const rows = Math.ceil(bytes / readerRowBytes(bytesPerRow));
  // The ROOM's own floor is still the reader's six: a plate that reported less
  // than that never had a say in the first place (`readerRowsUnderScan` floors
  // there too), and a garbled room must not shrink the box below what the
  // plate would have offered. Two different floors, because they are answers
  // to two different questions.
  //
  // …on a card. A PHONE's reading plate (T13) is a different contract: its
  // BYTES page is as tall as the stage made it — 124 px in portrait, four
  // rows under the reader's head — and a box floored at six would stand past
  // the plate's foot and be cut by it. There the page IS the room, so the
  // floor drops to the box's own (`READER_BOX_MIN_ROWS`), handed in.
  const floor = Number.isFinite(roomFloorRows)
    ? Math.max(1, Math.trunc(roomFloorRows))
    : READER_MIN_VISIBLE_ROWS;
  const room = Number.isFinite(roomRows)
    ? Math.max(floor, Math.trunc(roomRows))
    : floor;
  return Math.min(room, Math.max(READER_BOX_MIN_ROWS, rows));
}

/**
 * Rows of payload under which the byte map is not drawn at all.
 *
 * The map is two things at once (the user's R2-4 ruling): a scale drawing of
 * the payload's segments AND the dump's scrollbar. Sixteen rows — 256 bytes —
 * is where it stops being able to do the first job: every band in it is one or
 * two pixels tall, adjacent bands cannot be told apart, and what a reader sees
 * is one solid lavender bar the height of the box. Live, on a sixteen-byte
 * Cell, that bar was 100 % of the map with the viewport band 100 % over it: a
 * picture with no information in it whatsoever.
 */
export const READER_MAP_MIN_ROWS = 16;

/**
 * Whether the byte map is drawn.
 *
 * Two jobs, so two reasons to be there, and the union is the honest rule: a
 * payload big enough for the drawing to say something, OR a box too short to
 * hold the payload, which is the scrollbar's job and does not care how many
 * rows there are. The second clause only fires under the narrow card, where
 * the box is six rows and a ten-row Cell genuinely scrolls — and a dump that
 * scrolls with its native bar hidden and no map beside it would be a surface
 * with no way to say it has more.
 */
export function readerShowsMap(
  totalBytes: number,
  boxRows: number,
  bytesPerRow: number = READER_BYTES_PER_ROW,
): boolean {
  const bytes = Number.isFinite(totalBytes)
    ? Math.max(0, Math.trunc(totalBytes))
    : 0;
  const rows = Math.ceil(bytes / readerRowBytes(bytesPerRow));
  const box = Number.isFinite(boxRows) ? Math.max(0, Math.trunc(boxRows)) : 0;
  // The drawing's half is a fact about the PAYLOAD — 256 bytes is where its
  // bands stop being told apart — so it is stated in bytes and does not move
  // when a phone halves the row. The scrollbar's half is a fact about the
  // box, and is counted in the rows the box actually stands.
  return bytes > READER_MAP_MIN_ROWS * READER_BYTES_PER_ROW || rows > box;
}
