/** Number formats, built once per code. Anything outside the known set shows the plain value, never a guess. */
export type NumberFormat =
  | Readonly<{ kind: 'general' | 'text' | 'plain' }>
  | Readonly<{ kind: 'short-date'; time?: boolean }>
  | Readonly<{ kind: 'date'; pieces: readonly DatePiece[]; hasDate: boolean; hasTime: boolean; halfDay: boolean }>
  /** One section for positive numbers, then negative, then zero. Null marks a section outside the known set. */
  | Readonly<{ kind: 'number'; sections: readonly (NumberSection | null)[]; percent: boolean }>;
type DateField = 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute' | 'second' | 'half-day';
type DatePiece = string | Readonly<{ field: DateField; length: number }>;
interface NumberSection {
  readonly prefix: string;
  readonly suffix: string;
  /** Null for a section of literal text only. */
  readonly digits: Readonly<{ integer: number; minimum: number; maximum: number; grouped: boolean; exponent: number }> | null;
  readonly percent: boolean;
}

/** Formats that files name by number only. 14 and 22 follow the reader's locale and are handled on their own. */
export const builtInFormats: ReadonlyMap<number, string> = new Map([
  [0, 'General'], [1, '0'], [2, '0.00'], [3, '#,##0'], [4, '#,##0.00'], [9, '0%'], [10, '0.00%'], [11, '0.00E+00'],
  [15, 'd-mmm-yy'], [16, 'd-mmm'], [17, 'mmm-yy'], [18, 'h:mm AM/PM'], [19, 'h:mm:ss AM/PM'], [20, 'h:mm'], [21, 'h:mm:ss'],
  [37, '#,##0_);(#,##0)'], [38, '#,##0_);(#,##0)'], [39, '#,##0.00_);(#,##0.00)'], [40, '#,##0.00_);(#,##0.00)'], [45, 'mm:ss'], [49, '@'],
]);

