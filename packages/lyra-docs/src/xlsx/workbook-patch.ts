import { CONTENT_TYPES_PART, relationshipsPart, type XlsxPackage } from './package-reader.js';
import { writePackage } from './package-writer.js';
import { XLSX_LIMITS } from './limits.js';
import { findCell, type StoredValue } from './sheet-cells.js';
import { applySplices, patchSheet, rewriteTag, type CellWrite, type Splice } from './sheet-patch.js';
import { scanSheet, SHEET_NS, type CellRecord } from './sheet-scanner.js';
import type { WorkbookModel } from './workbook-reader.js';
import { attribute, checkpoint, encodeXml, refuse, scanXml, XlsxRefusal, type Cancellation, type XmlHandlers } from './xml-scan.js';

/** A cell that differs from the file. `dated` asks for a date format that its style does not have. */
export interface PendingWrite { readonly row: number; readonly column: number; readonly value: StoredValue; readonly style: number; readonly dated: boolean }
export interface PendingChanges {
  /** For each worksheet, in any order. */
  readonly writes: readonly (readonly PendingWrite[])[];
  readonly stale: readonly (readonly CellRecord[])[];
}
/** The most cell formats a workbook can have. */
const maxStyles = 65_490;
const shortDate = '14';

/** Builds the changed package from the original one. Only parts that have to change are read and written. */
export async function saveWorkbook(model: WorkbookModel, { writes, stale }: PendingChanges, cancellation?: Cancellation): Promise<Uint8Array> {
  const { source } = model, changed = new Map<string, Uint8Array>(), removed = new Set<string>();
  const dated = new Map<number, number>();
  for (const write of writes.flat()) if (write.dated && !dated.has(write.style)) dated.set(write.style, model.styles.length + dated.size);
  for (const [index, sheet] of model.sheets.entries()) {
    if (!writes[index]!.length && !stale[index]!.length) continue;
    const { text, mark } = await source.readXml(sheet.part, cancellation);
    const own: CellWrite[] = writes[index]!.map(write => ({ ...write, style: write.dated ? dated.get(write.style)! : write.style }))
      .sort((a, b) => a.row - b.row || a.column - b.column);
    const { text: patched, excerpt } = patchSheet(text, sheet, { writes: own, stale: stale[index]! });
    const { reason } = await readBack(scanSheet(excerpt, SHEET_NS, model.limits, { cells: 0, formulas: 0, regions: 0, regionEntries: 0 }, { nodes: XLSX_LIMITS.nodes }, cancellation));
    if (reason !== sheet.reason) refuse('save-failed');
    changed.set(sheet.part, encodeXml(patched, mark));
    await checkpoint(cancellation);
  }
  if (!changed.size) return source.bytes.slice();
  if (dated.size) await patchPart(source, model.stylesPart ?? refuse('unsupported'), changed, (text, cancel) => addDateStyles(text, [...dated.keys()], model.styles.length, cancel), cancellation);
  const formulasChanged = model.sheets.some((sheet, index) => writes[index]!.some(write => write.value.kind === 'formula' ||
    findCell(sheet.rowIndex.get(write.row), write.column)?.formula));
  if (formulasChanged) await dropCalculationChain(source, changed, removed, cancellation);
  if (model.formulas.length || formulasChanged) await patchPart(source, source.workbook, changed, calculateOnLoad, cancellation);
  return writePackage(source, changed, removed, cancellation);
}

/** Waits for a changed part to be read again. A part that the reader would refuse must not reach the file. */
async function readBack<T>(reading: Promise<T>): Promise<T> {
  try { return await reading; }
  catch (error) { throw error instanceof XlsxRefusal && error.code === 'invalid-document' ? new XlsxRefusal('save-failed') : error; }
}

type Edit = (text: string, cancellation?: Cancellation) => Promise<readonly Splice[]>;
async function patchPart(source: XlsxPackage, part: string, changed: Map<string, Uint8Array>, edit: Edit, cancellation?: Cancellation): Promise<void> {
  const { text, mark } = await source.readXml(part, cancellation), splices = await edit(text, cancellation);
  if (!splices.length) return;
  const patched = applySplices(text, splices);
  await readBack(scan(patched, {}, cancellation));
  changed.set(part, encodeXml(patched, mark));
}
const scan = (text: string, handlers: XmlHandlers, cancellation?: Cancellation): Promise<void> =>
  scanXml(text, { nodes: XLSX_LIMITS.nodes }, handlers, cancellation);

