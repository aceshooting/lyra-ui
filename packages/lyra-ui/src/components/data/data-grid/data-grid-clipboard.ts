import { escapeHtml } from '../../../internal/escape-html.js';

/** @internal At most this many characters of pasted text are read. */
const DATA_GRID_PASTE_TEXT_LIMIT = 1_000_000;
/** @internal At most this many pasted cells are read. */
export const DATA_GRID_PASTE_CELL_LIMIT = 100_000;

/**
 * Parses spreadsheet tab-separated text (the `text/plain` flavor Excel, Sheets and Numbers write):
 * rows end at CRLF or LF, fields split at tabs, and a field that starts with a double quote is quoted
 * -- it may then hold tabs and line breaks, and `""` is one literal quote. One trailing line break is
 * the clipboard's row terminator, not an empty row.
 * @internal
 */
export function parseTsv(text: string, maxCells = DATA_GRID_PASTE_CELL_LIMIT): string[][] {
  const source = text.length > DATA_GRID_PASTE_TEXT_LIMIT ? text.slice(0, DATA_GRID_PASTE_TEXT_LIMIT) : text;
  const rows: string[][] = [];
  if (source === '') return rows;
  let row: string[] = [];
  let cells = 0;
  let index = 0;
  const length = source.length;
  while (index <= length && cells < maxCells) {
    let field = '';
    if (source[index] === '"') {
      index += 1;
      while (index < length) {
        const char = source[index]!;
        if (char === '"') {
          if (source[index + 1] === '"') {
            field += '"';
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        field += char;
        index += 1;
      }
      // Text between a closing quote and the next separator stays part of the field, as Excel reads it.
      while (index < length && source[index] !== '\t' && source[index] !== '\n' && source[index] !== '\r') {
        field += source[index];
        index += 1;
      }
    } else {
      const start = index;
      while (index < length && source[index] !== '\t' && source[index] !== '\n' && source[index] !== '\r') index += 1;
      field = source.slice(start, index);
    }
    row.push(field);
    cells += 1;
    if (index >= length) {
      rows.push(row);
      break;
    }
    const separator = source[index];
    if (separator === '\t') {
      index += 1;
      continue;
    }
    index += separator === '\r' && source[index + 1] === '\n' ? 2 : 1;
    rows.push(row);
    row = [];
    if (index >= length) break;
  }
  // The cell cap can stop inside a row; keep the cells read so far.
  if (row.length > 0 && rows[rows.length - 1] !== row) rows.push(row);
  return rows;
}

const NEEDS_TSV_QUOTING = /[\t\r\n\x22]/;

/** Serializes a matrix as spreadsheet TSV; fields holding a tab, line break or quote are quoted. A last
 *  row that is one empty cell is quoted too, or its line break would read as the end of the row before. */
export function serializeTsv(rows: readonly (readonly string[])[]): string {
  return rows
    .map((row, index) => index === rows.length - 1 && row.length === 1 && row[0] === ''
      ? '""'
      : row.map((field) => (NEEDS_TSV_QUOTING.test(field) ? `"${field.replace(/"/g, '""')}"` : field)).join('\t'))
    .join('\r\n');
}

/** Serializes a matrix as the `text/html` table spreadsheets read on paste. */
export function serializeHtmlTable(rows: readonly (readonly string[])[]): string {
  const body = rows
    .map((row) => `<tr>${row.map((field) => `<td>${escapeHtml(field).replace(/\r?\n/g, '<br>')}</td>`).join('')}</tr>`)
    .join('');
  return `<table><tbody>${body}</tbody></table>`;
}

/**
 * Reads the first table of pasted HTML as a text matrix. The markup is parsed into an inert document
 * (no scripts run and no resources load) and only each cell's text is read.
 * @internal
 */
export function parseHtmlTable(html: string, owner: Document, maxCells = DATA_GRID_PASTE_CELL_LIMIT): string[][] {
  const view = owner.defaultView;
  if (!view || typeof view.DOMParser !== 'function') return [];
  const source = html.length > DATA_GRID_PASTE_TEXT_LIMIT ? html.slice(0, DATA_GRID_PASTE_TEXT_LIMIT) : html;
  let table: Element | null;
  try {
    table = new view.DOMParser().parseFromString(source, 'text/html').querySelector('table');
  } catch {
    return [];
  }
  if (!table) return [];
  const rows: string[][] = [];
  let cells = 0;
  for (const tr of Array.from(table.querySelectorAll('tr'))) {
    if (tr.closest('table') !== table) continue;
    const row: string[] = [];
    for (const cell of Array.from(tr.children)) {
      if (cell.localName !== 'td' && cell.localName !== 'th') continue;
      if (cells >= maxCells) break;
      for (const br of Array.from(cell.querySelectorAll('br'))) br.replaceWith('\n');
      // An element's textContent is never null.
      row.push(cell.textContent!);
      cells += 1;
    }
    rows.push(row);
    if (cells >= maxCells) break;
  }
  return rows;
}

/**
 * Reads clipboard content for a paste, or returns the exceeded limit. A part of it is never returned: the
 * cut could fall inside a cell, and the missing rows would go unnoticed.
 */
export function readPastedCells(text: string, html: string, owner: Document): string[][] | number {
  if ((text || html).length > DATA_GRID_PASTE_TEXT_LIMIT) return DATA_GRID_PASTE_TEXT_LIMIT;
  const maxCells = DATA_GRID_PASTE_CELL_LIMIT + 1;
  const matrix = text ? parseTsv(text, maxCells) : parseHtmlTable(html, owner, maxCells);
  return matrix.reduce((total, row) => total + row.length, 0) < maxCells ? matrix : DATA_GRID_PASTE_CELL_LIMIT;
}

const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

/** A shallow copy that keeps the prototype (arrays stay arrays). */
export function shallowCopy(value: object): Record<string, unknown> {
  if (Array.isArray(value)) return [...value] as unknown as Record<string, unknown>;
  return Object.assign(Object.create(Object.getPrototypeOf(value) as object | null) as object, value) as Record<
    string,
    unknown
  >;
}

/**
 * Writes `value` at a dot path without mutating `row`: every object on the path is copied with its
 * prototype, and missing intermediate objects are created. Returns `undefined` for a blank path or a
 * prototype-reaching segment.
 */
export function setPathValue<T>(row: T, path: string, value: unknown): T | undefined {
  const segments = path ? path.split('.') : [];
  if (segments.length === 0 || segments.some((segment) => segment === '' || FORBIDDEN_SEGMENTS.has(segment)))
    return undefined;
  if (typeof row !== 'object' || row === null) return undefined;
  const root = shallowCopy(row);
  let current = root;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const own = Object.prototype.hasOwnProperty.call(current, segment) ? current[segment] : undefined;
    const next = typeof own === 'object' && own !== null ? shallowCopy(own) : {};
    current[segment] = next;
    current = next;
  }
  current[segments[segments.length - 1]!] = value;
  return root as T;
}

/** A `Date` from any realm. */
export function isDateValue(value: unknown): value is Date {
  return Object.prototype.toString.call(value) === '[object Date]';
}
