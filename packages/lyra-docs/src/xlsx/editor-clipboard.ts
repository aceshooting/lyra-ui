import { XLSX_LIMITS } from './limits.js';
import type { XlsxCell, XlsxCellValue } from './types.js';

const maxClipboardChars = XLSX_LIMITS.bytes;
/** Same set as the CSV exports of the component library: whatever a spreadsheet may read as the start of a formula. */
const readsAsFormula = /^[\s\u0000=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u;
const escapeCellText = (text: string): string => text.startsWith('\'') || readsAsFormula.test(text) ? `'${text}` : text;
const needsTsvQuoting = /[\t\r\n\x22]/;

export interface ParsedMatrix {
  readonly rows: readonly (readonly string[])[];
  readonly tooMany: boolean;
}

/**
 * Parses spreadsheet tab-separated text (`text/plain`). Rows end at CRLF or LF (a single trailing
 * line break terminates the last row), fields split on tabs, and a field enclosed in double quotes
 * up to a separator or end-of-text unescapes `""` to `"`. Leading apostrophes are never stripped so
 * escaped text never becomes a live formula.
 */
export function parseTsv(text: string, maxCells = XLSX_LIMITS.edits + 1): ParsedMatrix {
  if (text === '') return { rows: [], tooMany: false };
  if (text.length > maxClipboardChars) return { rows: [], tooMany: true };
  const rows: string[][] = [];
  let row: string[] = [];
  let cells = 0;
  let index = 0;
  const length = text.length;
  while (index <= length) {
    if (cells >= maxCells) return { rows, tooMany: true };
    let field = '';
    if (text[index] === '"') {
      const parsed = readQuotedField(text, index);
      if (parsed !== null) {
        field = parsed.value;
        index = parsed.next;
      } else {
        const start = index;
        while (index < length && text[index] !== '\t' && text[index] !== '\n' && text[index] !== '\r') index++;
        field = text.slice(start, index);
      }
    } else {
      const start = index;
      while (index < length && text[index] !== '\t' && text[index] !== '\n' && text[index] !== '\r') index++;
      field = text.slice(start, index);
    }
    row.push(field);
    cells++;
    if (index >= length) {
      rows.push(row);
      break;
    }
    const separator = text[index];
    if (separator === '\t') {
      index++;
      continue;
    }
    index += separator === '\r' && text[index + 1] === '\n' ? 2 : 1;
    rows.push(row);
    row = [];
    if (index >= length) break;
  }
  return { rows, tooMany: false };
}

/** Reads an RFC-4180 quoted field only when the closing quote ends right at a separator or EOF. */
function readQuotedField(text: string, start: number): { readonly value: string; readonly next: number } | null {
  let value = '';
  for (let index = start + 1; index < text.length; index++) {
    const character = text[index]!;
    if (character !== '"') { value += character; continue; }
    if (text[index + 1] === '"') { value += '"'; index++; continue; }
    const next = index + 1;
    if (next === text.length || text[next] === '\t' || text[next] === '\n' || text[next] === '\r') {
      return { value, next };
    }
    return null;
  }
  return null;
}

/** Serializes a cell matrix as spreadsheet TSV; fields containing tabs, line breaks or quotes are quoted. */
export function serializeTsv(rows: readonly (readonly string[])[]): string {
  return rows
    .map(row => row.map(field => needsTsvQuoting.test(field) ? `"${field.replaceAll('"', '""')}"` : field).join('\t'))
    .join('\r\n');
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Serializes a cell matrix as the `text/html` table spreadsheet programs read on paste. */
export function serializeHtmlTable(rows: readonly (readonly string[])[]): string {
  const body = rows
    .map(row => `<tr>${row.map(field => `<td>${escapeHtmlText(field).replace(/\r?\n/g, '<br>')}</td>`).join('')}</tr>`)
    .join('');
  return `<table><tbody>${body}</tbody></table>`;
}

/** Reads the first table in an inert document. Each empty row counts as one cell toward `maxCells`. */
export function parseHtmlTable(html: string, owner: Document, maxCells = XLSX_LIMITS.edits + 1): ParsedMatrix {
  if (html === '') return { rows: [], tooMany: false };
  if (html.length > maxClipboardChars) return { rows: [], tooMany: true };
  const view = owner.defaultView;
  if (!view || typeof view.DOMParser !== 'function') return { rows: [], tooMany: false };
  let table: Element | null;
  try { table = new view.DOMParser().parseFromString(html, 'text/html').querySelector('table'); }
  catch { return { rows: [], tooMany: false }; }
  if (!table) return { rows: [], tooMany: false };
  const rows: string[][] = [];
  let cells = 0;
  for (const tr of table.querySelectorAll('tr')) {
    if (tr.closest('table') !== table) continue;
    if (cells >= maxCells) return { rows, tooMany: true };
    const row: string[] = [];
    for (const cell of tr.children) {
      if (cell.localName !== 'td' && cell.localName !== 'th') continue;
      if (cells >= maxCells) return { rows, tooMany: true };
      for (const br of Array.from(cell.querySelectorAll('br'))) br.replaceWith('\n');
      row.push(cell.textContent ?? '');
      cells++;
    }
    if (row.length === 0) cells++;
    rows.push(row);
  }
  return { rows, tooMany: false };
}

/**
 * Lossless spreadsheet clipboard text for one cell: numbers and dates use unformatted editable text,
 * text cells that could be mistaken for formulas or apostrophe escapes carry a leading `'`, and
 * hidden formulas never expose their formula text.
 */
export function copyTextForCell(cell: XlsxCell | null): string {
  if (!cell) return '';
  if (cell.formulaHidden) {
    // A negative result stays a number for the target; a number format may also write text around it.
    return cell.numeric && /^[-+][\d.,\s]+%?$/u.test(cell.display) ? cell.display : escapeCellText(cell.display);
  }
  if (cell.kind === 'text' && typeof cell.value === 'string') {
    if (cell.editText === `'${cell.value}`) return cell.editText;
    const escaped = escapeCellText(cell.value);
    return escaped === cell.value ? cell.editText : escaped;
  }
  return cell.editText;
}

/** True when two public cell values represent the same stored value. */
export function sameCellValue(a: XlsxCellValue, b: XlsxCellValue): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if ('formula' in a && 'formula' in b) return a.formula === b.formula;
  if ('date' in a && 'date' in b) return a.date === b.date;
  if ('error' in a && 'error' in b) return a.error === b.error;
  return false;
}

/** True when a non-collapsed browser text selection exists in the document or grid shadow root. */
export function hasActiveTextSelection(owner: Document, root: ShadowRoot | null): boolean {
  if ((owner.getSelection?.()?.toString().length ?? 0) > 0) return true;
  const shadow = root as (ShadowRoot & { getSelection?: () => Selection | null }) | null;
  return (shadow?.getSelection?.()?.toString().length ?? 0) > 0;
}

/**
 * Writes plain text to the clipboard, calling `navigator.clipboard.writeText` synchronously in the gesture.
 * Where that is missing or refused, such as in a frame without the permission, a selected text field is copied,
 * after a late refusal only while `isCurrent` holds.
 */
export function writeClipboardText(owner: Document, text: string, isCurrent: () => boolean = () => true): Promise<boolean> {
  const clipboard = owner.defaultView?.navigator?.clipboard;
  if (clipboard && typeof clipboard.writeText === 'function') {
    try { return Promise.resolve(clipboard.writeText(text)).then(() => true, () => isCurrent() && copyThroughField(owner, text)); }
    catch { /* Try the text field. */ }
  }
  return Promise.resolve(copyThroughField(owner, text));
}

function copyThroughField(owner: Document, text: string): boolean {
  if (!owner.body || typeof owner.execCommand !== 'function') return false;
  let previous: Element | null = owner.activeElement;
  while (previous?.shadowRoot?.activeElement) previous = previous.shadowRoot.activeElement;
  const textarea = owner.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  owner.body.append(textarea);
  let ok = false;
  try {
    textarea.select();
    ok = owner.execCommand('copy');
  } catch { ok = false; }
  finally {
    textarea.remove();
    if (previous && previous !== owner.body && previous.isConnected && 'focus' in previous) {
      (previous as HTMLElement).focus({ preventScroll: true });
    }
  }
  return ok;
}
