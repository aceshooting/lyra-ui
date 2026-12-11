import { getNumberFormat } from './intl-cache.js';

/**
 * Guard every common ASCII and fullwidth formula sigil. Spreadsheet engines vary in whether
 * leading '-' is interpreted as a formula, leading whitespace is stripped before the cell is
 * parsed, and fullwidth variants can be normalized during import, so treating all of them as text
 * is the fail-closed export contract.
 *
 * Exported (but deliberately not re-exported from the package root) so every delimited-text writer
 * in the library shares ONE definition of "unsafe leading character". `<lr-data-grid>` cannot call
 * `escapeCsvField()` itself -- it supports a caller-chosen delimiter and deliberately never
 * text-prefixes a real numeric cell -- but it must not carry a second, drifting copy of this set
 * either, which is exactly how it ended up guarding only the four bare ASCII sigils.
 */
export const UNSAFE_LEADING = /^[\s=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u;
const NEEDS_QUOTING = /["\r\n]/;

/** Escapes a CSV field: quotes as needed, guards against formula injection. */
export function escapeCsvField(value: unknown): string {
  return escapeDelimitedField(value);
}

/** Decimal mark of the finite numbers written into delimited text. */
export type LyraCsvDecimal = '.' | ',';

/** A requested decimal mark: `'auto'` uses the effective locale's (see {@link localeDecimalMark}). */
export type LyraCsvDecimalOption = LyraCsvDecimal | 'auto';

/**
 * Writes a finite number for a spreadsheet cell: JavaScript's shortest round-trip text (no digit
 * grouping, ASCII digits and sign, exponent form for very large or small magnitudes such as
 * `1e+21` or `1.5e-7`), with `decimal` as the decimal mark (`1234,5`, `1,5e-7`). Comma-decimal
 * spreadsheet locales read the comma form as a number and the point form as text or a date.
 */
export function formatCsvNumber(value: number, decimal: LyraCsvDecimal = '.'): string {
  const text = String(value);
  return decimal === ',' ? text.replace('.', ',') : text;
}

/** The decimal mark `locale` writes: `','` when its decimal separator is a comma, else `'.'`. */
export function localeDecimalMark(locale: string): LyraCsvDecimal {
  try {
    const decimal = getNumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal');
    return decimal?.value === ',' ? ',' : '.';
  } catch {
    return '.';
  }
}

export interface LyraDelimitedFieldOptions {
  /** Field separator; an empty string falls back to `,`. Defaults to `,`. */
  readonly delimiter?: string;
  /** Text-prefixes a caller string whose first character is a formula sigil. Defaults to `true`. */
  readonly escapeFormulas?: boolean;
  /** Decimal mark of a finite number; defaults to `'.'`. Caller strings are never rewritten. */
  readonly decimal?: LyraCsvDecimal | undefined;
}

/** {@link escapeCsvField} for any delimiter and formula policy: quotes a field containing the
 *  delimiter, a quote or a line break, and keeps a finite number an unguarded numeric cell. */
export function escapeDelimitedField(value: unknown, options: LyraDelimitedFieldOptions = {}): string {
  // Keep real finite numbers as numeric spreadsheet cells. Formula guarding applies to caller
  // strings, where a leading minus is data rather than trusted numeric type information.
  const delimiter = options.delimiter || ',';
  if (typeof value === 'number' && Number.isFinite(value)) {
    const text = formatCsvNumber(value, options.decimal);
    // A delimiter that can occur in a number (`.`, `-`, a digit) would otherwise split the cell.
    return text.includes(delimiter) ? `"${text}"` : text;
  }
  let s = value == null ? '' : String(value);
  if (options.escapeFormulas !== false && UNSAFE_LEADING.test(s)) s = `'${s}`;
  if (NEEDS_QUOTING.test(s) || s.includes(delimiter)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export interface LyraCsvColumn {
  readonly key: string;
  readonly label: string;
}

/** The UTF-8 byte-order mark (U+FEFF), spelled via `fromCharCode` rather than a source literal so
 *  no invisible character sits in this file. */
const UTF8_BOM = String.fromCharCode(0xfeff);

export interface LyraBuildCsvOptions {
  /** Prepends a UTF-8 byte-order mark (U+FEFF) ahead of the header row. Excel on Windows
   *  ignores a downloaded file's MIME charset and decodes a BOM-less CSV with the system ANSI
   *  code page, so accented, Arabic, CJK, and typographic characters render as mojibake; the BOM
   *  makes Excel detect UTF-8 and decode correctly. Google Sheets, LibreOffice, and Numbers
   *  already sniff UTF-8 correctly with or without it. Defaults to `false` (no BOM is written). Never apply this to JSON -- RFC 8259 forbids a BOM there. */
  readonly bom?: boolean | undefined;
  /** Field separator; an empty string falls back to `,`. Defaults to `,`. */
  readonly delimiter?: string | undefined;
  /** Decimal mark of finite numbers: `'.'` (default) or `','` (no digit grouping). A comma decimal
   *  under a comma delimiter is quoted, so the cell is never split. */
  readonly decimal?: LyraCsvDecimal | undefined;
  /** Row terminator. Defaults to CRLF (`\r\n`). */
  readonly lineEnding?: string | undefined;
}

/** A row's value for `key`, own or a class getter's, but never an inherited method or prototype
 *  link (`constructor`, `toString`, `__proto__`) that a row merely lacks as data. */
function rowValue(row: Readonly<Record<string, unknown>>, key: string): unknown {
  const value = row[key];
  if (value === undefined || Object.hasOwn(row, key)) return value;
  return typeof value === 'function' || key === '__proto__' ? undefined : value;
}

/** Builds a CRLF-joined CSV string with a header row, optionally prefixed with a UTF-8
 *  byte-order mark (see `LyraBuildCsvOptions.bom`). */
export function buildCsv(
  rows: readonly Readonly<Record<string, unknown>>[],
  columns: readonly LyraCsvColumn[],
  options?: LyraBuildCsvOptions,
): string {
  const delimiter = options?.delimiter || ',';
  const lineEnding = options?.lineEnding || '\r\n';
  const decimal = options?.decimal;
  const field = (value: unknown): string => escapeDelimitedField(value, { delimiter, decimal });
  const header = columns.map((c) => field(c.label)).join(delimiter);
  const body = rows.map((row) => columns.map((c) => field(rowValue(row, c.key))).join(delimiter));
  const csv = [header, ...body].join(lineEnding);
  return options?.bom ? UTF8_BOM + csv : csv;
}

/** Triggers a browser download of `content` as `filename` in `ownerDocument`'s realm. */
export function downloadBlob(
  content: string | ArrayBuffer,
  filename: string,
  mime: string,
  ownerDocument: Document = document,
): void {
  const view = ownerDocument.defaultView;
  if (!view) throw new Error('Cannot start a download without a browsing context.');
  const blob = new view.Blob([content], { type: mime });
  const url = view.URL.createObjectURL(blob);
  const a = ownerDocument.createElement('a');
  a.href = url;
  a.download = filename;
  try {
    a.click();
  } finally {
    // Deferred revoke: Safari can cancel the download if the URL is revoked immediately.
    view.setTimeout(() => view.URL.revokeObjectURL(url), 5000);
  }
}

/** Delimiter, decimal mark and row terminator of a component's `exportData('csv', options)` text. */
export interface LyraCsvTextOptions {
  /** Field separator; an empty string falls back to `,`. Defaults to `,`. `'auto'` picks `';'` when
   *  the component's effective locale writes a decimal comma, else `','`. A field containing the
   *  separator, a quote or a line break is quoted. */
  readonly delimiter?: string | undefined;
  /** Decimal mark of finite numbers: `'.'`, `','` or `'auto'` (the effective locale's). Defaults to
   *  `'auto'` when `delimiter` is `'auto'`, else `'.'`. Numbers are never digit-grouped; a comma
   *  decimal under a comma delimiter is quoted. Formatter-supplied text is written as given. */
  readonly decimal?: LyraCsvDecimalOption | undefined;
  /** Row terminator; an empty string falls back to CRLF. Defaults to CRLF (`\r\n`). */
  readonly lineEnding?: string | undefined;
}

/** {@link LyraCsvTextOptions} with every `'auto'` resolved against a locale. */
export interface LyraResolvedCsvTextOptions {
  readonly delimiter: string;
  readonly decimal: LyraCsvDecimal;
  readonly lineEnding: string;
}

/** Resolves `'auto'` delimiter and decimal settings against `locale`, applying the defaults. An
 *  unknown decimal value behaves as `'.'`. */
export function resolveCsvTextOptions(options: LyraCsvTextOptions, locale: string): LyraResolvedCsvTextOptions {
  const autoDelimiter = options.delimiter === 'auto';
  const requested = options.decimal ?? (autoDelimiter ? 'auto' : '.');
  const localeMark = autoDelimiter || requested === 'auto' ? localeDecimalMark(locale) : '.';
  return {
    delimiter: autoDelimiter ? (localeMark === ',' ? ';' : ',') : options.delimiter || ',',
    decimal: requested === 'auto' ? localeMark : requested === ',' ? ',' : '.',
    lineEnding: options.lineEnding || '\r\n',
  };
}

/** Joins already-raw values into one escaped CSV row (no trailing line break), separated by
 *  `options.delimiter` (default `,`) with finite numbers using `options.decimal` (default `.`).
 *  Takes resolved options, so a component resolves `'auto'` first ({@link resolveCsvTextOptions}). */
export function csvRow(values: readonly unknown[], options: Partial<LyraResolvedCsvTextOptions> = {}): string {
  const delimiter = options.delimiter || ',';
  return values.map((value) => escapeDelimitedField(value, { delimiter, decimal: options.decimal })).join(delimiter);
}

/** Joins CSV rows with `options.lineEnding` (default CRLF). */
export function csvLines(rows: readonly string[], options: Partial<LyraResolvedCsvTextOptions> = {}): string {
  return rows.join(options.lineEnding || '\r\n');
}
