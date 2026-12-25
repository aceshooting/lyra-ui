import { strToU8, zipSync } from 'fflate';
import { buildCfbf, encodeUtf16Le } from './cfbf-fixture.js';

/** Builders for small binary Office documents and drawings, laid out from the published formats. */

export function concat(...parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function numbers(size: 2 | 4, values: readonly number[]): Uint8Array {
  const out = new Uint8Array(values.length * size);
  const view = new DataView(out.buffer);
  values.forEach((value, index) => {
    if (size === 2) view.setUint16(index * 2, value & 0xffff, true);
    else view.setUint32(index * 4, value >>> 0, true);
  });
  return out;
}

export const words = (...values: number[]): Uint8Array => numbers(2, values);
export const longs = (...values: number[]): Uint8Array => numbers(4, values);
export const latin = (text: string): Uint8Array => Uint8Array.from(text, (character) => character.charCodeAt(0));

export function writeLong(target: Uint8Array | ArrayBuffer, offset: number, value: number): void {
  const bytes = target instanceof Uint8Array ? target : new Uint8Array(target);
  bytes.set(longs(value), offset);
}

export const TINY_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (character) => character.charCodeAt(0),
);

/** An Office record; containers pass version 15. */
export function record(type: number, data: Uint8Array | readonly number[], instance = 0, version = 0): Uint8Array {
  return concat(words(version | instance << 4, type), longs(data.length), data);
}

export const container = (type: number, ...parts: Uint8Array[]): Uint8Array => record(type, concat(...parts), 0, 0xf);

/** A picture-store entry with the PNG embedded in it. */
export function pictureEntry(png: Uint8Array = TINY_PNG): Uint8Array {
  const blip = record(0xf01e, concat(new Uint8Array(17), png), 0x6e0);
  return record(0xf007, concat(new Uint8Array(36), blip), 6, 2);
}

// -- Word ---------------------------------------------------------------------------------------

export interface DocParagraphSpec {
  /** Text with its closing mark. */
  text: string;
  style?: number;
  /** Paragraph property bytes. */
  properties?: readonly number[];
  /** Stores the property length as its odd-sized form, the usual one, instead of the padded one. */
  odd?: boolean;
}

export interface DocSpec {
  paragraphs: readonly DocParagraphSpec[];
  /** Character runs covering the text from its start. */
  runs?: readonly { length: number; properties: readonly number[] }[];
  data?: Uint8Array;
  wide?: boolean;
  /** Edits the finished streams before they are packed. */
  patch?: (document: Uint8Array, table: Uint8Array, clx: number) => void;
}

const DOC_TEXT = 1_024;

function formattingPage(positions: readonly number[], entries: readonly Uint8Array[], entryBytes: number): Uint8Array {
  const page = new Uint8Array(512);
  page.set(longs(...positions));
  let end = 510;
  entries.forEach((entry, index) => {
    if (entry.length === 0) return;
    end = (end - entry.length) & ~1;
    page.set(entry, end);
    page[positions.length * 4 + index * entryBytes] = end / 2;
  });
  page[511] = entries.length;
  return page;
}

