import { BinaryFormatError, BinaryReader, BinaryWorkBudget } from '../../../internal/binary-reader.js';
import { parseCfbf, readRootStream } from '../../../internal/cfbf.js';
import {
  isStoredPicture,
  OFFICE_ART_FBSE,
  officeRecords,
  pictureOrNull,
  readBlip,
  readFileBlock,
  type OfficePicture,
  type StoredPicture,
} from '../../../internal/office-art.js';
import {
  PLAIN_CHARACTERS,
  PLAIN_PARAGRAPH,
  readCharacterRuns,
  readHeadingStyles,
  readParagraphRuns,
  type DocCharacterFormat,
  type DocParagraphFormat,
} from './doc-properties.js';

export interface DocRun {
  readonly format: DocCharacterFormat;
  /** Text, with `\n` for a line break; empty for a picture. */
  text: string;
  readonly picture?: OfficePicture;
}

export interface DocParagraph {
  readonly kind: 'paragraph';
  /** 1 to 6, or 0 for body text. */
  readonly heading: number;
  /** Zero-based list depth, or -1 outside a list. */
  readonly listLevel: number;
  readonly runs: readonly DocRun[];
}

interface DocTable {
  readonly kind: 'table';
  /** Rows of cells of paragraphs. */
  readonly rows: readonly (readonly (readonly DocParagraph[])[])[];
}

export type DocBlock = DocParagraph | DocTable;

export interface DocContent {
  readonly blocks: readonly DocBlock[];
  /** Pictures in the text that must be drawn before they can be shown. */
  readonly storedPictures: readonly StoredPicture[];
}

const WORD_SIGNATURE = 0xa5ec;
/** First file version of Word 97; older files use another layout. */
const FIRST_WORD_97_VERSION = 0xc0;
const FLAG_ENCRYPTED = 0x0100;
const FLAG_TABLE_1 = 0x0200;
const FLAG_OBFUSCATED = 0x8000;
/** Indexes into the header's list of (offset, length) pairs. */
const STYLE_SHEET = 1;
const CHARACTER_PAGES = 12;
const PARAGRAPH_PAGES = 13;
const PIECE_TABLE = 33;

const MAX_CHARACTERS = 4_000_000;
const MAX_PIECES = 200_000;
const MAX_RUNS = 200_000;
const MAX_PARAGRAPHS = 50_000;
const MAX_CELLS = 100_000;
const MAX_COLUMNS = 256;
const MAX_FIELD_DEPTH = 256;
const MAX_PICTURES = 500;
/** Every picture is in the page at once, so repeats count. */
export const MAX_TOTAL_PICTURE_BYTES = 40 * 1024 * 1024;
const MAX_PICTURE_RECORDS = 100_000;

const PICTURE_HEADER_BYTES = 0x44;
const PICTURE_WITH_NAME = 0x66;

const compressedText = new TextDecoder('windows-1252');
// The mark is a character like any other here: dropping it would shift every later position.
const wideText = new TextDecoder('utf-16le', { ignoreBOM: true });

interface Piece {
  readonly offset: number;
  readonly length: number;
  readonly width: 1 | 2;
}

/** The text pieces, in reading order, clipped to the main document. */
function readPieces(document: BinaryReader, clx: BinaryReader, characters: number): Piece[] {
  const budget = new BinaryWorkBudget(MAX_PIECES, 'The Word document contains too many text pieces.');
  let offset = 0;
  // Property blocks precede the piece table; each step moves at least three bytes.
  while (clx.u8(offset) === 1) {
    budget.spend();
    offset += 3 + clx.u16(offset + 1);
  }
  if (clx.u8(offset) !== 2) throw new BinaryFormatError('The Word document has no piece table.');
  const table = clx.sub(offset + 5, clx.u32(offset + 1));
  const count = Math.floor((table.length - 4) / 12);
  if (count < 1) throw new BinaryFormatError('The Word document has an empty piece table.');
  budget.spend(count);
  const pieces: Piece[] = [];
  let position = table.u32(0);
  if (position !== 0) throw new BinaryFormatError('The Word piece table does not start at the first character.');
  for (let index = 0; index < count && position < characters; index += 1) {
    const next = table.u32((index + 1) * 4);
    if (next <= position) throw new BinaryFormatError('The Word piece table is out of order.');
    const packed = table.u32((count + 1) * 4 + index * 8 + 2);
    const width = packed & 0x40000000 ? 1 : 2;
    const stored = packed & 0x3fffffff;
    const start = width === 1 ? Math.floor(stored / 2) : stored;
    const length = Math.min(next, characters) - position;
    if (!document.has(start, length * width)) throw new BinaryFormatError('A Word text piece lies outside the file.');
    pieces.push({ offset: start, length, width });
    position = next;
  }
  if (position < characters) throw new BinaryFormatError('The Word piece table does not cover the document.');
  return pieces;
}

