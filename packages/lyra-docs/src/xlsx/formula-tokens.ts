import { columnIndex, GRID_COLUMNS, GRID_ROWS, ordered, xlsxColumnName, type Area } from './address.js';

type FormulaTokenKind =
  | 'text' | 'number' | 'boolean' | 'error' | 'reference' | 'name' | 'function' | 'operator'
  | 'open' | 'close' | 'comma' | 'semicolon' | 'open-array' | 'close-array' | 'space'
  /** `[...]`: a table column or another workbook. */
  | 'bracket'
  /** Anything this reader does not know. The rest of the formula is still read. */
  | 'unknown';
/** A reference as written: each end keeps whether `$` fixes it. A whole row or column has no column or row end. */
export interface FormulaReference {
  readonly shape: 'cells' | 'rows' | 'columns';
  readonly from: ReferenceEnd;
  /** Null for a single cell. */
  readonly to: ReferenceEnd | null;
}
interface ReferenceEnd { readonly row: number; readonly column: number; readonly fixedRow: boolean; readonly fixedColumn: boolean }
export interface FormulaToken {
  readonly kind: FormulaTokenKind;
  readonly start: number;
  readonly end: number;
  /** The name of a name or function token, without its sheet. */
  readonly name?: string;
  /** The sheet named before the token, unquoted. */
  readonly sheet?: string;
  /** Where the token continues after its sheet name. */
  readonly body?: number;
  readonly reference?: FormulaReference;
}

