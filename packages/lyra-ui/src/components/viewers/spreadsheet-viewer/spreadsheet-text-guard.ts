import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const SPACE = 0x20;
const QUOTE = 0x22;
const TAG_OPEN = 0x3c;
const TAG_CLOSE = 0x3e;
/** Characters SheetJS reads to guess a separator, or to tell markup from text. */
const SNIFF_LENGTH = 1_024;
/** Separators SheetJS guesses, from the preferred one down. */
const SEPARATORS = [0x2c, TAB, 0x3b, 0x7c];
/** First bytes SheetJS hands to its dBASE reader when bytes 3 and 4 look like a date. */
const DBASE_VERSIONS = [0x02, 0x03, 0x30, 0x31, 0x83, 0x8b, 0x8c, 0xf5];
/** SYLK, DIF and RTF, which SheetJS reads with other parsers. */
const OTHER_TEXT_FORMATS = ['ID', 'TABL', '{\\rt'];
const SOCIAL_CALC = 'socialcalc:version:';

interface CharacterSource {
  readonly length: number;
  at(index: number): number;
}

function startsWith(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function hasUtf8Mark(bytes: Uint8Array): boolean {
  return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
}

/** Whether SheetJS reads the file as markup rather than as delimited text. */
export function isMarkupSpreadsheet(bytes: Uint8Array): boolean {
  if (hasUtf8Mark(bytes)) return bytes[3] === TAG_OPEN;
  let index = 0;
  while (bytes[index] === LF || bytes[index] === CR || bytes[index] === SPACE) index += 1;
  return bytes[index] === TAG_OPEN;
}

/** Whether SheetJS, despite the leading `<`, falls back to delimited text because a separator comes first. */
export function isTextBehindMarkup(bytes: Uint8Array): boolean {
  const opening = new TextDecoder().decode(bytes.subarray(0, SNIFF_LENGTH * 4)).slice(0, SNIFF_LENGTH).replace(/\x22.*?\x22/g, '');
  const position = (code: number): number => {
    const at = opening.indexOf(String.fromCharCode(code));
    return at < 0 ? SNIFF_LENGTH - 1 : at;
  };
  return position(TAG_CLOSE) > Math.min(position(0x2c), position(0x3b));
}

/**
 * UTF-16 text rewritten as marked UTF-8, so the admission count and SheetJS read the same bytes.
 * Any other input is returned as it is.
 */
export function readableSpreadsheetSource(source: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(source);
  if (bytes[0] !== 0xff || bytes[1] !== 0xfe) return source;
  const text = new TextDecoder('utf-16le').decode(bytes).replace(/^[\n\r ]+(?=<)/, '');
  return new TextEncoder().encode(`\ufeff${text}`).buffer;
}

function guessSeparator(source: CharacterSource): number {
  const counts = SEPARATORS.map(() => 0);
  const end = Math.min(source.length, SNIFF_LENGTH);
  let quoted = false;
  for (let index = 0; index < end; index += 1) {
    const code = source.at(index);
    if (code === QUOTE) quoted = !quoted;
    else if (!quoted) {
      const separator = SEPARATORS.indexOf(code);
      if (separator >= 0) counts[separator]! += 1;
    }
  }
  return SEPARATORS[counts.indexOf(Math.max(...counts))]!;
}

/**
 * The characters of a delimited text file as SheetJS sees them: one per byte, or decoded after a
 * UTF-8 mark. `null` for a format SheetJS would read with another parser, and for binary data.
 */
function delimitedCharacters(bytes: Uint8Array): CharacterSource | null {
  if (bytes.length === 0 || bytes.some((byte) => byte < TAB)) return null;
  if (hasUtf8Mark(bytes)) {
    if (startsWith(bytes, SOCIAL_CALC, 3)) return null;
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
    return { length: text.length, at: (index) => text.charCodeAt(index) };
  }
  const first = bytes[0]!;
  if (
    first === 0xff
    || (first === 0xef && bytes[3] === TAG_OPEN)
    || (DBASE_VERSIONS.includes(first) && (first > 0x7f || (bytes[2]! <= 12 && bytes[3]! <= 31)))
    || startsWith(bytes, SOCIAL_CALC)
    || OTHER_TEXT_FORMATS.some((format) => startsWith(bytes, format))
  ) return null;
  return { length: bytes.length, at: (index) => bytes[index] ?? Number.NaN };
}

/**
 * Counts the rows and cells SheetJS makes of a delimited text file, with its own quote and separator
 * rules, before it receives the bytes. Returns `false` when the file is not delimited text.
 */
export function admitDelimitedSpreadsheet(bytes: Uint8Array, maxRows: number, maxCells: number): boolean {
  const source = delimitedCharacters(bytes);
  if (!source) return false;
  let start = 0;
  let separator: number;
  const lineEnd = source.at(5);
  if ([0x73, 0x65, 0x70, 0x3d].every((code, index) => source.at(index) === code) && (lineEnd === CR || lineEnd === LF)) {
    separator = source.at(4);
    start = lineEnd === CR && source.at(6) === LF ? 7 : 6;
  } else {
    separator = guessSeparator(source);
  }
  let rows = 0;
  let cells = 0;
  let quoted = false;
  let cellStart = start;
  const finishCell = (endsRow: boolean): void => {
    cells += 1;
    if (endsRow) rows += 1;
    if (rows > maxRows || cells > maxCells) {
      throw new LyraResourceLimitError('The spreadsheet text contains too many rows or cells.');
    }
  };
  for (let index = start; index < source.length; index += 1) {
    const code = source.at(index);
    if (code === QUOTE) {
      if (source.at(cellStart) === QUOTE) quoted = !quoted;
    } else if (!quoted && (code === separator || code === LF || code === CR)) {
      if (code === CR && source.at(index + 1) === LF) index += 1;
      finishCell(code !== separator);
      cellStart = index + 1;
    }
  }
  if (cellStart < source.length) finishCell(true);
  return true;
}