/** Collects paragraphs, and table cells and rows, into blocks. */
class BlockBuilder {
  readonly blocks: DocBlock[] = [];
  private readonly paragraphs = new BinaryWorkBudget(MAX_PARAGRAPHS, 'The Word document contains too many paragraphs.');
  private readonly cells = new BinaryWorkBudget(MAX_CELLS, 'The Word document contains too many table cells.');
  private rows: DocParagraph[][][] = [];
  private row: DocParagraph[][] = [];
  private cell: DocParagraph[] = [];

  constructor(private readonly headings: readonly number[]) {}

  endParagraph(runs: DocRun[], format: DocParagraphFormat, cellMark: boolean): void {
    this.paragraphs.spend();
    const inTable = format.inTable || format.tableDepth > 0;
    if (!inTable) this.endTable();
    else if (format.rowEnd) {
      // An inner row end only separates the text of a nested table, which stays in its outer cell.
      if (format.tableDepth <= 1) this.endRow();
      return;
    }
    if (runs.length > 0) {
      const outline = format.outline < 6 ? format.outline + 1 : 0;
      const heading = Math.min(6, this.headings[format.style] || outline);
      const paragraph: DocParagraph = { kind: 'paragraph', heading, listLevel: heading ? -1 : format.listLevel, runs };
      if (inTable) this.cell.push(paragraph);
      else this.blocks.push(paragraph);
    }
    if (inTable && cellMark && format.tableDepth <= 1) this.endCell();
  }

  private endCell(): void {
    this.cells.spend();
    if (this.row.length >= MAX_COLUMNS) throw new BinaryFormatError('A Word table row has too many cells.');
    this.row.push(this.cell);
    this.cell = [];
  }

  private endRow(): void {
    if (this.cell.length > 0) this.endCell();
    if (this.row.length > 0) this.rows.push(this.row);
    this.row = [];
  }

  endTable(): void {
    this.endRow();
    if (this.rows.length > 0) this.blocks.push({ kind: 'table', rows: this.rows });
    this.rows = [];
  }
}

/** Reads the first supported format of an inline picture from the data stream. */
function readInlinePicture(data: BinaryReader, offset: number, records: BinaryWorkBudget): OfficePicture | null {
  const picture = data.sub(offset, data.i32(offset));
  const headerBytes = picture.u16(4);
  if (headerBytes !== PICTURE_HEADER_BYTES) return null;
  const start = picture.u16(6) === PICTURE_WITH_NAME ? headerBytes + 1 + picture.u8(headerBytes) : headerBytes;
  for (const record of officeRecords(picture, start, picture.length, records)) {
    const found = record.type === OFFICE_ART_FBSE ? readFileBlock(picture, record, null) : readBlip(picture, record);
    if (found) return found;
  }
  return null;
}

/**
 * Reads the main text of a Word 97 to 2003 binary document: paragraphs, headings, list depth, simple
 * tables, basic character formatting and inline pictures. Headers, notes, comments, floating
 * shapes, field codes, hidden text and deleted text are left out. Encrypted and older files throw.
 */