export function buildDoc(spec: DocSpec): ArrayBuffer {
  const text = spec.paragraphs.map((paragraph) => paragraph.text).join('');
  const width = spec.wide ? 2 : 1;
  const encoded = spec.wide ? encodeUtf16Le(text) : latin(text);
  const paragraphPage = Math.ceil((DOC_TEXT + encoded.length) / 512);
  const document = new Uint8Array((paragraphPage + 2) * 512);
  document.set(encoded, DOC_TEXT);

  const ends: number[] = [DOC_TEXT];
  for (const paragraph of spec.paragraphs) ends.push(ends[ends.length - 1]! + paragraph.text.length * width);
  document.set(formattingPage(ends, spec.paragraphs.map(({ style = 0, properties = [], odd }) => {
    if (odd) return concat([(properties.length + 3) / 2], words(style), properties);
    const content = concat(words(style), properties, properties.length % 2 ? [0] : []);
    return concat([0, content.length / 2], content);
  }), 13), paragraphPage * 512);

  const runs = spec.runs ?? [];
  const boundaries: number[] = [DOC_TEXT];
  for (const run of runs) boundaries.push(boundaries[boundaries.length - 1]! + run.length * width);
  document.set(
    formattingPage(boundaries, runs.map(({ properties }) => concat([properties.length], properties)), 1),
    (paragraphPage + 1) * 512,
  );

  // Twelve styles: normal, nine headings, one based on the first heading, and a self-based one.
  const bases = [0xfff, ...Array.from({ length: 9 }, () => 0), 1, 11];
  const styles = concat(words(2, bases.length), ...bases.map((base) => words(4, 0, base << 4)));
  const paragraphPages = longs(DOC_TEXT, ends[ends.length - 1]!, paragraphPage);
  const characterPages = runs.length > 0
    ? longs(DOC_TEXT, boundaries[boundaries.length - 1]!, paragraphPage + 1)
    : longs(0);
  const clx = concat(
    [2], longs(16), longs(0, text.length),
    words(0), longs(spec.wide ? DOC_TEXT : (DOC_TEXT * 2 | 0x40000000)), words(0),
  );
  const table = concat(styles, characterPages, paragraphPages, clx);

  document.set(words(0xa5ec, 0xc1));
  document.set(words(0x0200), 0x0a);
  document.set(words(14), 32);
  document.set(words(22), 62);
  document.set(longs(text.length), 0x4c);
  document.set(words(93), 152);
  let offset = 0;
  for (const [index, part] of [[1, styles], [12, characterPages], [13, paragraphPages], [33, clx]] as const) {
    document.set(longs(offset, part.length), 154 + index * 8);
    offset += part.length;
  }
  spec.patch?.(document, table, offset - clx.length);
  return buildCfbf([
    { name: 'WordDocument', type: 2, data: document },
    { name: '1Table', type: 2, data: table },
    ...(spec.data ? [{ name: 'Data', type: 2 as const, data: spec.data }] : []),
  ]);
}

/** A data stream holding one inline picture at offset zero. */
export function docPicture(png?: Uint8Array, art = pictureEntry(png)): Uint8Array {
  const header = new Uint8Array(0x44);
  header.set(longs(header.length + art.length));
  header.set(words(header.length, 0x64), 4);
  return concat(header, art);
}

// -- PowerPoint ---------------------------------------------------------------------------------

export interface PptTextSpec {
  type: number;
  text: string;
  style?: Uint8Array;
}

export interface PptSlideSpec {
  outline?: readonly PptTextSpec[];
  /** Members of the slide's shape group. */
  shapes?: readonly Uint8Array[];
}

function pptText({ type, text, style }: PptTextSpec): Uint8Array {
  return concat(
    record(0x0f9f, longs(type)),
    record(0x0fa0, encodeUtf16Le(text)),
    style ? record(0x0fa1, style) : [],
  );
}

/** A top-level shape anchored in slide units. */
export function pptShape(
  box: readonly [left: number, top: number, right: number, bottom: number],
  content: { text?: PptTextSpec; outline?: number; picture?: number } = {},
): Uint8Array {
  const [left, top, right, bottom] = box;
  const parts = [record(0xf00a, longs(1, 0), 1, 2)];
  if (content.picture !== undefined) parts.push(record(0xf00b, concat(words(0x4104), longs(content.picture)), 1, 3));
  parts.push(record(0xf010, words(top, left, right, bottom)));
  if (content.text) parts.push(container(0xf00d, pptText(content.text)));
  if (content.outline !== undefined) parts.push(container(0xf00d, record(0x0f9e, longs(content.outline))));
  return container(0xf004, ...parts);
}

/** A group whose own coordinates run from 0 to `inner`, placed in `box`. */
export function pptGroup(box: readonly [number, number, number, number], inner: readonly [number, number], ...members: Uint8Array[]): Uint8Array {
  const [left, top, right, bottom] = box;
  return container(0xf003, container(
    0xf004,
    record(0xf009, longs(0, 0, ...inner), 0, 1),
    record(0xf00a, longs(2, 1), 0, 2),
    record(0xf010, words(top, left, right, bottom)),
  ), ...members);
}

