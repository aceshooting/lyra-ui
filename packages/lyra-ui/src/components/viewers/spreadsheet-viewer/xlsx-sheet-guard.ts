import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { createXmlComplexityInspectorFactory } from '../../../internal/zip-resource-guard.js';

/** What SheetJS returns when it reads an Office Open XML package without its worksheets. */
export interface SpreadsheetOverview {
  readonly SheetNames?: unknown;
  readonly Workbook?: { readonly Sheets?: readonly { readonly id?: string; readonly strRelID?: string }[] };
  readonly Directory?: { readonly workbooks?: readonly string[]; readonly people?: readonly string[] };
  readonly files?: Readonly<Record<string, { readonly content?: ArrayLike<number> }>>;
}

/** Power Pivot models (UTF-16 inside) and printer settings, which Excel writes beside the XML parts. */
export const BINARY_PACKAGE_PART = /^\/?xl[\\/](?:model|printersettings)[\\/][^\\/]+$/i;

/** The attributes of a tag under the names SheetJS gives them: no prefix, nothing from an underscore on. */
export function readAttributes(tag: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [pair] of tag.matchAll(/\s[^"\s?>/]+\s*=\s*(?:"[^"]*"|'[^']*'|[^'">\s]+)/g)) {
    const equals = pair.indexOf('=');
    const name = pair.slice(1, equals).trim();
    const value = pair.slice(equals + 1).replace(/^ +/, '');
    const colon = name.indexOf(':');
    const key = colon < 0 ? name.replace(/(?!^)_[^]*/, '') : (name.startsWith('xmlns:') ? 'xmlns' : '') + name.slice(colon + 1);
    if (colon >= 0 && attributes.get(key) && name.slice(0, colon).endsWith('ext')) continue;
    attributes.set(key, /^["']/.test(value) ? value.slice(1, -1) : value);
  }
  return attributes;
}

/** The tags of a part as SheetJS finds them, in a text of one character for each byte. */
function tagsOf(content: ArrayLike<number>, pattern: RegExp): string[] {
  const bytes = Uint8Array.from(content);
  // SheetJS decodes such a part, whatever its name is, and no spreadsheet program writes one here.
  // Where there is a `Buffer`, it looks for the second mark one byte later.
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[1] === 0xfe && bytes[2] === 0xff)) throw new Error('The spreadsheet uses an unsupported encoding.');
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return text.match(pattern) ?? [];
}

const TAG = /<[/?]?[a-zA-Z0-9:_-]+(?:\s+[^"\s?<>/]+\s*=\s*(?:"[^"]*"|'[^']*'|[^'"<>\s=]+))*\s*[/?]?>/g;

/** The attributes of the tags that `start` matches. */
export function readTags(content: ArrayLike<number>, start: RegExp): Map<string, string>[] {
  return tagsOf(content, TAG).filter((tag) => start.test(tag)).map(readAttributes);
}

/** The one spelling under which SheetJS finds a part: in lower case, with slashes. */
export function partKey(name: string): string {
  return name.toLowerCase().replace(/\\/g, '/');
}

const readRelationships = (content: ArrayLike<number> | undefined): Map<string, string>[] =>
  content ? readTags(content, /^<Relationship[ \r\n]/) : [];

const REFERENCES: Readonly<Record<string, string>> = { '&quot;': '"', '&apos;': "'", '&gt;': '>', '&lt;': '<', '&amp;': '&' };

/** The references in a text, decoded as SheetJS does it. */
function decodeReferences(text: string): string {
  const start = text.indexOf('<![CDATA[');
  if (start >= 0) {
    const end = text.indexOf(']]>', start);
    if (end < 0) throw new Error('The spreadsheet uses an unsupported part name.');
    return decodeReferences(text.slice(0, start)) + text.slice(start + 9, end) + decodeReferences(text.slice(end + 3));
  }
  return text
    .replace(/&(?:quot|apos|gt|lt|amp|#x?([\da-f]+));/gi, (reference, digits: string) =>
      REFERENCES[reference] ?? String.fromCharCode(Number.parseInt(digits, reference.includes('x') ? 16 : 10)))
    .replace(/_x([\da-f]{4})_/gi, (_reference, digits: string) => String.fromCharCode(Number.parseInt(digits, 16)));
}

/** The part that a relationship of `source` names. */
function relatedPart(relationship: Map<string, string>, source: string): string {
  const target = decodeReferences(relationship.get('Target') ?? 'undefined');
  if (target.startsWith('/')) return partKey(target.slice(1));
  const path = source.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') path.pop();
    else if (step !== '.') path.push(step);
  }
  return partKey(path.join('/'));
}

/** Excel shows one note and some hundred replies at a cell. */
const MAX_COMMENTS_PER_CELL = 1_000;
/** SheetJS looks for the author of each threaded comment from the start of the list of persons. */
const MAX_AUTHOR_LOOKUPS = 10_000_000;

/** The row and column of a cell reference, in which SheetJS reads only digits and capital letters. */
function cellKey(reference: string): string {
  let row = 0;
  let column = 0;
  for (const character of reference) {
    if (/[0-9]/.test(character)) row = row * 10 + Number(character);
    else if (/[A-Z]/.test(character)) column = column * 26 + character.charCodeAt(0) - 64;
  }
  return `${row},${column}`;
}

const referencesOf = (tag: string): string[] =>
  [...readAttributes(tag)].filter(([name]) => name.toLowerCase() === 'ref').map(([, value]) => cellKey(value));

/** The cells of the threaded comments in a part. SheetJS adds a comment at each closing tag. */
function threadedReferences(content: ArrayLike<number>): string[] {
  let current: string[] = [];
  return tagsOf(content, TAG).flatMap((tag) => {
    if (/^<(?:\w+:)?threadedComment[ \r\n]/.test(tag)) current = referencesOf(tag);
    return /^<\/(?:\w+:)?threadedComment/.test(tag) ? current : [];
  });
}

/** The cells of the comments in a binary part, whose records have a type, a size and their data. */
function binaryReferences(content: ArrayLike<number>): string[] {
  const references: string[] = [];
  let current = '';
  let at = 0;
  const readNumber = (maxBytes: number): number => {
    let value = 0;
    for (let index = 0; index < maxBytes; index++) {
      const byte = content[at++] ?? 0;
      value += (byte & 0x7f) << (7 * index);
      if (byte < 0x80) break;
    }
    return value;
  };
  const readUint32 = (offset: number): number => [3, 2, 1, 0].reduce((value, index) => value * 256 + (content[offset + index] ?? 0), 0);
  while (at < content.length) {
    const type = readNumber(2);
    const size = readNumber(4);
    // The author (4 bytes) comes before the first row, the last row and the first column.
    if (type === 0x27b) current = `${readUint32(at + 4) + 1},${readUint32(at + 12) + 1}`;
    else if (type === 0x27c) references.push(current);
    at += size;
  }
  return references;
}

interface SheetPartLimits { readonly sheets: number; readonly nodes: number; readonly bytes: number }

/**
 * Checks what the sheets refer to before they are read. SheetJS reads a part again for every
 * reference, while admission counted it once. So each worksheet may be listed only once, and the
 * comments, drawings and charts of the sheets count once for each reference. It also walks through
 * all comments of a cell for each further one.
 */
export function assertSheetPartsWithinLimits(book: SpreadsheetOverview, limits: SheetPartLimits): void {
  if (Array.isArray(book.SheetNames) && book.SheetNames.length > limits.sheets) {
    throw new LyraResourceLimitError('The spreadsheet contains too many sheets.');
  }
  const sheets = (book.Workbook?.Sheets ?? []).map(({ id, strRelID }) => String(id || strRelID));
  const parts = new Map<string, ArrayLike<number> | undefined>();
  for (const [name, { content }] of Object.entries(book.files ?? {})) {
    // SheetJS finds a part whose name has only slashes or only backslashes.
    if (!(name.includes('/') && name.includes('\\')) && !parts.has(partKey(name))) parts.set(partKey(name), content);
  }
  const workbook = book.Directory?.workbooks?.[0];
  if (!workbook) return;
  const [, folder, file] = /^\/?(.*\/)?([^/]*)$/.exec(workbook)!;
  const extension = workbook.endsWith('bin') ? 'bin' : 'xml';
  let list = partKey(`${folder ?? ''}_rels/${file}.rels`);
  if (!parts.has(list)) list = `xl/_rels/workbook.${extension}.rels`;
  const base = list.replace(/_rels\/[^]*$/, '');
  const relationships = new Map(readRelationships(parts.get(list)).map((entry) => [entry.get('Id') ?? 'undefined', entry]));
  // When one is missing, SheetJS takes sheet1, sheet2 and so on, each once.
  const listed = sheets.every((id) => relationships.has(id));
  const offset = parts.has('xl/worksheets/sheet.xml') ? 0 : 1;
  const paths = sheets.map((id, index) => {
    if (!listed) return `xl/worksheets/sheet${index + offset || ''}.${extension}`;
    const target = relationships.get(id)!.get('Target') ?? 'undefined';
    // SheetJS decodes references in a target, which the name of a worksheet never needs.
    if (/[^ -~]|[&<]|_x[\da-f]{4}_/i.test(target)) throw new Error('The spreadsheet uses an unsupported part name.');
    // The places where SheetJS looks for a part, in its order.
    const places = [`xl/${target.replace(/\/?xl\//, '')}`, target, `${base}${target}`].map(partKey);
    return places.find((place) => parts.has(place)) ?? places[2]!;
  });
  if (new Set(paths).size < paths.length) throw new Error('The spreadsheet lists a worksheet more than once.');

  const countNodes = createXmlComplexityInspectorFactory({
    includeEntry: () => true, isBinaryEntry: (name) => BINARY_PACKAGE_PART.test(name), maxNodes: limits.nodes,
  });
  let bytes = 0;
  const count = (part: string): void => {
    const content = parts.get(part);
    if (!content) return;
    bytes += content.length;
    if (bytes > limits.bytes) throw new LyraResourceLimitError('The sheets of the spreadsheet refer to too much data.');
    countNodes({ name: part, compressedBytes: content.length, uncompressedBytes: content.length })!.write(Uint8Array.from(content));
  };
  const people = parts.get(partKey((book.Directory?.people?.[0] ?? '').replace(/^\//, '')));
  const persons = people ? readTags(people, /^<(?:\w+:)?person[ \r\n]/).length : 0;
  let threaded = 0;
  const pictures = new Set<string>();
  const listOf = (part: string): string => part.replace(/([^/]*)$/, '_rels/$1.rels');
  for (const [index, sheet] of paths.entries()) {
    const isChart = listed && relationships.get(sheets[index]!)!.get('Type')?.endsWith('/chartsheet');
    const comments = new Map<string, number>();
    const countComments = (references: readonly string[]): void => {
      for (const reference of references) {
        const total = (comments.get(reference) ?? 0) + 1;
        if (total > MAX_COMMENTS_PER_CELL) throw new LyraResourceLimitError('A cell of the spreadsheet has too many comments.');
        comments.set(reference, total);
      }
    };
    let drawing: string | undefined;
    /** The relationship whose part SheetJS reads as the drawing of the sheet, whatever type it has; the one
     *  without an id, or with the id `undefined`, when the sheet names none. */
    const drawingId = (): string => drawing ??= /"(.*?)"/.exec(tagsOf(parts.get(sheet) ?? [], /legacyDrawing r:id=".*?"/)[0] ?? '"undefined"')![1]!;
    // SheetJS takes a sheet outside of any folder as its own list.
    for (const relationship of readRelationships(parts.get(sheet.includes('/') ? listOf(sheet) : sheet))) {
      const part = relatedPart(relationship, sheet);
      const type = relationship.get('Type') ?? '';
      // It reads no pictures, so one behind many sheets counts once.
      if (type.endsWith('/image') && !isChart && !sheet.endsWith('.bin')) {
        if (pictures.has(part) && drawingId() !== (relationship.get('Id') ?? 'undefined')) continue;
        pictures.add(part);
      }
      count(part);
      const content = parts.get(part);
      if (content && type.endsWith('/comments')) {
        countComments(tagsOf(content, /<(?:\w+:)?comment[^<>]*>/g).flatMap(referencesOf));
        if (part.endsWith('.bin')) countComments(binaryReferences(content));
      } else if (content && type.endsWith('/threadedComment')) {
        const references = threadedReferences(content);
        countComments(references);
        threaded += references.length;
        if (threaded * persons > MAX_AUTHOR_LOOKUPS) throw new LyraResourceLimitError('The spreadsheet has too many comments and persons.');
      }
      if (!isChart) continue;
      count(listOf(part));
      for (const inner of readRelationships(parts.get(listOf(part)))) {
        const chart = relatedPart(inner, part);
        count(chart);
        count(listOf(chart));
      }
    }
  }
}
