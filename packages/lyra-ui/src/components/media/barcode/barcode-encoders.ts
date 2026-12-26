import { isPlainDataRecord, readOwnDataValue } from '../../../internal/data-descriptors.js';

/**
 * Zero-dependency 1D barcode encoders for `<lr-barcode>`.
 *
 * Each symbology returns run-length alternating bar/space widths (starting and ending with a bar),
 * precomputed dark bar spans in module coordinates, total symbol module width, and canonical
 * human-readable text. Invalid inputs fail closed with a structured error reason rather than
 * producing a malformed or unscannable symbol.
 */

export const BARCODE_FORMATS = [
  'code128',
  'ean13',
  'ean8',
  'upca',
  'code39',
  'itf14',
  'codabar',
] as const;

export type LyraBarcodeFormat = (typeof BARCODE_FORMATS)[number];

/** @deprecated Use {@link LyraBarcodeFormat}. */
export type BarcodeFormat = LyraBarcodeFormat;

export type LyraBarcodeErrorReason =
  | 'empty'
  | 'invalid-characters'
  | 'invalid-length'
  | 'invalid-checksum';

/** @deprecated Use {@link LyraBarcodeErrorReason}. */
export type BarcodeErrorReason = LyraBarcodeErrorReason;

export interface LyraBarcodeBarRun {
  /** Horizontal offset of the dark bar from the start of the symbol, in module units. */
  readonly x: number;
  /** Width of the dark bar, in module units. */
  readonly width: number;
  /** Whether this bar is an EAN/UPC guard bar that extends downward when human-readable text is shown. */
  readonly guard?: boolean;
}

/** @deprecated Use {@link LyraBarcodeBarRun}. */
export type BarcodeBarRun = LyraBarcodeBarRun;

export interface LyraBarcodeEncodeOptions {
  /** Appends an optional Modulo-43 check character for `code39`. */
  readonly checkDigit?: boolean | undefined;
}

/** @deprecated Use {@link LyraBarcodeEncodeOptions}. */
export type BarcodeEncodeOptions = LyraBarcodeEncodeOptions;

export interface LyraBarcodeEncodeSuccess {
  readonly ok: true;
  readonly format: LyraBarcodeFormat;
  /** Alternating bar and space widths in module units, starting and ending with a dark bar. */
  readonly widths: readonly number[];
  /** Precomputed dark bar runs in module coordinates (excluding quiet zones). */
  readonly bars: readonly LyraBarcodeBarRun[];
  /** Total encoded symbol width in module units (excluding quiet zones). */
  readonly totalModules: number;
  /** Canonical human-readable payload, including computed check digits where applicable. */
  readonly normalizedText: string;
}

/** @deprecated Use {@link LyraBarcodeEncodeSuccess}. */
export type BarcodeEncodeSuccess = LyraBarcodeEncodeSuccess;

export interface LyraBarcodeEncodeError {
  readonly ok: false;
  readonly format: LyraBarcodeFormat;
  readonly reason: LyraBarcodeErrorReason;
}

/** @deprecated Use {@link LyraBarcodeEncodeError}. */
export type BarcodeEncodeError = LyraBarcodeEncodeError;

export type LyraBarcodeEncodeResult = LyraBarcodeEncodeSuccess | LyraBarcodeEncodeError;

/** @deprecated Use {@link LyraBarcodeEncodeResult}. */
export type BarcodeEncodeResult = LyraBarcodeEncodeResult;

/** Upper bound on variable-length symbology input to prevent unbounded SVG output. */
export const MAX_BARCODE_VALUE_LENGTH = 256;

const ASCII_DIGITS = /^[0-9]+$/;
const BARCODE_FORMAT_SET: ReadonlySet<string> = new Set(BARCODE_FORMATS);

// ---------------------------------------------------------------------------
// Code 128 (ISO/IEC 15417) — 106 data/control patterns (11 modules, 6 elements)
// plus stop pattern 106 (13 modules, 7 elements).
// ---------------------------------------------------------------------------
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312',
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112',
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412',
  '211214', '211232', '2331112',
];

