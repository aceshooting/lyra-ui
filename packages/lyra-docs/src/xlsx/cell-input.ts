import { checkFormula } from './formula-policy.js';
import { XLSX_LIMITS } from './limits.js';
import { dateToSerial, scaleDecimal, serialToDate, type NumberDisplay, type NumberFormat } from './number-display.js';
import type { XlsxCellValue, XlsxResult } from './types.js';

/** What decides how typed text is read, apart from the text. */
export interface InputContext {
  readonly display: NumberDisplay;
  readonly date1904: boolean;
  readonly hasSheet: (name: string) => boolean;
}
const errorValues: ReadonlySet<string> = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A']);
/** The errors a cell can hold: the ones a reader can type, and the newer ones `formula-tokens.ts` reads. */
export const storedErrors: ReadonlySet<string> = new Set([...errorValues, '#GETTING_DATA', '#SPILL!', '#CALC!', '#FIELD!', '#BLOCKED!', '#UNKNOWN!', '#CONNECT!']);

/**
 * Typed text as a value, as a spreadsheet program reads it. A leading apostrophe or a cell formatted as text keeps it
 * text. Text that only looks like a number, such as one with more digits than a number can hold, stays text.
 */
export function interpretText(text: string, format: NumberFormat, context: InputContext): XlsxResult<XlsxCellValue> {
  if (text === '') return { ok: true, value: null };
  if (text.startsWith('\'')) return textValue(text.slice(1));
  if (format.kind === 'text') return textValue(text);
  if (text.startsWith('=') && text.length > 1) {
    const checked = checkFormula(text.slice(1), context.hasSheet);
    return checked.ok ? { ok: true, value: { formula: text.slice(1).trim() } } : checked;
  }
  const scalar = readScalar(text, format, context);
  return scalar === undefined ? textValue(text) : { ok: true, value: scalar };
}
function textValue(text: string): XlsxResult<XlsxCellValue> {
  const value = text.replace(/\r\n?/g, '\n');
  return value.length > XLSX_LIMITS.text ? { ok: false, code: 'resource-limit' } : { ok: true, value };
}

/** Text for an editing field that `interpretText()` reads back as the same text. */
export function editableText(value: string, format: NumberFormat, context: InputContext): string {
  const changes = value === '' || value.startsWith('\'') || (format.kind !== 'text' && (value.startsWith('=') || readScalar(value, format, context) !== undefined));
  return changes ? `'${value}` : value;
}
/** The same for a stored number: a date, a time, a percentage or a plain number, as its format suggests. */
export function editableNumber(value: number, format: NumberFormat, { display, date1904 }: InputContext): string {
  const local = (text: string) => text.replace('.', display.decimal);
  if (format.kind === 'short-date' || (format.kind === 'date' && format.hasDate)) {
    const date = serialToDate(value, date1904);
    if (date !== null) return date.replace('T', ' ');
  }
  if (format.kind === 'date' && !format.hasDate && value >= 0 && value < 1) {
    const seconds = Math.round(value * 86_400);
    if (seconds / 86_400 === value) return new Date(seconds * 1000).toISOString().slice(11, 19);
  }
  if (format.kind === 'number' && format.percent) {
    // A number that `String()` writes with an exponent keeps one, instead of a long run of zeros.
    const [mantissa, exponent] = String(value).split('e') as [string, string?];
    return `${local(exponent === undefined ? scaleDecimal(mantissa, 2) : `${mantissa}e${Number(exponent) + 2}`)}%`;
  }
  return local(String(value));
}

