/**
 * CSV serialization of exported tables: RFC 4180 records, spreadsheet formula neutralization,
 * spreadsheet-readable localized numbers and a size bound. Re-exported by `data-export.js`.
 */
import type { DataExportCell, DataExportTable } from './data-export-types.js';
import type { LyraGenDiagnostic, LyraGenResult } from './types.js';

export interface CsvOptions {
  /** Use this locale's decimal comma when it has one (no digit grouping); digits and sign are always ASCII, so spreadsheets read numbers as numbers. Default: plain `String(n)`. */
  readonly locale?: string;
  /** Prefix a UTF-8 byte order mark so spreadsheet applications detect the encoding. */
  readonly bom?: boolean;
  /** Field delimiter, one character other than quote, CR or LF. Default `,`. */
  readonly delimiter?: string;
  /** Upper bound on the produced string length. Default 5000000, at most 50000000. */
  readonly maxLength?: number;
}
export interface CsvBundleOptions extends CsvOptions {
  /** Write each table's non-empty `title` as a one-cell record above its header. Default `false`. */
  readonly titles?: boolean;
}
/** One table of a bundle; `title` is read only with `titles: true`. */
export type CsvBundleTable = Pick<DataExportTable, 'columns' | 'rows'> & { readonly title?: string };

/** A finite positive bound clamped to `hard`; anything else keeps the default. */
export const capOption = (value: unknown, fallback: number, hard: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.max(1, Math.min(hard, Math.floor(value))) : fallback;
export const exportFailure = <T>(code: string, message: string, path = ''): LyraGenResult<T> => ({ ok: false, diagnostics: [{ code, path, message, severity: 'error' } satisfies LyraGenDiagnostic] });

const DEFAULT_MAX_CSV = 5_000_000;
const HARD_MAX_CSV = 50_000_000;

/**
 * Formula triggers, also after leading blanks or NUL characters some spreadsheet importers skip, and
 * in their full-width forms.
 */
const FORMULA_START = /^[\s\0]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/u;
/** Neutralize spreadsheet formula injection: such text cells get a leading single quote. */
export function neutralizeCsvFormula(value: string): string { return FORMULA_START.test(value) ? `'${value}` : value; }

interface CsvWriter {
  /** False once the length bound is passed. */
  write(records: readonly (readonly DataExportCell[])[]): boolean;
  text(): string;
}

function csvWriter(options: CsvOptions): LyraGenResult<CsvWriter> {
  const delimiter = options.delimiter ?? ',';
  if (delimiter.length !== 1 || /["\r\n]/u.test(delimiter)) return exportFailure('csv.delimiter', 'The delimiter must be one character other than a quote or line break.');
  const maxLength = capOption(options.maxLength, DEFAULT_MAX_CSV, HARD_MAX_CSV);
  let numbers: ((value: number) => string) | undefined;
  if (options.locale !== undefined) {
    try {
      // Digits, sign and decimal mark stay spreadsheet-readable: Latin digits and an ASCII sign always,
      // the locale's decimal comma when it uses one, otherwise a point; direction marks never.
      const decimal = new Intl.NumberFormat(options.locale, { numberingSystem: 'latn' })
        .formatToParts(1.1)
        .find(part => part.type === 'decimal')?.value;
      const comma = decimal === ',';
      // Non-finite values keep their plain spelling, negative zero prints as zero, and finite values
      // keep JavaScript's shortest round-trip notation so very small or large numbers stay exact.
      numbers = value => {
        if (!Number.isFinite(value)) return String(value);
        if (value === 0) return '0';
        const raw = String(value);
        return comma ? raw.replace('.', ',') : raw;
      };
    } catch { return exportFailure('csv.locale', 'Invalid locale.'); }
  }
  const field = (value: DataExportCell): string => {
    if (value === null) return '';
    const raw = typeof value === 'number' ? (numbers ? numbers(value) : String(value)) : typeof value === 'boolean' ? String(value) : neutralizeCsvFormula(value.replace(/\0/gu, ''));
    return raw.includes(delimiter) || /["\r\n]/u.test(raw) ? `"${raw.replace(/"/gu, '""')}"` : raw;
  };
  const lines: string[] = [];
  let length = options.bom ? 1 : 0;
  const write = (records: readonly (readonly DataExportCell[])[]): boolean => {
    for (const record of records) {
      const line = record.map(value => field(value)).join(delimiter);
      length += line.length + 2;
      if (length > maxLength) return false;
      lines.push(line);
    }
    return true;
  };
  return { ok: true, value: { write, text: () => `${options.bom ? '\ufeff' : ''}${lines.join('\r\n')}\r\n` }, diagnostics: [] };
}

const tooLong = (): LyraGenResult<string> => exportFailure('csv.limit', 'The CSV exceeds the size limit.');

/** RFC 4180 CSV (CRLF records) of one exported table, with formula-injection protection on text cells. */
export function toCsv(table: Pick<DataExportTable, 'columns' | 'rows'>, options: CsvOptions = {}): LyraGenResult<string> {
  const writer = csvWriter(options);
  if (!writer.ok) return writer as LyraGenResult<never>;
  return writer.value.write([table.columns, ...table.rows]) ? { ok: true, value: writer.value.text(), diagnostics: [] } : tooLong();
}

/** Tables as one CSV, separated by an empty record, with `toCsv()` rules and one shared `maxLength`. */
export function toCsvBundle(tables: readonly CsvBundleTable[], options: CsvBundleOptions = {}): LyraGenResult<string> {
  const writer = csvWriter(options);
  if (!writer.ok) return writer as LyraGenResult<never>;
  for (const [index, table] of tables.entries()) {
    const head: (readonly DataExportCell[])[] = index > 0 ? [[]] : [];
    if (options.titles && table.title) head.push([table.title]);
    if (!writer.value.write([...head, table.columns, ...table.rows])) return tooLong();
  }
  return { ok: true, value: tables.length ? writer.value.text() : '', diagnostics: [] };
}