const CODE128_CODE_C = 99;
const CODE128_CODE_B = 100;
const CODE128_START_B = 104;
const CODE128_START_C = 105;
const CODE128_STOP = 106;

// ---------------------------------------------------------------------------
// EAN / UPC (ISO/IEC 15420) — 7-module L, G, and R digit bit patterns.
// ---------------------------------------------------------------------------
const EAN_L_CODES: readonly string[] = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];

const EAN_G_CODES: readonly string[] = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];

const EAN_R_CODES: readonly string[] = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];

const EAN13_PARITY: readonly string[] = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

// ---------------------------------------------------------------------------
// Code 39 (ISO/IEC 16388) — 9 elements (5 bars, 4 spaces), 3 wide (3u) + 6 narrow (1u).
// ---------------------------------------------------------------------------
const CODE39_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';

const CODE39_PATTERNS: Readonly<Record<string, string>> = {
  '0': '111331311',
  '1': '311311113',
  '2': '113311113',
  '3': '313311111',
  '4': '111331113',
  '5': '311331111',
  '6': '113331111',
  '7': '111311313',
  '8': '311311311',
  '9': '113311311',
  A: '311113113',
  B: '113113113',
  C: '313113111',
  D: '111133113',
  E: '311133111',
  F: '113133111',
  G: '111113313',
  H: '311113311',
  I: '113113311',
  J: '111133311',
  K: '311111133',
  L: '113111133',
  M: '313111131',
  N: '111131133',
  O: '311131131',
  P: '113131131',
  Q: '111111333',
  R: '311111331',
  S: '113111331',
  T: '111131331',
  U: '331111113',
  V: '133111113',
  W: '333111111',
  X: '131131113',
  Y: '331131111',
  Z: '133131111',
  '-': '131111313',
  '.': '331111311',
  ' ': '133111311',
  $: '131313111',
  '/': '131311131',
  '+': '131113131',
  '%': '111313131',
  '*': '131131311',
};

// ---------------------------------------------------------------------------
// ITF-14 (GS1 Interleaved 2 of 5) — 5 elements per digit, 2 wide (3u) + 3 narrow (1u).
// ---------------------------------------------------------------------------
const ITF_DIGIT_PATTERNS: readonly string[] = [
  '11331', '31113', '13113', '33111', '11313',
  '31311', '13311', '11133', '31131', '13131',
];

// ---------------------------------------------------------------------------
// Codabar (ANSI/AIM BC3-1995) — 7 elements (4 bars, 3 spaces), narrow = 1u, wide = 3u.
// ---------------------------------------------------------------------------
const CODABAR_DATA_CHARS = new Set('0123456789-$:/.+');
const CODABAR_START_STOP = new Set(['A', 'B', 'C', 'D']);

const CODABAR_PATTERNS: Readonly<Record<string, string>> = {
  '0': '1111133',
  '1': '1111331',
  '2': '1113113',
  '3': '3311111',
  '4': '1131131',
  '5': '3111131',
  '6': '1311113',
  '7': '1311311',
  '8': '1331111',
  '9': '3113111',
  '-': '1113311',
  $: '1133111',
  ':': '3111313',
  '/': '3131113',
  '.': '3131311',
  '+': '1131313',
  A: '1133131',
  B: '1313113',
  C: '1113133',
  D: '1113331',
};

interface BitSegment {
  readonly bits: string;
  readonly guard?: boolean;
}

function errorResult(format: BarcodeFormat, reason: BarcodeErrorReason): BarcodeEncodeError {
  return Object.freeze({ ok: false, format, reason });
}

function fromWidths(
  format: BarcodeFormat,
  widths: number[],
  normalizedText: string,
): BarcodeEncodeSuccess {
  const bars: BarcodeBarRun[] = [];
  let cursor = 0;
  for (let i = 0; i < widths.length; i++) {
    const width = widths[i]!;
    if (i % 2 === 0) bars.push(Object.freeze({ x: cursor, width }));
    cursor += width;
  }
  return Object.freeze({
    ok: true,
    format,
    widths: Object.freeze(widths),
    bars: Object.freeze(bars),
    totalModules: cursor,
    normalizedText,
  });
}

