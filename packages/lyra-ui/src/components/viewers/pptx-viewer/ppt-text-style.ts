import { BinaryFormatError, type BinaryReader, type BinaryWorkBudget } from '../../../internal/binary-reader.js';

type PptAlignment = 'start' | 'center' | 'end' | 'justify';

export interface PptRun {
  readonly text: string;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  /** Points, or 0 for the default of the text's kind. */
  readonly size: number;
}

export interface PptParagraph {
  readonly level: number;
  /** `null` when the file leaves the bullet to the slide master. */
  readonly bullet: boolean | null;
  readonly align: PptAlignment;
  readonly runs: readonly PptRun[];
}

interface ParagraphStyle {
  readonly count: number;
  readonly level: number;
  readonly bullet: boolean | null;
  readonly align: PptAlignment;
}

interface CharacterStyle {
  readonly count: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly size: number;
}

const ALIGNMENTS: readonly PptAlignment[] = ['start', 'center', 'end', 'justify'];
const MAX_LEVEL = 4;
const MAX_FONT_POINTS = 400;

/** Walks the optional fields a mask announces; a field that runs past the atom throws. */
class MaskedFields {
  constructor(private readonly reader: BinaryReader, private readonly mask: number, public offset: number) {}

  has(bits: number): boolean {
    return (this.mask & bits) !== 0;
  }

  /** The 16-bit field present for `bits`, else `null`. */
  short(bits: number): number | null {
    if (!this.has(bits)) return null;
    const value = this.reader.u16(this.offset);
    this.offset += 2;
    return value;
  }

  skip(bits: number, bytes: number): void {
    if (!this.has(bits)) return;
    this.reader.slice(this.offset, bytes);
    this.offset += bytes;
  }
}

function readParagraphStyle(reader: BinaryReader, offset: number): { style: ParagraphStyle; end: number } {
  const count = reader.u32(offset);
  const level = Math.min(MAX_LEVEL, reader.u16(offset + 4));
  const fields = new MaskedFields(reader, reader.u32(offset + 6), offset + 10);
  const flags = fields.short(0x000f);
  const bullet = flags !== null && fields.has(0x0001) ? (flags & 1) === 1 : null;
  fields.short(0x0080); // Bullet character.
  fields.short(0x0010); // Bullet font.
  fields.short(0x0040); // Bullet size.
  fields.skip(0x0020, 4); // Bullet colour.
  const align = ALIGNMENTS[fields.short(0x0800) ?? 0] ?? 'start';
  fields.short(0x1000); // Line spacing.
  fields.short(0x2000); // Space before.
  fields.short(0x4000); // Space after.
  fields.short(0x0100); // Left margin.
  fields.short(0x0400); // Indent.
  fields.short(0x8000); // Default tab size.
  const tabs = fields.short(0x100000);
  if (tabs !== null) fields.skip(0x100000, tabs * 4);
  fields.short(0x10000); // Font alignment.
  fields.short(0xe0000); // Wrapping flags.
  fields.short(0x200000); // Text direction.
  return { style: { count, level, bullet, align }, end: fields.offset };
}

function readCharacterStyle(reader: BinaryReader, offset: number): { style: CharacterStyle; end: number } {
  const count = reader.u32(offset);
  const fields = new MaskedFields(reader, reader.u32(offset + 4), offset + 8);
  const flags = fields.short(0xffff) ?? 0;
  fields.short(0x10000); // Typeface.
  fields.short(0x200000); // East Asian typeface.
  fields.short(0x400000); // Latin typeface.
  fields.short(0x800000); // Symbol typeface.
  const size = fields.short(0x20000) ?? 0;
  fields.skip(0x40000, 4); // Colour.
  fields.short(0x80000); // Baseline offset.
  return {
    style: {
      count,
      bold: (flags & 1) !== 0,
      italic: (flags & 2) !== 0,
      underline: (flags & 4) !== 0,
      size: size <= MAX_FONT_POINTS ? size : 0,
    },
    end: fields.offset,
  };
}

/** Reads runs until they cover `length` characters. Each run takes bytes, so the atom's end stops it. */
function readStyles<Style extends { readonly count: number }>(
  reader: BinaryReader,
  start: number,
  length: number,
  read: (reader: BinaryReader, offset: number) => { style: Style; end: number },
  runs: BinaryWorkBudget,
): { styles: Style[]; end: number } {
  const styles: Style[] = [];
  let offset = start;
  let covered = 0;
  while (covered < length && offset < reader.length) {
    runs.spend();
    const { style, end } = read(reader, offset);
    if (style.count > 0) styles.push(style);
    covered += style.count;
    offset = end;
  }
  return { styles, end: offset };
}

/** Steps through runs as the text position advances. */
class StyleCursor<Style extends { readonly count: number }> {
  private index = 0;
  private end: number;

  constructor(private readonly styles: readonly Style[]) {
    this.end = styles[0]?.count ?? Infinity;
  }

  /** The style at `position` and where it ends; positions must not go backwards. */
  at(position: number): { style: Style | undefined; end: number } {
    while (position >= this.end) {
      this.index += 1;
      const next = this.styles[this.index];
      this.end = next ? this.end + next.count : Infinity;
    }
    return { style: this.styles[this.index], end: this.end };
  }
}

/** Splits slide text into paragraphs of formatted runs. `atom` is the text's style record, if any. */
export function readPptParagraphs(text: string, atom: BinaryReader | null, runs: BinaryWorkBudget): PptParagraph[] {
  let paragraphStyles: ParagraphStyle[] = [];
  let characterStyles: CharacterStyle[] = [];
  if (atom) {
    try {
      // Styles also cover an implicit final paragraph mark.
      const read = readStyles(atom, 0, text.length + 1, readParagraphStyle, runs);
      const { styles } = readStyles(atom, read.end, text.length + 1, readCharacterStyle, runs);
      paragraphStyles = read.styles;
      characterStyles = styles;
    } catch (error) {
      // Damaged formatting only loses the formatting; the text is intact.
      if (!(error instanceof BinaryFormatError)) throw error;
    }
  }
  const paragraphs = new StyleCursor(paragraphStyles);
  const characters = new StyleCursor(characterStyles);
  const result: PptParagraph[] = [];
  let start = 0;
  while (start <= text.length) {
    const mark = text.indexOf('\r', start);
    const end = mark < 0 ? text.length : mark;
    const paragraph = paragraphs.at(start).style;
    const formatted: PptRun[] = [];
    let position = start;
    while (position < end) {
      const { style, end: styleEnd } = characters.at(position);
      const runEnd = Math.min(end, styleEnd);
      runs.spend();
      formatted.push({
        text: text.slice(position, runEnd).replace(/\v/g, '\n').replace(/[\x00-\x08\x0c-\x1f]/g, ''),
        bold: style?.bold ?? false,
        italic: style?.italic ?? false,
        underline: style?.underline ?? false,
        size: style?.size ?? 0,
      });
      position = runEnd;
    }
    runs.spend();
    result.push({
      level: paragraph?.level ?? 0,
      bullet: paragraph?.bullet ?? null,
      align: paragraph?.align ?? 'start',
      runs: formatted,
    });
    start = end + 1;
  }
  return result;
}