/** Asks the spreadsheet program to calculate every formula when it opens the file. */
async function calculateOnLoad(text: string, cancellation?: Cancellation): Promise<readonly Splice[]> {
  const before = new Set(['sheets', 'functionGroups', 'externalReferences', 'definedNames']);
  let existing: Splice | null = null, place = -1, prefix = '';
  await scan(text, {
    open(tag, depth, start, end) {
      if (depth === 1) prefix = tag.prefix ? `${tag.prefix}:` : '';
      else if (depth === 2 && tag.uri === SHEET_NS && tag.local === 'calcPr') existing = { start, end, text: rewriteTag(text.slice(start, end), [], { fullCalcOnLoad: '1' }) };
    },
    // The format fixes the order of these elements, and calcPr follows all of them.
    close(tag, depth, _, end) { if (depth === 2 && tag.uri === SHEET_NS && before.has(tag.local)) place = end; },
  }, cancellation);
  if (existing) return [existing];
  return place < 0 ? refuse('save-failed') : [{ start: place, end: place, text: `<${prefix}calcPr fullCalcOnLoad="1"/>` }];
}

/** Adds one copy of each given cell format, showing a short date. Existing formats keep their numbers. */
async function addDateStyles(text: string, bases: readonly number[], known: number, cancellation?: Cancellation): Promise<readonly Splice[]> {
  if (known + bases.length > maxStyles) refuse('resource-limit');
  let section = '', index = -1, start = 0, list: Splice | null = null, place = -1;
  const formats = new Map<number, string>(), wanted = new Set(bases);
  await scan(text, {
    open(tag, depth, at, end) {
      if (depth === 2) section = tag.uri === SHEET_NS ? tag.local : '';
      if (section !== 'cellXfs') return;
      if (depth === 2) list = { start: at, end, text: rewriteTag(text.slice(at, end), [], { count: String(known + bases.length) }) };
      else if (depth === 3 && tag.uri === SHEET_NS && tag.local === 'xf') { index++; start = at; }
    },
    close(tag, depth, at, end) {
      if (section !== 'cellXfs') return;
      if (depth === 2) { place = at; section = ''; }
      else if (depth === 3 && tag.uri === SHEET_NS && tag.local === 'xf' && wanted.has(index)) {
        const own = text.slice(start, end), tagEnd = tag.isSelfClosing ? own.length : openEnd(own);
        formats.set(index, rewriteTag(own.slice(0, tagEnd), [], { numFmtId: shortDate, applyNumberFormat: '1' }) + own.slice(tagEnd));
      }
    },
  }, cancellation);
  if (!list || index + 1 !== known) return refuse('save-failed');
  return [list, { start: place, end: place, text: bases.map(base => formats.get(base) ?? refuse('save-failed')).join('') }];
}
/** The end of the start tag an element begins with; a quoted value may contain `>`. */
const openEnd = (element: string): number => /^<(?:[^>\x22\x27]|\x22[^\x22]*\x22|\x27[^\x27]*\x27)*>/.exec(element)![0].length;

/** Removes the optional list of formula cells, which would name cells that no longer have a formula. */
async function dropCalculationChain(source: XlsxPackage, changed: Map<string, Uint8Array>, removed: Set<string>, cancellation?: Cancellation): Promise<void> {
  const chains = (await source.relationships(source.workbook, cancellation, { nodes: XLSX_LIMITS.nodes })).filter(relationship => relationship.kind === 'calcChain');
  if (!chains.length) return;
  const ids = new Set(chains.map(chain => chain.id)), parts = new Set(chains.flatMap(chain => chain.target === null ? [] : [chain.target]));
  for (const part of parts) removed.add(part);
  const names = new Set([...parts].map(part => `/${part.toLowerCase()}`));
  const drop = (matches: (id: string | undefined, part: string | undefined) => boolean): Edit => async (text, cancel) => {
    const splices: Splice[] = [];
    let start = -1;
    await scan(text, {
      open(tag, depth, at) { if (depth === 2 && matches(attribute(tag, 'Id'), attribute(tag, 'PartName')?.toLowerCase())) start = at; },
      close(_, depth, __, end) { if (depth === 2 && start >= 0) { splices.push({ start, end, text: '' }); start = -1; } },
    }, cancel);
    return splices;
  };
  await patchPart(source, source.find(relationshipsPart(source.workbook)) ?? refuse('save-failed'), changed, drop(id => id !== undefined && ids.has(id)), cancellation);
  await patchPart(source, CONTENT_TYPES_PART, changed, drop((_, part) => part !== undefined && names.has(part)), cancellation);
}