function fromBitSegments(
  format: BarcodeFormat,
  segments: readonly BitSegment[],
  normalizedText: string,
): BarcodeEncodeSuccess {
  const widths: number[] = [];
  const bars: BarcodeBarRun[] = [];
  let cursor = 0;

  for (const { bits, guard } of segments) {
    let segIndex = 0;
    while (segIndex < bits.length) {
      const bit = bits[segIndex]!;
      let runEnd = segIndex + 1;
      while (runEnd < bits.length && bits[runEnd] === bit) runEnd++;
      const span = runEnd - segIndex;
      if (bit === '1') {
        bars.push(Object.freeze(guard ? { x: cursor, width: span, guard: true } : { x: cursor, width: span }));
      }
      widths.push(span);
      cursor += span;
      segIndex = runEnd;
    }
  }

  return Object.freeze({
    ok: true,
    format,
    widths: Object.freeze(widths),
    bars: Object.freeze(bars),
    totalModules: cursor,
    normalizedText,
  });
}

function pushPatternWidths(target: number[], pattern: string): void {
  for (let i = 0; i < pattern.length; i++) {
    target.push(pattern.charCodeAt(i) - 48);
  }
}

/**
 * Computes the standard GS1 Modulo-10 check digit for EAN-13 (12 data digits),
 * EAN-8 (7 data digits), UPC-A (11 data digits), and ITF-14 (13 data digits).
 * Weights alternate 3, 1, 3, 1, ... starting with weight 3 at the rightmost data digit.
 */
export function computeGs1CheckDigit(dataDigits: string): number {
  if (typeof dataDigits !== 'string' || !ASCII_DIGITS.test(dataDigits)) return 0;
  let sum = 0;
  for (let i = 0; i < dataDigits.length; i++) {
    const digit = dataDigits.charCodeAt(i) - 48;
    const weight = (dataDigits.length - 1 - i) % 2 === 0 ? 3 : 1;
    sum += digit * weight;
  }
  return (10 - (sum % 10)) % 10;
}

/** Computes the Code 39 Modulo-43 check character for a validated Code 39 string. */
export function computeCode39CheckChar(value: string): string {
  if (typeof value !== 'string') return '0';
  let sum = 0;
  for (let i = 0; i < value.length; i++) {
    const index = CODE39_ALPHABET.indexOf(value[i]!);
    if (index >= 0) sum += index;
  }
  return CODE39_ALPHABET[sum % 43]!;
}

function validateGs1Digits(
  value: string,
  format: BarcodeFormat,
  baseLength: number,
): { readonly ok: true; readonly digits: string } | BarcodeEncodeError {
  if (value.length === 0) return errorResult(format, 'empty');
  if (!ASCII_DIGITS.test(value)) return errorResult(format, 'invalid-characters');
  if (value.length !== baseLength && value.length !== baseLength + 1) {
    return errorResult(format, 'invalid-length');
  }
  const base = value.slice(0, baseLength);
  const expected = computeGs1CheckDigit(base);
  if (value.length === baseLength + 1 && value.charCodeAt(baseLength) - 48 !== expected) {
    return errorResult(format, 'invalid-checksum');
  }
  return { ok: true, digits: `${base}${expected}` };
}

function countLeadingDigits(value: string, start: number): number {
  let end = start;
  while (end < value.length) {
    const code = value.charCodeAt(end);
    if (code < 48 || code > 57) break;
    end++;
  }
  return end - start;
}

