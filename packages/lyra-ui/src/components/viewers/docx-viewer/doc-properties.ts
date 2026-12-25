import { BinaryFormatError, BinaryWorkBudget, type BinaryReader } from '../../../internal/binary-reader.js';

/** Paragraph formatting the reader keeps. */
export interface DocParagraphFormat {
  readonly style: number;
  readonly outline: number;
  readonly listLevel: number;
  readonly inTable: boolean;
  readonly tableDepth: number;
  /** The mark that ends a table row, at any nesting depth. */
  readonly rowEnd: boolean;
}

/** Character formatting the reader keeps. */
export interface DocCharacterFormat {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly position: 0 | 1 | 2;
  readonly hidden: boolean;
  readonly special: boolean;
  /** What a symbol placeholder shows: empty for a glyph only its own font has, `null` without one. */
  readonly symbol: string | null;
  /** Offset of an inline picture in the data stream. */
  readonly picture: number | null;
}

export const PLAIN_PARAGRAPH: DocParagraphFormat = Object.freeze({
  style: 0, outline: 9, listLevel: -1, inTable: false, tableDepth: 0, rowEnd: false,
});
export const PLAIN_CHARACTERS: DocCharacterFormat = Object.freeze({
  bold: false, italic: false, underline: false, strike: false, position: 0, hidden: false, special: false, symbol: null, picture: null,
});

const PAGE_BYTES = 512;
const MAX_FORMAT_RUNS = 200_000;
/** Heading styles occupy fixed style indexes 1 to 9. */
const HEADING_STYLES = 9;
const NO_BASE_STYLE = 0xfff;

const TABLE_DEFINITION = 0xd608;
const TAB_CHANGES = 0xc615;
const OPERAND_BYTES = [1, 1, 2, 4, 2, 2, 0, 3] as const;

/** Operand bytes of the property at `offset`, length prefix included; `null` when it is cut off. */
function operandLength(reader: BinaryReader, opcode: number, offset: number): number | null {
  const fixed = OPERAND_BYTES[opcode >>> 13]!;
  if (fixed > 0) return fixed;
  if (opcode === TABLE_DEFINITION) return reader.has(offset, 2) ? reader.u16(offset) + 1 : null;
  if (!reader.has(offset, 1)) return null;
  const length = reader.u8(offset);
  if (opcode !== TAB_CHANGES || length !== 255) return length + 1;
  // A long tab list states its deleted and added counts instead of a length.
  if (!reader.has(offset + 1, 1)) return null;
  const added = offset + 2 + reader.u8(offset + 1) * 4;
  return reader.has(added, 1) ? added + 1 + reader.u8(added) * 3 - offset : null;
}

/** Visits each formatting property. Every step moves past an opcode; a cut-off tail ends the list. */
function eachProperty(reader: BinaryReader, visit: (opcode: number, offset: number) => void): void {
  let offset = 0;
  while (reader.has(offset, 2)) {
    const opcode = reader.u16(offset);
    offset += 2;
    const length = operandLength(reader, opcode, offset);
    if (length === null || !reader.has(offset, length)) return;
    visit(opcode, offset);
    offset += length;
  }
}

/** A toggle is on for 1, and for 0x81, which inverts the style's (unread, assumed plain) value. */
function toggled(value: number): boolean {
  return value === 1 || value === 0x81;
}

function readParagraphFormat(reader: BinaryReader): DocParagraphFormat {
  const format = { ...PLAIN_PARAGRAPH } as { -readonly [Key in keyof DocParagraphFormat]: DocParagraphFormat[Key] };
  if (reader.length < 2) return format;
  format.style = reader.u16(0);
  let level = 0;
  let list = false;
  const properties = reader.sub(2, reader.length - 2);
  eachProperty(properties, (opcode, offset) => {
    switch (opcode) {
      case 0x2416: format.inTable = properties.u8(offset) === 1; break;
      case 0x2417:
      case 0x244c: format.rowEnd ||= properties.u8(offset) === 1; break;
      case 0x6649: format.tableDepth = Math.max(0, properties.i32(offset)); break;
      case 0x2640: format.outline = properties.u8(offset); break;
      case 0x260a: level = Math.min(8, properties.u8(offset)); break;
      case 0x460b: list = properties.u16(offset) !== 0 && properties.u16(offset) !== 0xf801; break;
      default:
    }
  });
  if (list) format.listLevel = level;
  return format;
}

function readCharacterFormat(reader: BinaryReader): DocCharacterFormat {
  const format = { ...PLAIN_CHARACTERS } as { -readonly [Key in keyof DocCharacterFormat]: DocCharacterFormat[Key] };
  let data = false;
  eachProperty(reader, (opcode, offset) => {
    switch (opcode) {
      case 0x0835: format.bold = toggled(reader.u8(offset)); break;
      case 0x0836: format.italic = toggled(reader.u8(offset)); break;
      case 0x0837: format.strike = toggled(reader.u8(offset)); break;
      case 0x2a3e: format.underline = reader.u8(offset) !== 0; break;
      case 0x2a48: {
        const position = reader.u8(offset);
        format.position = position === 1 || position === 2 ? position : 0;
        break;
      }
      case 0x083c: format.hidden ||= toggled(reader.u8(offset)); break;
      // Text deleted under revision tracking.
      case 0x0800: format.hidden ||= toggled(reader.u8(offset)); break;
      case 0x0855: format.special = toggled(reader.u8(offset)); break;
      case 0x0806: data = toggled(reader.u8(offset)); break;
      case 0x6a09: {
        // A font index, then the character; symbol fonts use the private range.
        const code = reader.u16(offset + 2);
        format.symbol = code >= 0x20 && (code < 0xd800 || code > 0xf8ff) ? String.fromCharCode(code) : '';
        break;
      }
      case 0x6a03: format.picture = reader.i32(offset); break;
      default:
    }
  });
  if (data) format.picture = null;
  return format;
}

