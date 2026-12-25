import { strFromU8, unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';

/** One cell read without the code under test: raw attributes, formula and value text. */
export interface RawCell { readonly attributes: Readonly<Record<string, string>>; readonly formula: Readonly<{ attributes: Readonly<Record<string, string>>; text: string }> | null; readonly value: string | null }
export interface RawSheet {
  readonly cells: ReadonlyMap<string, RawCell>;
  /** Everything outside the cells, as a list of tags and texts in document order. */
  readonly rest: readonly string[];
}
export const partsOf = (bytes: Uint8Array): Record<string, Uint8Array> => unzipSync(bytes);
export const partText = (bytes: Uint8Array, name: string): string => strFromU8(partsOf(bytes)[name] ?? new Uint8Array());

/** Reads a worksheet with an ordinary parser, which also proves that the part is well formed. */
export function readSheet(xml: string): RawSheet {
  const cells = new Map<string, RawCell>(), rest: string[] = [], parser = new SaxesParser({ xmlns: true });
  let cell: { attributes: Record<string, string>; formula: { attributes: Record<string, string>; text: string } | null; value: string | null } | null = null, field = '';
  const plain = (tag: { attributes: Record<string, { value: string }> }) => Object.fromEntries(Object.entries(tag.attributes).map(([name, { value }]) => [name, value]));
  parser.on('error', error => { throw error; });
  parser.on('opentag', tag => {
    if (tag.local === 'c' && !cell) { cell = { attributes: plain(tag), formula: null, value: null }; return; }
    if (!cell) { rest.push(`${tag.local} ${JSON.stringify(plain(tag))}`); return; }
    if (tag.local === 'f') { cell.formula = { attributes: plain(tag), text: '' }; field = 'f'; }
    else if (tag.local === 'v' || tag.local === 't') { cell.value ??= ''; field = 'v'; }
  });
  parser.on('text', text => {
    if (!cell) { if (text.trim()) rest.push(text); }
    else if (field === 'f') cell.formula!.text += text;
    else if (field === 'v') cell.value += text;
  });
  parser.on('closetag', tag => {
    if (tag.local === 'f' || tag.local === 'v' || tag.local === 't') field = '';
    if (tag.local === 'c' && cell) { const name = cell.attributes['r'] ?? `#${cells.size}`; if (cells.has(name)) throw new Error('A cell is written twice'); cells.set(name, cell); cell = null; }
  });
  parser.write(xml).close();
  return { cells, rest };
}

/** The names of parts whose bytes differ, and of parts that were added or removed. */
export function changedParts(before: Uint8Array, after: Uint8Array): { changed: string[]; removed: string[]; added: string[] } {
  const a = partsOf(before), b = partsOf(after);
  return {
    changed: Object.keys(a).filter(name => b[name] && !Buffer.from(a[name]!).equals(Buffer.from(b[name]))).sort(),
    removed: Object.keys(a).filter(name => !b[name]).sort(), added: Object.keys(b).filter(name => !a[name]).sort(),
  };
}
/** The names of cells that differ in any attribute, formula or value between two versions of a part. */
export function changedCells(before: Uint8Array, after: Uint8Array, part = 'xl/worksheets/sheet1.xml'): string[] {
  const a = readSheet(partText(before, part)).cells, b = readSheet(partText(after, part)).cells;
  return [...new Set([...a.keys(), ...b.keys()])].filter(name => JSON.stringify(a.get(name)) !== JSON.stringify(b.get(name))).sort();
}