function encodeCode128(value: string): BarcodeEncodeResult {
  if (value.length === 0) return errorResult('code128', 'empty');
  if (value.length > MAX_BARCODE_VALUE_LENGTH) return errorResult('code128', 'invalid-length');
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return errorResult('code128', 'invalid-characters');
  }

  const initialDigits = countLeadingDigits(value, 0);
  let mode: 'B' | 'C' =
    (initialDigits === 2 && value.length === 2) || initialDigits >= 4 ? 'C' : 'B';
  const codes: number[] = [mode === 'C' ? CODE128_START_C : CODE128_START_B];

  let index = 0;
  while (index < value.length) {
    if (mode === 'C') {
      const digits = countLeadingDigits(value, index);
      if (digits >= 2) {
        codes.push((value.charCodeAt(index) - 48) * 10 + (value.charCodeAt(index + 1) - 48));
        index += 2;
      } else {
        codes.push(CODE128_CODE_B);
        mode = 'B';
      }
    } else {
      const digits = countLeadingDigits(value, index);
      const reachesEnd = index + digits === value.length;
      if (digits >= 4 && reachesEnd) {
        if (digits % 2 === 1) {
          codes.push(value.charCodeAt(index) - 32);
          index += 1;
        }
        codes.push(CODE128_CODE_C);
        mode = 'C';
      } else if (digits >= 6) {
        codes.push(CODE128_CODE_C);
        mode = 'C';
      } else {
        codes.push(value.charCodeAt(index) - 32);
        index += 1;
      }
    }
  }

  let checksum = codes[0]!;
  for (let i = 1; i < codes.length; i++) {
    checksum += i * codes[i]!;
  }
  codes.push(checksum % 103, CODE128_STOP);

  const widths: number[] = [];
  for (const code of codes) {
    pushPatternWidths(widths, CODE128_PATTERNS[code]!);
  }
  return fromWidths('code128', widths, value);
}

function encodeEan13(value: string): BarcodeEncodeResult {
  const validated = validateGs1Digits(value, 'ean13', 12);
  if (!validated.ok) return validated;
  const digits = validated.digits;
  const parity = EAN13_PARITY[digits.charCodeAt(0) - 48]!;

  let leftBits = '';
  for (let i = 1; i <= 6; i++) {
    const d = digits.charCodeAt(i) - 48;
    leftBits += parity[i - 1] === 'L' ? EAN_L_CODES[d]! : EAN_G_CODES[d]!;
  }
  let rightBits = '';
  for (let i = 7; i <= 12; i++) {
    rightBits += EAN_R_CODES[digits.charCodeAt(i) - 48]!;
  }

  return fromBitSegments(
    'ean13',
    [
      { bits: '101', guard: true },
      { bits: leftBits },
      { bits: '01010', guard: true },
      { bits: rightBits },
      { bits: '101', guard: true },
    ],
    digits,
  );
}

function encodeEan8(value: string): BarcodeEncodeResult {
  const validated = validateGs1Digits(value, 'ean8', 7);
  if (!validated.ok) return validated;
  const digits = validated.digits;

  let leftBits = '';
  for (let i = 0; i < 4; i++) {
    leftBits += EAN_L_CODES[digits.charCodeAt(i) - 48]!;
  }
  let rightBits = '';
  for (let i = 4; i < 8; i++) {
    rightBits += EAN_R_CODES[digits.charCodeAt(i) - 48]!;
  }

  return fromBitSegments(
    'ean8',
    [
      { bits: '101', guard: true },
      { bits: leftBits },
      { bits: '01010', guard: true },
      { bits: rightBits },
      { bits: '101', guard: true },
    ],
    digits,
  );
}

function encodeUpca(value: string): BarcodeEncodeResult {
  const validated = validateGs1Digits(value, 'upca', 11);
  if (!validated.ok) return validated;
  const digits = validated.digits;

  const firstDigitBits = EAN_L_CODES[digits.charCodeAt(0) - 48]!;
  let leftBits = '';
  for (let i = 1; i <= 5; i++) {
    leftBits += EAN_L_CODES[digits.charCodeAt(i) - 48]!;
  }
  let rightBits = '';
  for (let i = 6; i <= 10; i++) {
    rightBits += EAN_R_CODES[digits.charCodeAt(i) - 48]!;
  }
  const checkDigitBits = EAN_R_CODES[digits.charCodeAt(11) - 48]!;

  return fromBitSegments(
    'upca',
    [
      { bits: '101', guard: true },
      { bits: firstDigitBits, guard: true },
      { bits: leftBits },
      { bits: '01010', guard: true },
      { bits: rightBits },
      { bits: checkDigitBits, guard: true },
      { bits: '101', guard: true },
    ],
    digits,
  );
}