function readScalar(text: string, format: NumberFormat, context: InputContext): XlsxCellValue | undefined {
  if (text.length > 64) return undefined;
  const typed = plainDigits(text.replace(/[\u200e\u200f\u061c]/g, '').trim(), context.display), upper = typed.toUpperCase();
  if (upper === 'TRUE' || upper === 'FALSE') return upper === 'TRUE';
  if (errorValues.has(upper)) return { error: upper };
  const number = readNumber(typed, format, context.display);
  if (number !== undefined) return number;
  const time = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(typed);
  if (time && format.kind === 'date' && format.hasTime && !format.hasDate) {
    const [hour, minute, second] = [Number(time[1]), Number(time[2]), Number(time[3] ?? 0)];
    return hour < 24 && minute < 60 && second < 60 ? (hour * 3600 + minute * 60 + second) / 86_400 : undefined;
  }
  const date = readDate(typed, context.display);
  return date !== null && dateToSerial(date, context.date1904) !== null ? { date } : undefined;
}
function plainDigits(text: string, { digits }: NumberDisplay): string {
  if (digits[0] === '0') return text;
  return Array.from(text, character => { const index = digits.indexOf(character); return index < 0 ? character : String(index); }).join('');
}

/** Integer digits a stored number is sure to keep; a longer one is an identifier that must not be rounded. */
const exactDigits = 15;
function readNumber(typed: string, format: NumberFormat, { decimal, group }: NumberDisplay): number | undefined {
  const spaced = /^\s$/.test(group), quoted = group === '\u2019';
  const text = typed.replace(/\u2212/g, '-').replace(/\s*%$/, '%');
  const match = /^([+-]?)([^]*?)(?:[Ee]([+-]?\d{1,3}))?(%?)$/.exec(text)!;
  const [whole = '', fraction, ...rest] = match[2]!.split(decimal);
  if (rest.length || (fraction !== undefined && !/^\d*$/.test(fraction)) || (!whole && !fraction)) return undefined;
  const uniform = spaced ? whole.replace(/\s/g, ' ') : quoted ? whole.replace(/'/g, group) : whole, mark = spaced ? ' ' : group;
  const parts = mark ? uniform.split(mark) : [uniform];
  // Grouping marks must stand where groups end: `1.5` is not one and a half where the point separates thousands.
  const grouped = parts.every((part, index) => /^\d+$/.test(part) && (index === 0 ? part.length <= 3 : index === parts.length - 1 ? part.length === 3 : part.length >= 2 && part.length <= 3));
  if (parts.length > 1 ? !grouped : !/^\d*$/.test(whole)) return undefined;
  const digits = parts.join('').replace(/^0+(?=\d)/, '');
  // A percent sign moves the point by two places before anything is rounded.
  if (digits.length > exactDigits + (match[4] ? 2 : 0)) return undefined;
  const plain = `${match[1] === '-' ? '-' : ''}${digits || '0'}${fraction ? `.${fraction}` : ''}${match[3] ? `e${match[3]}` : ''}`;
  let value = Number(plain);
  // In a cell shown as a percentage, 10 means 10 % and 0.1 means the same.
  if (match[4] || (format.kind === 'number' && format.percent && Math.abs(value) >= 1)) value = Number(scaleDecimal(plain, -2));
  return Number.isFinite(value) ? value || 0 : undefined;
}

function readDate(typed: string, { dateOrder, dottedDates }: NumberDisplay): string | null {
  const two = (part: string | undefined) => (part ?? '').padStart(2, '0');
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[Tt ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(typed);
  if (iso) {
    const time = iso[4] === undefined ? '' : `T${two(iso[4])}:${iso[5]}${iso[6] === undefined ? '' : `:${iso[6]}`}`;
    return `${iso[1]}-${two(iso[2])}-${two(iso[3])}${time}`;
  }
  const local = /^(\d{1,4})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{1,4})\.?$/.exec(typed);
  // Elsewhere a text with two dots is a version or a chapter, as spreadsheet programs read it.
  if (!local || (local[2] === '.' && !dottedDates)) return null;
  const parts = [local[1]!, local[3]!, local[4]!], part = (field: 'day' | 'month' | 'year') => parts[dateOrder.indexOf(field)]!;
  const year = part('year');
  if (part('day').length > 2 || part('month').length > 2 || (year.length !== 4 && year.length !== 2)) return null;
  // Two digits mean 1930 to 2029, the window spreadsheet programs use.
  const full = year.length === 4 ? year : String(Number(year) + (Number(year) < 30 ? 2000 : 1900));
  return `${full}-${two(part('month'))}-${two(part('day'))}`;
}