export function pptChild(box: readonly [number, number, number, number], text: string): Uint8Array {
  return container(
    0xf004,
    record(0xf00a, longs(3, 2), 1, 2),
    record(0xf00f, longs(...box)),
    container(0xf00d, pptText({ type: 4, text })),
  );
}

export interface PptSpec {
  slides: readonly PptSlideSpec[];
  token?: number;
  pictures?: readonly Uint8Array[];
  /** The stream that entries without an embedded picture point into. */
  pictureStream?: Uint8Array;
  patch?: (document: Uint8Array, offsets: { edit: number; directory: number }) => void;
}

export function buildPpt(spec: PptSpec): ArrayBuffer {
  const list = spec.slides.flatMap((slide, index) => [
    record(0x03f3, longs(index + 2, 0, 0, 0, 0)),
    ...(slide.outline ?? []).map(pptText),
  ]);
  const parts = [container(
    0x03e8,
    record(0x03e9, concat(longs(5_760, 4_320), new Uint8Array(32)), 0, 1),
    container(0x040b, container(0xf000, container(0xf001, ...(spec.pictures ?? [])))),
    container(0x0ff0, ...list),
  )];
  for (const slide of spec.slides) {
    const root = container(0xf004, record(0xf009, longs(0, 0, 0, 0), 0, 1), record(0xf00a, longs(0, 5), 0, 2));
    parts.push(container(0x03ee, container(0x040c, container(0xf002, container(0xf003, root, ...(slide.shapes ?? []))))));
  }
  const offsets: number[] = [];
  let offset = 0;
  for (const part of parts) {
    offsets.push(offset);
    offset += part.length;
  }
  const directory = record(0x1772, longs(1 | parts.length << 20, ...offsets));
  const edit = record(0x0ff5, longs(0, 0, 0, offset, 1, 0, 0));
  const document = concat(...parts, directory, edit);
  const editOffset = offset + directory.length;
  spec.patch?.(document, { edit: editOffset, directory: offset });
  const user = record(0x0ff6, longs(20, spec.token ?? 0xe391c05f, editOffset, 0));
  return buildCfbf([
    { name: 'Current User', type: 2, data: user },
    { name: 'PowerPoint Document', type: 2, data: document },
    ...(spec.pictureStream ? [{ name: 'Pictures', type: 2 as const, data: spec.pictureStream }] : []),
  ], spec.pictureStream ? 4 : 3);
}

// -- Metafiles ----------------------------------------------------------------------------------

/** Padded, as the length of a record is a multiple of four. */
export const emfRecord = (type: number, data: Uint8Array | readonly number[] = []): Uint8Array => {
  const length = Math.ceil(data.length / 4) * 4;
  return concat(longs(type, 8 + length), data, new Uint8Array(length - data.length));
};

/** An enhanced metafile whose frame covers 100 by 50 device units. */
export function buildEmf(records: readonly Uint8Array[], options: { handles?: number; end?: boolean } = {}): Uint8Array {
  const header = concat(
    longs(1, 88), longs(0, 0, 99, 49), longs(0, 0, 10_000, 5_000), longs(0x464d4520, 0x10000, 0, records.length + 2),
    words(options.handles ?? 8, 0), longs(0, 0, 0), longs(1_000, 1_000, 1_000, 1_000),
  );
  return concat(header, ...records, options.end === false ? [] : emfRecord(14, longs(0, 0, 20)));
}

export function emfText(text: string, x: number, y: number): Uint8Array {
  const encoded = encodeUtf16Le(text.length % 2 ? `${text} ` : text);
  return emfRecord(84, concat(
    longs(0, 0, 0, 0), longs(1, 0, 0), longs(x, y, text.length, 76, 0), longs(0, 0, 0, 0), longs(0), encoded,
  ));
}

export const wmfRecord = (type: number, ...values: number[]): Uint8Array =>
  concat(longs(3 + values.length), words(type, ...values));

