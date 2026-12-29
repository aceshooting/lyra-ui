import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

/** What SheetJS returns when it reads an Office Open XML package without its worksheets. */
export interface SpreadsheetOverview {
  readonly SheetNames?: unknown;
  readonly Workbook?: { readonly Sheets?: readonly { readonly id?: string; readonly strRelID?: string }[] };
  readonly Directory?: { readonly workbooks?: readonly string[] };
  readonly files?: Readonly<Record<string, { readonly content?: ArrayLike<number> }>>;
}

/**
 * Checks the sheet list before the worksheets are read. SheetJS reads a worksheet again for every
 * sheet that refers to it, while admission counted its rows and cells once, so each one may be
 * listed only once.
 */
export function assertDistinctWorksheets(book: SpreadsheetOverview, maxSheets: number): void {
  if (Array.isArray(book.SheetNames) && book.SheetNames.length > maxSheets) {
    throw new LyraResourceLimitError('The spreadsheet contains too many sheets.');
  }
  const refuseRepeats = (keys: readonly string[]): void => {
    if (new Set(keys).size < keys.length) throw new Error('The spreadsheet lists a worksheet more than once.');
  };
  refuseRepeats((book.Workbook?.Sheets ?? []).map(({ id, strRelID }) => id || strRelID || '').filter(Boolean));

  const partKey = (name: string): string => name.toLowerCase().replace(/\\/g, '/');
  const parts = new Map(Object.entries(book.files ?? {}).map(([name, part]) => [partKey(name), part]));
  const workbook = book.Directory?.workbooks?.[0];
  if (!workbook) return;
  const [, folder, file] = /^\/?(.*\/)?([^/]*)$/.exec(workbook)!;
  const relationships = parts.get(partKey(`${folder ?? ''}_rels/${file}.rels`))
    ?? parts.get(`xl/_rels/workbook.${workbook.endsWith('bin') ? 'bin' : 'xml'}.rels`);
  // Without relationships SheetJS takes sheet1, sheet2 and so on, each once.
  if (!relationships?.content) return;
  const text = new TextDecoder().decode(Uint8Array.from(relationships.content));
  refuseRepeats([...text.matchAll(/\bTarget\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/g)].map((match) => {
    const target = match[1] ?? match[2] ?? match[3]!;
    if (/&|_x[\da-f]{4}_/i.test(target)) throw new Error('The spreadsheet uses an unsupported part name.');
    // The places where SheetJS looks for a part, in its order.
    return [`xl/${target.replace(/\/?xl\//, '')}`, target, `${folder ?? ''}${target}`].map(partKey).find((name) => parts.has(name)) ?? target;
  }));
}