const cells = /(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,6})(?::(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,6}))?(?![\p{L}\p{N}\p{M}_.\\?!([])/uy;
const columns = /(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![\p{L}\p{N}\p{M}_.\\?!([$])/uy;
const rows = /(\$?)([1-9]\d{0,6}):(\$?)([1-9]\d{0,6})(?![\p{L}\p{N}\p{M}_.\\?!([])/uy;
const names = /[\p{L}_\\][\p{L}\p{N}\p{M}_.\\?]*/uy;
const numbers = /(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?/y;
const errors = /#(?:N\/A|REF!|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!|GETTING_DATA|SPILL!|CALC!|FIELD!|BLOCKED!|UNKNOWN!|CONNECT!)/y;
const spaces = /[ \t\r\n]+/y;
const single: Readonly<Record<string, FormulaTokenKind>> = { '(': 'open', ')': 'close', ',': 'comma', ';': 'semicolon', '{': 'open-array', '}': 'close-array' };

function at(pattern: RegExp, text: string, index: number): RegExpExecArray | null {
  pattern.lastIndex = index;
  return pattern.exec(text);
}
/** The end of a quoted run that starts at `index`, where a doubled quote stands for one; -1 when it never ends. */
function quotedEnd(text: string, index: number, quote: string): number {
  for (let from = index + 1; ;) {
    const end = text.indexOf(quote, from);
    if (end < 0) return -1;
    if (text[end + 1] !== quote) return end + 1;
    from = end + 2;
  }
}
/** The end of a balanced `[...]`, where an apostrophe escapes the next character; -1 when it never ends. */
function bracketEnd(text: string, index: number): number {
  let depth = 0;
  for (let position = index; position < text.length; position++) {
    const character = text[position];
    if (character === '\'') position++;
    else if (character === '[') depth++;
    else if (character === ']' && --depth === 0) return position + 1;
  }
  return -1;
}
const inside = (row: number, column: number): boolean => row >= 0 && row < GRID_ROWS && column >= 0 && column < GRID_COLUMNS;

function readReference(text: string, index: number): { reference: FormulaReference; end: number } | null {
  let match = at(cells, text, index);
  if (match) {
    const from = { row: Number(match[4]) - 1, column: columnIndex(match[2]!), fixedRow: match[3] !== '', fixedColumn: match[1] !== '' };
    const to = match[6] === undefined ? null : { row: Number(match[8]) - 1, column: columnIndex(match[6]), fixedRow: match[7] !== '', fixedColumn: match[5] !== '' };
    if (inside(from.row, from.column) && (!to || inside(to.row, to.column))) return { reference: { shape: 'cells', from, to }, end: index + match[0].length };
    return null;
  }
  match = at(columns, text, index);
  if (match) {
    const from = columnIndex(match[2]!), to = columnIndex(match[4]!);
    return from < 0 || to < 0 ? null : { reference: { shape: 'columns', from: { row: 0, column: from, fixedRow: true, fixedColumn: match[1] !== '' },
      to: { row: GRID_ROWS - 1, column: to, fixedRow: true, fixedColumn: match[3] !== '' } }, end: index + match[0].length };
  }
  match = at(rows, text, index);
  if (!match) return null;
  const from = Number(match[2]) - 1, to = Number(match[4]) - 1;
  return from >= GRID_ROWS || to >= GRID_ROWS ? null : { reference: { shape: 'rows', from: { row: from, column: 0, fixedRow: match[1] !== '', fixedColumn: true },
    to: { row: to, column: GRID_COLUMNS - 1, fixedRow: match[3] !== '', fixedColumn: true } }, end: index + match[0].length };
}

/**
 * Splits a formula, without its `=`, into tokens in one pass. It never fails: what it cannot read becomes an
 * `unknown` token, and the tokens always cover the text without gaps.
 */
export function tokenizeFormula(text: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let index = 0;
  const push = (kind: FormulaTokenKind, end: number, extra?: Partial<FormulaToken>): void => { tokens.push({ kind, start: index, end, ...extra }); index = end; };
  /** A reference, name, function or error, optionally after a sheet name that ends at `body`. */
  const operand = (body: number, sheet?: string): boolean => {
    const qualified = sheet === undefined ? { body } : { body, sheet };
    const found = readReference(text, body);
    if (found) { push('reference', found.end, { ...qualified, reference: found.reference }); return true; }
    const name = at(names, text, body)?.[0];
    if (name !== undefined) {
      const end = body + name.length;
      if (text[end] === '!' && sheet === undefined) return operand(end + 1, name) || (push('unknown', end + 1), true);
      if (text[end] === '(') push('function', end, { ...qualified, name });
      else if (sheet === undefined && /^(?:true|false)$/i.test(name)) push('boolean', end);
      else push('name', end, { ...qualified, name });
      return true;
    }
    const error = sheet === undefined ? null : at(errors, text, body);
    if (error) push('error', body + error[0].length);
    return error !== null;
  };
  while (index < text.length) {
    const character = text[index]!;
    const space = at(spaces, text, index);
    if (space) push('space', index + space[0].length);
    else if (character === '"') {
      const end = quotedEnd(text, index, '"');
      push(end < 0 ? 'unknown' : 'text', end < 0 ? text.length : end);
    } else if (character === '\'') {
      const end = quotedEnd(text, index, '\'');
      if (end < 0 || text[end] !== '!') push('unknown', end < 0 ? text.length : end);
      else if (!operand(end + 1, text.slice(index + 1, end - 1).replaceAll('\'\'', '\''))) push('unknown', end + 1);
    } else if (character === '[') {
      const end = bracketEnd(text, index);
      push(end < 0 ? 'unknown' : 'bracket', end < 0 ? text.length : end);
    } else if (character === '#') {
      const error = at(errors, text, index);
      push(error ? 'error' : 'unknown', index + (error ? error[0].length : 1));
    } else if (operand(index)) continue;
    else if (/[\d.]/.test(character)) {
      const number = at(numbers, text, index);
      push(number ? 'number' : 'unknown', index + (number ? number[0].length : 1));
    } else if (single[character]) push(single[character], index + 1);
    else if (/^(?:<>|<=|>=)/.test(text.slice(index, index + 2))) push('operator', index + 2);
    else push('+-*/^&%=<>:'.includes(character) ? 'operator' : 'unknown', index + 1);
  }
  return tokens;
}

/** The cells a reference covers when its formula moves by some rows and columns, or null when it leaves the sheet. */
export function referenceArea(reference: FormulaReference, rowOffset = 0, columnOffset = 0): Area | null {
  const from = moved(reference.from, rowOffset, columnOffset), to = reference.to ? moved(reference.to, rowOffset, columnOffset) : from;
  return inside(from.row, from.column) && inside(to.row, to.column) ? ordered(from.row, from.column, to.row, to.column) : null;
}
/** True when moving a formula never changes what the reference covers. */
export function isFixed(reference: FormulaReference): boolean {
  const fixed = (end: ReferenceEnd | null) => !end || (end.fixedRow && end.fixedColumn);
  return fixed(reference.from) && fixed(reference.to);
}
function moved(end: ReferenceEnd, rows: number, columns: number): ReferenceEnd {
  return { ...end, row: end.fixedRow ? end.row : end.row + rows, column: end.fixedColumn ? end.column : end.column + columns };
}
/** The text of a reference, with column letters in upper case. */
export function referenceText(reference: FormulaReference): string {
  const part = (end: ReferenceEnd): string => (reference.shape === 'rows' ? '' : (end.fixedColumn ? '$' : '') + xlsxColumnName(end.column)) +
    (reference.shape === 'columns' ? '' : (end.fixedRow ? '$' : '') + String(end.row + 1));
  return reference.to ? `${part(reference.from)}:${part(reference.to)}` : part(reference.from);
}

/**
 * The formula text after its cell moves, as a spreadsheet program shows a cell that follows a shared formula.
 * Null when a reference would leave the sheet.
 */
export function shiftFormula(text: string, rows: number, columns: number, tokens: readonly FormulaToken[] = tokenizeFormula(text)): string | null {
  if (!rows && !columns) return text;
  const parts: string[] = [];
  let copied = 0;
  for (const token of tokens) {
    if (!token.reference || isFixed(token.reference)) continue;
    if (!referenceArea(token.reference, rows, columns)) return null;
    parts.push(text.slice(copied, token.body), referenceText({ shape: token.reference.shape, from: moved(token.reference.from, rows, columns),
      to: token.reference.to && moved(token.reference.to, rows, columns) }));
    copied = token.end;
  }
  parts.push(text.slice(copied));
  return parts.join('');
}