export function parseDoc(buffer: ArrayBuffer): DocContent {
  const archive = parseCfbf(buffer, 'Word');
  const stream = readRootStream(archive, 'WordDocument');
  if (!stream) throw new BinaryFormatError('The compound file holds no Word document.');
  const document = new BinaryReader(stream);
  if (document.u16(0) !== WORD_SIGNATURE || document.u16(2) < FIRST_WORD_97_VERSION) {
    throw new BinaryFormatError('The Word document version is not supported.');
  }
  const flags = document.u16(0x0a);
  if (flags & (FLAG_ENCRYPTED | FLAG_OBFUSCATED)) throw new BinaryFormatError('The Word document is encrypted.');

  // The header is a fixed part, then counted lists of 2-, 4- and 8-byte values.
  const longs = 34 + document.u16(32) * 2;
  const longCount = document.u16(longs);
  const characters = document.sub(longs + 2, longCount * 4).i32(12);
  if (characters < 0) throw new BinaryFormatError('The Word document declares a negative length.');
  new BinaryWorkBudget(MAX_CHARACTERS, 'The Word document contains too much text.').spend(characters);
  const pairs = longs + 2 + longCount * 4;
  const locations = document.sub(pairs + 2, document.u16(pairs) * 8);
  const tableStream = readRootStream(archive, flags & FLAG_TABLE_1 ? '1Table' : '0Table');
  if (!tableStream) throw new BinaryFormatError('The Word document has no table stream.');
  const tables = new BinaryReader(tableStream);
  const located = (index: number): BinaryReader => tables.sub(locations.u32(index * 8), locations.u32(index * 8 + 4));

  const pieces = readPieces(document, located(PIECE_TABLE), characters);
  const paragraphRuns = readParagraphRuns(document, located(PARAGRAPH_PAGES));
  const characterRuns = readCharacterRuns(document, located(CHARACTER_PAGES));
  const builder = new BlockBuilder(readHeadingStyles(located(STYLE_SHEET)));

  const runBudget = new BinaryWorkBudget(MAX_RUNS, 'The Word document contains too many text runs.');
  const pictureBudget = new BinaryWorkBudget(MAX_PICTURES, 'The Word document contains too many pictures.');
  const pictureBytes = new BinaryWorkBudget(MAX_TOTAL_PICTURE_BYTES, 'The Word document pictures are too large.');
  const pictureRecords = new BinaryWorkBudget(MAX_PICTURE_RECORDS, 'The Word document contains too many picture records.');
  const pictures = new Map<number, OfficePicture | null>();
  let data: BinaryReader | null | undefined;
  const pictureAt = (offset: number): OfficePicture | null => {
    if (data === undefined) {
      const bytes = readRootStream(archive, 'Data');
      data = bytes ? new BinaryReader(bytes) : null;
    }
    const source = data;
    if (!source) return null;
    let picture = pictures.get(offset);
    if (picture === undefined) {
      picture = pictureOrNull(() => readInlinePicture(source, offset, pictureRecords));
      pictures.set(offset, picture);
    }
    return picture;
  };

  let runs: DocRun[] = [];
  /** One entry per open field: whether its instruction, rather than its result, is being read. */
  const fields: boolean[] = [];
  let instructions = 0;
  const append = (text: string, format: DocCharacterFormat): void => {
    if (!text || format.hidden || instructions > 0) return;
    const last = runs[runs.length - 1];
    if (last && last.format === format && !last.picture) {
      last.text += text;
      return;
    }
    runBudget.spend();
    runs.push({ format, text });
  };
  /** Special text is a placeholder: `(` stands for a symbol, `<` and `>` bound a content control. */
  const appendText = (text: string, format: DocCharacterFormat): void => append(
    format.special ? text.replace(/[(<>]/g, (mark) => mark === '(' ? format.symbol ?? mark : '') : text,
    format,
  );
  const appendPicture = (format: DocCharacterFormat): void => {
    if (!format.special || format.picture === null || format.hidden || instructions > 0) return;
    pictureBudget.spend();
    const picture = pictureAt(format.picture);
    if (!picture) return;
    pictureBytes.spend(isStoredPicture(picture) ? Math.max(picture.bytes.length, picture.size) : picture.bytes.length);
    runBudget.spend();
    runs.push({ format, text: '', picture });
  };
  const control = (code: number, format: DocCharacterFormat, position: number): void => {
    switch (code) {
      case 0x01: appendPicture(format); break;
      case 0x09: append('\t', format); break;
      case 0x0b:
        runBudget.spend();
        append('\n', format);
        break;
      case 0x07:
      case 0x0c:
      case 0x0d: {
        const run = paragraphRuns.at(position);
        builder.endParagraph(runs, run && run.start <= position ? run.format : PLAIN_PARAGRAPH, code === 0x07);
        runs = [];
        break;
      }
      case 0x13:
        if (fields.length >= MAX_FIELD_DEPTH) throw new BinaryFormatError('Word fields are nested too deeply.');
        fields.push(true);
        instructions += 1;
        break;
      case 0x14:
        if (fields[fields.length - 1]) {
          fields[fields.length - 1] = false;
          instructions -= 1;
        }
        break;
      case 0x15:
        if (fields.pop()) instructions -= 1;
        break;
      case 0x1e: append('\u2011', format); break;
      case 0x1f: append('\u00ad', format); break;
      default:
    }
  };

  for (const piece of pieces) {
    const text = (piece.width === 1 ? compressedText : wideText)
      .decode(document.slice(piece.offset, piece.length * piece.width));
    if (text.length !== piece.length) throw new BinaryFormatError('A Word text piece could not be decoded.');
    let index = 0;
    while (index < piece.length) {
      const position = piece.offset + index * piece.width;
      const run = characterRuns.at(position);
      const covered = run !== undefined && run.start <= position;
      const format = covered ? run.format : PLAIN_CHARACTERS;
      const boundary = run === undefined ? Infinity : covered ? run.end : run.start;
      // The boundary lies past `position`, so the segment is never empty.
      const end = Math.min(piece.length, index + Math.ceil((boundary - position) / piece.width));
      let plain = index;
      for (let at = index; at < end; at += 1) {
        const code = text.charCodeAt(at);
        if (code >= 0x20) continue;
        appendText(text.slice(plain, at), format);
        control(code, format, piece.offset + at * piece.width);
        plain = at + 1;
      }
      appendText(text.slice(plain, end), format);
      index = end;
    }
  }
  if (runs.length > 0) builder.endParagraph(runs, PLAIN_PARAGRAPH, false);
  builder.endTable();
  return {
    blocks: builder.blocks,
    storedPictures: [...pictures.values()].filter(isStoredPicture),
  };
}