export function buildWmf(
  records: readonly Uint8Array[],
  options: { placeable?: boolean; objects?: number; end?: boolean } = {},
): Uint8Array {
  return concat(
    options.placeable === false ? [] : concat(longs(0x9ac6cdd7), words(0, 0, 0, 200, 100, 100, 0, 0, 0)),
    words(1, 9, 0x300), longs(0), words(options.objects ?? 8), longs(0), words(0),
    ...records,
    options.end === false ? [] : wmfRecord(0),
  );
}

// -- Visio --------------------------------------------------------------------------------------

const RELATIONSHIPS = 'http://schemas.microsoft.com/visio/2010/relationships';
const MAIN = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const relationships = (entries: readonly (readonly [id: string, kind: string, target: string])[]): string =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries
    .map(([id, kind, target]) => `<Relationship Id="${id}" Type="${RELATIONSHIPS}/${kind}" Target="${target}"/>`).join('')}</Relationships>`;

export const visioCells = (cells: Record<string, string | number>): string =>
  Object.entries(cells).map(([name, value]) => `<Cell N="${name}" V="${value}"/>`).join('');

export interface VsdxSpec {
  /** `<Shape>` markup per page, with page attributes. */
  pages: readonly { shapes: string; attributes?: string }[];
  masters?: readonly string[];
  styles?: string;
  parts?: Record<string, string>;
}

/** A drawing of 4 by 2 inch pages. */
export function buildVsdx(spec: VsdxSpec): ArrayBuffer {
  const masters = spec.masters ?? [];
  const files: Record<string, string> = {
    '_rels/.rels': relationships([['rId1', 'document', 'visio/document.xml']]),
    'visio/document.xml': `<VisioDocument ${MAIN}><StyleSheets>${spec.styles ?? ''}</StyleSheets></VisioDocument>`,
    'visio/_rels/document.xml.rels': relationships([['rId1', 'pages', 'pages/pages.xml'], ['rId2', 'masters', 'masters/masters.xml']]),
    'visio/pages/pages.xml': `<Pages ${MAIN}>${spec.pages.map(({ attributes = '' }, index) =>
      `<Page ID="${index}" ${attributes}><PageSheet>${visioCells({ PageWidth: 4, PageHeight: 2 })}</PageSheet><Rel r:id="rId${index + 1}"/></Page>`).join('')}</Pages>`,
    'visio/pages/_rels/pages.xml.rels': relationships(spec.pages.map((_page, index) => [`rId${index + 1}`, 'page', `page${index + 1}.xml`])),
    'visio/masters/masters.xml': `<Masters ${MAIN}>${masters.map((_master, index) => `<Master ID="${index}"><Rel r:id="rId${index + 1}"/></Master>`).join('')}</Masters>`,
    'visio/masters/_rels/masters.xml.rels': relationships(masters.map((_master, index) => [`rId${index + 1}`, 'master', `master${index + 1}.xml`])),
  };
  spec.pages.forEach(({ shapes }, index) => {
    files[`visio/pages/page${index + 1}.xml`] = `<PageContents ${MAIN}><Shapes>${shapes}</Shapes></PageContents>`;
  });
  masters.forEach((shapes, index) => {
    files[`visio/masters/master${index + 1}.xml`] = `<MasterContents ${MAIN}><Shapes>${shapes}</Shapes></MasterContents>`;
  });
  Object.assign(files, spec.parts);
  const archive = zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)])));
  return archive.slice().buffer;
}

// -- Hostile input ------------------------------------------------------------------------------

/** Copies `source` with bytes overwritten and an optional cut, from plain generated numbers. */
export function damage(source: Uint8Array, edits: readonly (readonly [position: number, value: number])[], keep = 1): Uint8Array {
  const copy = source.slice(0, Math.ceil(source.length * keep));
  for (const [position, value] of edits) if (copy.length > 0) copy[Math.floor(position * copy.length) % copy.length] = value;
  return copy;
}

/** The error names a damaged document may end in; anything else is a defect of the reader. */
export function failureOf(read: () => unknown): string | null {
  try {
    read();
    return null;
  } catch (error) {
    return error instanceof Error ? error.name : 'unknown';
  }
}