function encodeCode39(value: string, checkDigit: boolean): BarcodeEncodeResult {
  if (value.length === 0) return errorResult('code39', 'empty');
  if (value.length > MAX_BARCODE_VALUE_LENGTH) return errorResult('code39', 'invalid-length');
  for (let i = 0; i < value.length; i++) {
    if (!CODE39_ALPHABET.includes(value[i]!)) return errorResult('code39', 'invalid-characters');
  }

  const payload = checkDigit ? `${value}${computeCode39CheckChar(value)}` : value;
  const encoded = `*${payload}*`;
  const widths: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    if (i > 0) widths.push(1);
    pushPatternWidths(widths, CODE39_PATTERNS[encoded[i]!]!);
  }
  return fromWidths('code39', widths, payload);
}

function encodeItf14(value: string): BarcodeEncodeResult {
  const validated = validateGs1Digits(value, 'itf14', 13);
  if (!validated.ok) return validated;
  const digits = validated.digits;

  const widths: number[] = [1, 1, 1, 1];
  for (let i = 0; i < 14; i += 2) {
    const barPattern = ITF_DIGIT_PATTERNS[digits.charCodeAt(i) - 48]!;
    const spacePattern = ITF_DIGIT_PATTERNS[digits.charCodeAt(i + 1) - 48]!;
    for (let j = 0; j < 5; j++) {
      widths.push(barPattern.charCodeAt(j) - 48, spacePattern.charCodeAt(j) - 48);
    }
  }
  widths.push(3, 1, 1);
  return fromWidths('itf14', widths, digits);
}

function encodeCodabar(value: string): BarcodeEncodeResult {
  if (value.length === 0) return errorResult('codabar', 'empty');
  if (value.length > MAX_BARCODE_VALUE_LENGTH) return errorResult('codabar', 'invalid-length');

  const first = value[0]!;
  const last = value[value.length - 1]!;
  const hasStart = CODABAR_START_STOP.has(first);
  const hasStop = CODABAR_START_STOP.has(last);

  let encoded: string;
  if (hasStart && hasStop) {
    if (value.length < 3) return errorResult('codabar', 'invalid-length');
    for (let i = 1; i < value.length - 1; i++) {
      if (!CODABAR_DATA_CHARS.has(value[i]!)) return errorResult('codabar', 'invalid-characters');
    }
    encoded = value;
  } else if (hasStart || hasStop) {
    return errorResult('codabar', 'invalid-characters');
  } else {
    for (let i = 0; i < value.length; i++) {
      if (!CODABAR_DATA_CHARS.has(value[i]!)) return errorResult('codabar', 'invalid-characters');
    }
    encoded = `A${value}A`;
  }

  const widths: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    if (i > 0) widths.push(1);
    pushPatternWidths(widths, CODABAR_PATTERNS[encoded[i]!]!);
  }
  return fromWidths('codabar', widths, value);
}

/**
 * Encodes `value` into a 1D barcode symbol using the requested `format`.
 * Returns a frozen success object with exact bar runs and canonical text, or a frozen structured
 * error (`empty`, `invalid-characters`, `invalid-length`, or `invalid-checksum`).
 */
export function encodeBarcode(
  value: string,
  format: BarcodeFormat = 'code128',
  options?: BarcodeEncodeOptions,
): BarcodeEncodeResult {
  if (typeof value !== 'string') {
    const safeFormat = typeof format === 'string' && BARCODE_FORMAT_SET.has(format) ? format : 'code128';
    return errorResult(safeFormat, 'invalid-characters');
  }
  switch (format) {
    case 'code128':
      return encodeCode128(value);
    case 'ean13':
      return encodeEan13(value);
    case 'ean8':
      return encodeEan8(value);
    case 'upca':
      return encodeUpca(value);
    case 'code39': {
      const checkDigit = isPlainDataRecord(options) && readOwnDataValue(options, 'checkDigit') === true;
      return encodeCode39(value, checkDigit);
    }
    case 'itf14':
      return encodeItf14(value);
    case 'codabar':
      return encodeCodabar(value);
    default:
      return errorResult('code128', 'invalid-characters');
  }
}