type Piece = Readonly<{ literal: string }> | Readonly<{ code: string }>;
/** Splits a format code into sections of quoted text and code characters, or null for a condition or an elapsed time. */
function readSections(code: string): Piece[][] | null {
  const sections: Piece[][] = [[]];
  const push = (piece: Piece) => { sections[sections.length - 1]!.push(piece); };
  for (let index = 0; index < code.length; index++) {
    const character = code[index]!;
    if (character === '"') {
      const end = code.indexOf('"', index + 1);
      if (end < 0) return null;
      push({ literal: code.slice(index + 1, end) }); index = end;
    } else if (character === '\\') push({ literal: code[++index] ?? '' });
    // `_x` leaves the width of x free and `*x` fills the cell with it; neither has a meaning in plain text.
    else if (character === '_' || character === '*') index++;
    else if (character === '[') {
      const end = code.indexOf(']', index), own = code.slice(index + 1, end);
      if (end < 0) return null;
      const currency = /^\$([^-]*)(?:-[0-9A-Fa-f]+)?$/.exec(own);
      if (currency) push({ literal: currency[1]! });
      else if (!/^(?:black|blue|cyan|green|magenta|red|white|yellow|color ?\d{1,2})$/i.test(own)) return null;
      index = end;
    } else if (character === ';') sections.push([]);
    else push(/[A-Za-z0#?.,%@]/.test(character) ? { code: character } : { literal: character });
  }
  return sections;
}

export function classifyFormat(code: string): NumberFormat {
  if (code.length > 1_024) return { kind: 'plain' };
  if (/^(?:general)?$/i.test(code.trim())) return { kind: 'general' };
  const sections = readSections(code);
  if (!sections || sections.length > 4) return { kind: 'plain' };
  const codes = sections[0]!.map(piece => 'code' in piece ? piece.code : '').join('');
  if (codes === '@' && sections.length === 1) return { kind: 'text' };
  if (/[ymdhs]/i.test(codes)) return readDate(sections[0]!);
  const numbers = sections.slice(0, 3).map(readSection);
  return numbers.some(Boolean) ? { kind: 'number', sections: numbers, percent: numbers[0]?.percent ?? false } : { kind: 'plain' };
}

function readSection(pieces: readonly Piece[]): NumberSection | null {
  let prefix = '', suffix = '', core = '', closed = false, percent = false;
  for (const [index, piece] of pieces.entries()) {
    if ('code' in piece && piece.code !== '%') {
      if (closed) return null;
      core += piece.code;
      continue;
    }
    const literal = 'code' in piece ? '%' : piece.literal;
    if ('code' in piece) percent = true;
    // The sign of an exponent is a literal character to the splitter, but part of the number here.
    const next = pieces[index + 1];
    if (core.endsWith('E') && (literal === '+' || literal === '-') && next && 'code' in next && next.code === '0') { core += '+'; continue; }
    if (core) { closed = true; suffix += literal; } else prefix += literal;
  }
  if (/^\?*$/.test(core)) return { prefix, suffix, digits: null, percent: false };
  const match = /^([#0,]*)(?:\.(0*)(#*))?(?:E\+(0+))?$/.exec(core);
  if (!match) return null;
  const whole = match[1]!, digits = whole.replaceAll(',', '');
  if (!/^#*0*$/.test(digits) || (whole.includes(',') && !/^[#0]+(?:,[#0]{3})+$/.test(whole))) return null;
  if (match[4] && (whole !== '0' || match[3])) return null;
  const minimum = match[2]?.length ?? 0;
  return { prefix, suffix, percent, digits: { integer: digits.replaceAll('#', '').length, minimum, maximum: minimum + (match[3]?.length ?? 0),
    grouped: whole.includes(','), exponent: match[4]?.length ?? 0 } };
}

function readDate(section: readonly Piece[]): NumberFormat {
  const pieces: DatePiece[] = [];
  for (let index = 0; index < section.length; index++) {
    const piece = section[index]!;
    if ('literal' in piece) { pieces.push(piece.literal); continue; }
    const letter = piece.code.toLowerCase();
    if (/[.,]/.test(letter)) {
      const next = section[index + 1];
      // `.0` after the seconds shows fractions, which are outside the known set.
      if (next && 'code' in next && next.code === '0') return { kind: 'plain' };
      pieces.push(letter);
      continue;
    }
    if (letter === 'a') {
      const own = section.slice(index, index + 5).map(part => 'code' in part ? part.code : part.literal).join('').toUpperCase();
      const length = own === 'AM/PM' ? 5 : own.startsWith('A/P') ? 3 : 0;
      if (!length) return { kind: 'plain' };
      pieces.push({ field: 'half-day', length });
      index += length - 1;
      continue;
    }
    let length = 1;
    for (let next = section[index + 1]; next && 'code' in next && next.code.toLowerCase() === letter; next = section[index + 1]) { length++; index++; }
    const field = ({ y: 'year', m: 'month', d: length > 2 ? 'weekday' : 'day', h: 'hour', s: 'second' } as Record<string, DateField>)[letter];
    if (!field || length > (field === 'hour' || field === 'second' ? 2 : 4)) return { kind: 'plain' };
    pieces.push({ field, length });
  }
  // `m` means minutes right after the hours or right before the seconds.
  const fields = pieces.flatMap((piece, index) => typeof piece === 'string' ? [] : [{ index, piece }]);
  for (const [position, { index, piece }] of fields.entries()) {
    if (piece.field === 'month' && piece.length <= 2 && (fields[position - 1]?.piece.field === 'hour' || fields[position + 1]?.piece.field === 'second')) {
      pieces[index] = { field: 'minute', length: piece.length };
    }
  }
  const has = (...wanted: DateField[]) => pieces.some(piece => typeof piece !== 'string' && wanted.includes(piece.field));
  return { kind: 'date', pieces, hasDate: has('year', 'month', 'day', 'weekday'), hasTime: has('hour', 'minute', 'second'), halfDay: has('half-day') };
}

/** Moves the decimal point of a number written by `String()`, without rounding it. */
export function scaleDecimal(text: string, places: number): string {
  const match = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) return text;
  const fraction = match[3] ?? '', digits = match[2]! + fraction, point = match[2]!.length + Number(match[4] ?? 0) + places;
  if (Math.abs(point) > 400) return text;
  const whole = digits.slice(0, Math.max(point, 0)).padEnd(Math.max(point, 0), '0').replace(/^0+(?=\d)/, '') || '0';
  const rest = (point < 0 ? '0'.repeat(-point) + digits : digits.slice(point)).replace(/0+$/, '');
  return match[1] + whole + (rest && `.${rest}`);
}

const day = 86_400;
/** Seconds since 1970 for `10000-01-01T00:00:00Z`; anything at or above this leaves 4-digit ISO years. */
const maxDateSeconds = 253_402_300_800;
/** The seconds since 1970 of a stored date, or null when it is not a date a calendar can show. */
function serialToSeconds(serial: number, date1904: boolean): number | null {
  // The 1900 system has a 29 February 1900 that never was, as number 60, and no day before number 1.
  if (!Number.isFinite(serial) || serial < (date1904 ? 0 : 1) || serial >= (date1904 ? 2_957_004 : 2_958_466)) return null;
  if (!date1904 && Math.floor(serial) === 60) return null;
  const epoch = date1904 ? 24_107 : serial < 60 ? 25_568 : 25_569;
  const seconds = Math.round(serial * day) - epoch * day;
  return seconds >= maxDateSeconds ? null : seconds;
}
const datePattern = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?Z?)?$/;
/** The stored number of `YYYY-MM-DD`, with an optional time, or null when the date does not exist or cannot be stored. */
export function dateToSerial(date: string, date1904: boolean): number | null {
  const match = datePattern.exec(date);
  if (!match) return null;
  const [year, month, dayOfMonth, hour, minute, second] = match.slice(1).map(part => Number(part ?? 0)) as [number, number, number, number, number, number];
  const days = new Date(Date.UTC(year, month - 1, dayOfMonth));
  if (year < 1900 || days.getUTCMonth() !== month - 1 || days.getUTCDate() !== dayOfMonth || hour > 23 || minute > 59 || second > 59) return null;
  const since = days.getTime() / 1000 / day;
  const serial = date1904 ? since + 24_107 : since + 25_569 < 61 ? since + 25_568 : since + 25_569;
  return serial < (date1904 ? 0 : 1) ? null : serial + (hour * 3600 + minute * 60 + second) / day;
}
/** The stored serial of an OOXML `t="d"` ISO 8601 date string, or null when unrepresentable. */
export function isoDateToSerial(date: string, date1904: boolean): number | null {
  const match = isoDatePattern.exec(date);
  if (!match) return null;
  const base = dateToSerial(`${match[1]}-${match[2]}-${match[3]}${match[4] === undefined ? '' : `T${match[4]}:${match[5]}${match[6] === undefined ? '' : `:${match[6]}`}`}`, date1904);
  if (base === null) return null;
  const serial = match[7] === undefined ? base : base + Number(`0.${match[7]}`) / day;
  return serialToSeconds(serial, date1904) === null ? null : serial;
}
/** True when a valid date serial represents a non-midnight time of day. */
export function serialHasTime(serial: number, date1904: boolean): boolean {
  const seconds = serialToSeconds(serial, date1904);
  return seconds !== null && seconds % day !== 0;
}
/** `YYYY-MM-DD`, with the time when it is not midnight. */
export function serialToDate(serial: number, date1904: boolean): string | null {
  const seconds = serialToSeconds(serial, date1904);
  if (seconds === null) return null;
  const text = new Date(seconds * 1000).toISOString();
  return text.slice(0, seconds % day === 0 ? 10 : seconds % 60 === 0 ? 16 : 19);
}

// Each session keeps the formats it builds, so nothing outlives it.
const numberFormat = (locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat => new Intl.NumberFormat(locale, options);
const dateFormat = (locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale, options);
const cachedFormats = 256;
/** Shows stored numbers in one locale. */
export class NumberDisplay {
  private readonly numbers = new Map<string, Intl.NumberFormat>();
  private readonly dates = new Map<string, Intl.DateTimeFormat>();
  private dayPeriods: readonly [string, string] | null = null;
  readonly decimal: string;
  readonly group: string;
  readonly minus: string;
  /** The locale's own digits, from 0 to 9. */
  readonly digits: readonly string[];
  /** The order of day, month and year in a short date. */
  readonly dateOrder: readonly ('day' | 'month' | 'year')[];
  /** Whether a short date is written with dots. */
  readonly dottedDates: boolean;

  constructor(readonly locale: string, private readonly date1904: boolean) {
    const parts = numberFormat(locale, { minimumFractionDigits: 1 }).formatToParts(-1_234_567.8);
    const value = (type: string, fallback: string): string => parts.find(part => part.type === type)?.value ?? fallback;
    this.decimal = value('decimal', '.'); this.group = value('group', ''); this.minus = value('minusSign', '-');
    const digit = numberFormat(locale, { useGrouping: false });
    this.digits = Array.from({ length: 10 }, (_, index) => digit.format(index));
    const date = this.shortDate().formatToParts(0), order = date.flatMap(part => part.type === 'day' || part.type === 'month' || part.type === 'year' ? [part.type] : []);
    this.dottedDates = date.some(part => part.type === 'literal' && part.value.includes('.'));
    this.dateOrder = order.length === 3 ? order : ['year', 'month', 'day'];
  }
  /** What a cell with this format shows for a number. */
  show(value: number, format: NumberFormat): string {
    if (!Number.isFinite(value)) return String(value);
    if (format.kind === 'short-date') {
      const seconds = serialToSeconds(value, this.date1904);
      return seconds === null ? this.general(value) : this.shortDate(format.time).format(seconds * 1000);
    }
    if (format.kind === 'date') return this.showDate(value, format) ?? this.general(value);
    if (format.kind !== 'number') return this.general(value);
    const { sections } = format, own = value < 0 && sections.length > 1 ? 1 : value === 0 && sections.length > 2 ? 2 : 0, section = sections[own];
    return (section && this.showNumber(own === 1 ? -value : value, section)) ?? this.general(value);
  }
  /** A number without a format: all digits that carry meaning, without grouping. */
  general(value: number): string {
    const size = Math.abs(value);
    if (size !== 0 && (size >= 1e15 || size < 1e-9)) return this.number({ notation: 'scientific', maximumFractionDigits: 14 }, String(value));
    return this.number({ useGrouping: false, maximumSignificantDigits: 15 }, String(value));
  }
  private showNumber(value: number, { prefix, suffix, digits, percent }: NumberSection): string | null {
    if (!digits) return prefix + suffix;
    const negative = value < 0, size = scaleDecimal(String(Math.abs(value)), percent ? 2 : 0);
    let shown: string;
    if (digits.exponent) {
      const fraction = Math.min(digits.minimum, 20), expDigits = Math.min(digits.exponent, 10), scaled = Number(size);
      if (!Number.isFinite(scaled)) return null;
      const [mantissa, exponent] = scaled.toExponential(fraction).split('e');
      if (!mantissa || !exponent) return null;
      shown = `${this.number({ minimumFractionDigits: fraction, maximumFractionDigits: fraction }, mantissa)}E${exponent[0]}${exponent.slice(1).padStart(expDigits, '0')}`;
    } else {
      shown = this.number({ useGrouping: digits.grouped, minimumIntegerDigits: Math.min(Math.max(digits.integer, 1), 21),
        minimumFractionDigits: Math.min(digits.minimum, 20), maximumFractionDigits: Math.min(digits.maximum, 20) }, size);
    }
    return (negative ? this.minus : '') + prefix + shown + suffix;
  }
  private localDigits(text: string): string {
    return this.digits[0] === '0' ? text : Array.from(text, character => this.digits[character.charCodeAt(0) - 48] ?? character).join('');
  }
  private dayPeriod(pm: boolean, short: boolean): string {
    if (!this.dayPeriods) {
      const formatter = this.dateFormat({ hour: 'numeric', hour12: true });
      const read = (hour: number, fallback: string) =>
        formatter.formatToParts(Date.UTC(2024, 0, 1, hour)).find(part => part.type === 'dayPeriod')?.value ?? fallback;
      this.dayPeriods = [read(6, 'AM'), read(18, 'PM')];
    }
    const [amText, pmText] = this.dayPeriods, own = pm ? pmText : amText;
    if (!short) return own;
    const amFirst = [...amText][0] ?? '', pmFirst = [...pmText][0] ?? '';
    return amFirst && pmFirst && amFirst !== pmFirst ? (pm ? pmFirst : amFirst) : own;
  }
  private showDate(value: number, format: Extract<NumberFormat, { kind: 'date' }>): string | null {
    // A format with only a time also shows the days before the first date.
    const seconds = format.hasDate ? serialToSeconds(value, this.date1904) : value >= 0 && value < 2_958_466 ? Math.round(value * day) : null;
    if (seconds === null) return null;
    const date = new Date(seconds * 1000), hour = date.getUTCHours();
    const pad = (part: number, length: number) => this.localDigits(String(part).padStart(Math.min(length, 2), '0'));
    const name = (options: Intl.DateTimeFormatOptions) => this.dateFormat(options).format(date);
    return format.pieces.map(piece => {
      if (typeof piece === 'string') return piece;
      const { field, length } = piece;
      if (field === 'year') return length > 2 ? this.localDigits(String(date.getUTCFullYear())) : pad(date.getUTCFullYear() % 100, 2);
      if (field === 'month') return length > 2 ? name({ month: length === 3 ? 'short' : 'long' }) : pad(date.getUTCMonth() + 1, length);
      if (field === 'weekday') return name({ weekday: length === 3 ? 'short' : 'long' });
      if (field === 'day') return pad(date.getUTCDate(), length);
      if (field === 'hour') return pad(format.halfDay ? hour % 12 || 12 : hour, length);
      if (field === 'half-day') return this.dayPeriod(hour >= 12, length !== 5);
      return pad(field === 'minute' ? date.getUTCMinutes() : date.getUTCSeconds(), length);
    }).join('');
  }
  private shortDate(time = false): Intl.DateTimeFormat {
    return this.dateFormat({ year: 'numeric', month: 'numeric', day: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit' } as const : {}) });
  }
  private dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    const key = JSON.stringify(options);
    let format = this.dates.get(key);
    // Stored dates have no time zone and count days of the Gregorian calendar.
    if (!format) this.dates.set(key, format = dateFormat(this.locale, { ...options, timeZone: 'UTC', calendar: 'gregory' }));
    return format;
  }
  private number(options: Intl.NumberFormatOptions, value: string): string {
    const key = JSON.stringify(options);
    let format = this.numbers.get(key);
    if (!format) {
      if (this.numbers.size >= cachedFormats) this.numbers.clear();
      this.numbers.set(key, format = numberFormat(this.locale, options));
    }
    // Decimal text rounds like a spreadsheet does: 1.005 to 1.01, although the stored binary number is just below it.
    return format.format(value as unknown as number);
  }
}