export interface FormatRun<Format> {
  /** Byte range in the document stream. */
  readonly start: number;
  readonly end: number;
  readonly format: Format;
}

/** Formatting runs by document-stream position. */
export class FormatRuns<Format> {
  constructor(private readonly runs: readonly FormatRun<Format>[]) {}

  /** The run covering `position`, or the first one after it. */
  at(position: number): FormatRun<Format> | undefined {
    let low = 0;
    let high = this.runs.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.runs[middle]!.end <= position) low = middle + 1;
      else high = middle;
    }
    return this.runs[low];
  }
}

/** Reads one kind of formatting page through its page table. */
function readFormatRuns<Format>(
  document: BinaryReader,
  pages: BinaryReader,
  entryBytes: number,
  read: (page: BinaryReader, entry: number) => Format,
): FormatRuns<Format> {
  const budget = new BinaryWorkBudget(MAX_FORMAT_RUNS, 'The Word document contains too many formatting runs.');
  const runs: FormatRun<Format>[] = [];
  // n + 1 positions followed by n page numbers.
  const count = Math.max(0, Math.floor((pages.length - 4) / 8));
  for (let index = 0; index < count; index += 1) {
    const number = pages.u32((count + 1) * 4 + index * 4) & 0x3fffff;
    const page = document.sub(number * PAGE_BYTES, PAGE_BYTES);
    const entries = page.u8(PAGE_BYTES - 1);
    if ((entries + 1) * 4 + entries * entryBytes > PAGE_BYTES - 1) throw new BinaryFormatError('A formatting page is malformed.');
    for (let entry = 0; entry < entries; entry += 1) {
      budget.spend();
      const start = page.u32(entry * 4);
      const end = page.u32(entry * 4 + 4);
      if (end < start) throw new BinaryFormatError('A formatting page is out of order.');
      if (end > start) runs.push({ start, end, format: read(page, (entries + 1) * 4 + entry * entryBytes) });
    }
  }
  // Later pages win nothing: sorted runs that still overlap are clipped, so a lookup is unambiguous.
  runs.sort((left, right) => left.start - right.start);
  const ordered: FormatRun<Format>[] = [];
  let covered = 0;
  for (const run of runs) {
    if (run.end <= covered) continue;
    ordered.push(run.start < covered ? { ...run, start: covered } : run);
    covered = run.end;
  }
  return new FormatRuns(ordered);
}

export function readParagraphRuns(document: BinaryReader, pages: BinaryReader): FormatRuns<DocParagraphFormat> {
  return readFormatRuns(document, pages, 13, (page, entry) => {
    const offset = page.u8(entry) * 2;
    if (offset === 0) return PLAIN_PARAGRAPH;
    // A zero first byte moves the length, then in whole words, to the next byte.
    const words = page.u8(offset);
    return readParagraphFormat(words === 0
      ? page.sub(offset + 2, page.u8(offset + 1) * 2)
      : page.sub(offset + 1, words * 2 - 1));
  });
}

export function readCharacterRuns(document: BinaryReader, pages: BinaryReader): FormatRuns<DocCharacterFormat> {
  return readFormatRuns(document, pages, 1, (page, entry) => {
    const offset = page.u8(entry) * 2;
    return offset === 0 ? PLAIN_CHARACTERS : readCharacterFormat(page.sub(offset + 1, page.u8(offset)));
  });
}

/** Heading level (1 to 9) per style index, following base styles; 0 for every other style. */
export function readHeadingStyles(sheet: BinaryReader): readonly number[] {
  const headerBytes = sheet.u16(0);
  const count = sheet.sub(2, headerBytes).u16(0);
  const bases: number[] = [];
  let offset = 2 + headerBytes;
  for (let index = 0; index < count && sheet.has(offset, 2); index += 1) {
    const length = sheet.u16(offset);
    // Some files cut the last styles off; headings come first, and the text does not depend on them.
    if (!sheet.has(offset + 2, length)) break;
    const style = sheet.sub(offset + 2, length);
    bases.push(length >= 4 ? style.u16(2) >>> 4 : NO_BASE_STYLE);
    offset += 2 + length + (length & 1);
  }
  return bases.map((_base, index) => {
    const seen = new Set<number>();
    let style = index;
    while (style < bases.length && !seen.has(style)) {
      if (style >= 1 && style <= HEADING_STYLES) return style;
      seen.add(style);
      // Real style chains are at most a dozen long.
      if (seen.size > 16) return 0;
      style = bases[style]!;
    }
    return 0;
  });
}
