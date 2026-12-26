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
/** DIF and RTF, which SheetJS reads with other parsers. */
const OTHER_TEXT_FORMATS = ['TABL', '{\\rt'];
/** The record names of a SYLK file. SheetJS reads a file with any other name as delimited text. */
const SYLK_RECORDS = new Set(['ID', 'E', 'B', 'O', 'W', 'P', 'NN', 'C', 'F']);
const SYLK_FIELD = 0x3b;
const ESCAPE = 0x1b;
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

/**
 * SheetJS's own UTF-8 decoder: a lead byte takes the bytes after it whatever they are, and an
 * overlong form yields a plain character, so in an invalid file markup can appear or disappear.
 */
function decodeLeniently(bytes: Uint8Array): string {
  const units = new Uint16Array(bytes.length);
  let length = 0;
  let index = 0;
  const next = (): number => (bytes[index++] ?? 0) & 63;
  while (index < bytes.length) {
    const lead = bytes[index++]!;
    if (lead < 128) units[length++] = lead;
    else if (lead > 191 && lead < 224) units[length++] = ((lead & 31) << 6) | next();
    else if (lead < 240) units[length++] = ((lead & 15) << 12) | (next() << 6) | next();
    else {
      const code = (((lead & 7) << 18) | (next() << 12) | (next() << 6) | next()) - 65_536;
      units[length++] = 0xd800 + ((code >>> 10) & 1_023);
      units[length++] = 0xdc00 + (code & 1_023);
    }
  }
  return new TextDecoder('utf-16le', { ignoreBOM: true }).decode(units.subarray(0, length));
}

/** A markup file as SheetJS decodes it: its text, and that text as bytes for the markup counters. */
export function decodeMarkupSpreadsheet(bytes: Uint8Array): { text: string; bytes: Uint8Array } {
  const source = hasUtf8Mark(bytes) ? bytes : bytes.subarray(bytes.indexOf(TAG_OPEN));
  try {
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(source), bytes: source };
  } catch {
    const text = decodeLeniently(source);
    return { text, bytes: new TextEncoder().encode(text) };
  }
}

/** Whether SheetJS, despite the leading `<`, falls back to delimited text because a separator comes first. */
export function isTextBehindMarkup(text: string): boolean {
  const opening = text.slice(0, SNIFF_LENGTH).replace(/\x22.*?\x22/g, '');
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

function textSource(text: string): CharacterSource {
  return { length: text.length, at: (index) => text.charCodeAt(index) };
}

/**
 * Whether SheetJS may read the file as SYLK. Delimited text can start with `ID` too, so the second
 * record decides; text that starts like SYLK there as well is taken for it.
 */
function maybeSylk(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, 'ID')) return false;
  let header = true;
  for (let start = 0; start < bytes.length;) {
    let end = start;
    while (end < bytes.length && bytes[end] !== LF && bytes[end] !== CR) end += 1;
    const record = bytes.subarray(start, end);
    start = end + 1;
    // An escaped character can become a separator.
    if (record.includes(ESCAPE)) return true;
    const separator = record.indexOf(SYLK_FIELD);
    const name = record.subarray(0, separator < 0 ? record.length : separator);
    const text = String.fromCharCode(...name.subarray(0, SNIFF_LENGTH)).trim();
    if (text === '' && name.length > SNIFF_LENGTH) return true;
    if (text === '' && separator < 0) continue;
    if (!SYLK_RECORDS.has(text)) return false;
    if (!header) return true;
    header = false;
  }
  return true;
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
    return textSource(text);
  }
  const first = bytes[0]!;
  if (
    first === 0xff
    || (first === 0xef && bytes[3] === TAG_OPEN)
    || (DBASE_VERSIONS.includes(first) && (first > 0x7f || (bytes[2]! <= 12 && bytes[3]! <= 31)))
    || startsWith(bytes, SOCIAL_CALC)
    || maybeSylk(bytes)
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
  countDelimitedText(source, maxRows, maxCells);
  return true;
}

/** The same count for the text of a markup file that SheetJS reads as delimited text. */
export function admitTextBehindMarkup(text: string, maxRows: number, maxCells: number): void {
  countDelimitedText(textSource(text), maxRows, maxCells);
}

function countDelimitedText(source: CharacterSource, maxRows: number, maxCells: number): void {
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
}
