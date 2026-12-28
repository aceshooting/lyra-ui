import assert from 'node:assert/strict';
import test from 'node:test';
import { editableNumber, editableText, interpretText, type InputContext } from './cell-input.js';
import { classifyFormat, dateToSerial, NumberDisplay, scaleDecimal, serialToDate, type NumberFormat } from './number-display.js';

const context = (locale = 'en', date1904 = false): InputContext => ({ display: new NumberDisplay(locale, date1904), date1904, hasSheet: () => false });
const show = (value: number, code: string, locale = 'en') => new NumberDisplay(locale, false).show(value, classifyFormat(code)).replace(/[\u00a0\u202f]/g, ' ');
const read = (text: string, code = 'General', locale = 'en') => { const result = interpretText(text, classifyFormat(code), context(locale)); return result.ok ? result.value : result.code; };

test('number formats show what a spreadsheet program shows', () => {
  const cases: readonly [number, string, string][] = [
    [1234.5, 'General', '1234.5'], [0.1 + 0.2, 'General', '0.3'], [1e20, 'General', '1E20'], [1e-10, '', '1E-10'], [1.005, '0.00', '1.01'], [1234567.891, '#,##0.00', '1,234,567.89'], [5, '000', '005'], [0.5, '0.0#', '0.5'], [0.123, '0.0%', '12.3%'],
    [-1234.5, '#,##0.0;(#,##0.0)', '(1,234.5)'], [0, '0;-0;"none"', 'none'], [0, '0;-0', '0'], [-5, '0', '-5'], [1234, '0.00E+00', '1.23E+03'], [0.00012, '0.0E+00', '1.2E-04'], [5, '"EUR" 0.00', 'EUR 5.00'], [5, '[$€-407] #,##0', '€ 5'],
    [5, '[Red]0_);\\-0', '5'], [5, '0*-', '5'], [7, '"text"', 'text'], [1.5, '# ?/?', '1.5'], [1500, '0,', '1500'], [5, '[>3]0', '5'], [5, '"open', '5'], [5, '0;0;0;0;0', '5'], [-5, '0;# ?/?', '-5'], [5, '0 0', '5'], [5, '#.##E+0', '5'], [5, '@', '5'], [5, '[h]:mm', '5'], [5, '[open', '5'],
  ];
  for (const [value, code, shown] of cases) assert.equal(show(value, code), shown, code);
  assert.equal(show(1234.5, '#,##0.00', 'de'), '1.234,50');
  assert.equal(show(1234.5, '#,##0.0', 'fr'), '1 234,5');
});

test('dates and times are shown from their parts', () => {
  const moment = 46381 + (15 * 3600 + 4 * 60 + 5) / 86_400;
  const cases: Record<string, string> = { 'yyyy-mm-dd': '2026-12-25', 'd/m/yy': '25/12/26', 'dddd, d mmmm yyyy': 'Friday, 25 December 2026', 'ddd d mmm': 'Fri 25 Dec', 'hh:mm:ss': '15:04:05', 'h:mm AM/PM': '3:04 PM', 'h:mm A/P': '3:04 P', 'mm:ss': '04:05',
    'yyyy\\-mm\\-dd\\Thh:mm': '2026-12-25T15:04', 'mm/dd/yyyy;@': '12/25/2026', '[$-409]d.m.yyyy': '25.12.2026' };
  for (const [code, shown] of Object.entries(cases)) assert.equal(show(moment, code), shown, code);
  for (const code of ['mm:ss.0', 'yyyyy', 'hhh', 'd a', 'dq']) assert.equal(show(1.5, code), '1.5', code);
  assert.deepEqual([show(0.5, 'h:mm'), show(-1, 'h:mm'), show(-1, 'yyyy'), show(60, 'yyyy')], ['12:00', '-1', '-1', '60']);
  const short: NumberFormat = { kind: 'short-date' };
  assert.deepEqual([new NumberDisplay('en', false).show(46381, short), new NumberDisplay('de', false).show(46381, short), new NumberDisplay('en', false).show(-3, short), new NumberDisplay('en', true).show(0, short)], ['12/25/2026', '25.12.2026', '-3', '1/1/1904']);
  assert.equal(new NumberDisplay('de', false).show(moment, { kind: 'short-date', time: true }), '25.12.2026, 15:04');
});

test('dates convert in both date systems, around the day that never was', () => {
  assert.deepEqual(['1900-01-01', '1900-02-28', '1900-03-01', '1970-01-01', '9999-12-31'].map(date => dateToSerial(date, false)), [1, 59, 61, 25_569, 2_958_465]);
  assert.deepEqual(['1904-01-01', '1904-01-02', '1903-12-31'].map(date => dateToSerial(date, true)), [0, 1, null]);
  for (const date of ['1899-12-31', '2026-02-29', '2026-13-01', '2026-1-1', '2026-01-01T24:00', '2026-01-01T10:60', '2026-01-01T10:00:60', 'x', '']) assert.equal(dateToSerial(date, false), null, date);
  assert.deepEqual([serialToDate(1.5, false), serialToDate(61 + 1 / 86_400, false), serialToDate(60, false), serialToDate(0, false), serialToDate(2_958_466, false), serialToDate(NaN, false)], ['1900-01-01T12:00', '1900-03-01T00:00:01', null, null, null, null]);
});

test('decimal text is scaled without rounding', () => {
  assert.deepEqual([scaleDecimal('0.07', 2), scaleDecimal('1.5e-7', 2), scaleDecimal('-12', -2), scaleDecimal('1e21', 0), scaleDecimal('0', 2), scaleDecimal('5e-900', 0)], ['7', '0.000015', '-0.12', '1000000000000000000000', '0', '5e-900']);
});

test('typed text becomes the value a spreadsheet program would store', () => {
  const cases: Record<string, unknown> = {
    '': null, 'abc': 'abc', '12': 12, ' 12 ': 12, '-1.5': -1.5, '−2': -2, '+3': 3, '.5': 0.5, '5.': 5, '1,234.5': 1234.5, '1,23': '1,23', '12,34,567': 1234567, '1e3': 1000, '1E-2': 0.01, '1e999': '1e999', '50%': 0.5, '7 %': 0.07, '-0': 0, '1.2.3': '1.2.3', '2.1.12': '2.1.12', '25.12.2026': '25.12.2026', '.': '.', '-': '-',
    'true': true, 'FALSE': false, '#n/a': { error: '#N/A' }, '#nope': '#nope', '\'12': '12', '\'': '', '=1+1': { formula: '1+1' }, '=': '=', '=1+': 'invalid-formula', '=RTD(1)': 'unsafe-formula', '1234567890123456': '1234567890123456', '007': 7, '0000000000000000012': 12,
    '2026-12-25': { date: '2026-12-25' }, '2026-2-3 4:05': { date: '2026-02-03T04:05' }, '2026-02-03T04:05:06': { date: '2026-02-03T04:05:06' }, '2026-02-30': '2026-02-30', '12/25/2026': { date: '2026-12-25' }, '1/2/29': { date: '2029-01-02' }, '1/2/30': { date: '1930-01-02' }, '25/12/2026': '25/12/2026',
    '1/2': '1/2', '1/2/345': '1/2/345', '10:30': '10:30', 'a\r\nb\rc': 'a\nb\nc', ['9'.repeat(70)]: '9'.repeat(70), 'x\ny': 'x\ny', '\u200e12': 12,
  };
  for (const [text, value] of Object.entries(cases)) assert.deepEqual(read(text), value, JSON.stringify(text));
  assert.equal(read('x'.repeat(32_768)), 'resource-limit');
  assert.deepEqual([read('12', '@'), read('=1', '@'), read('\'12', '@')], ['12', '=1', '12']);
  assert.deepEqual([read('10', '0%'), read('0.1', '0%'), read('10%', '0%'), read('150', '0.0%')], [0.1, 0.1, 0.1, 1.5]);
  assert.deepEqual([read('12:00', 'h:mm'), read('06:00:00', 'h:mm'), read('25:00', 'h:mm'), read('12:00', 'yyyy-mm-dd h:mm')], [0.5, 0.25, '25:00', '12:00']);
});

test('typed text follows the locale', () => {
  assert.deepEqual([read('1.234,5', 'General', 'de'), read('1,5', 'General', 'de'), read('1.5', 'General', 'de'), read('25.12.2026', 'General', 'de'), read('25.12.26', 'General', 'de')], [1234.5, 1.5, '1.5', { date: '2026-12-25' }, { date: '2026-12-25' }]);
  assert.deepEqual([read('1 234,5', 'General', 'fr'), read('1\u202f234', 'General', 'fr'), read('1\'234.5', 'General', 'de-CH'), read('2026. 12. 25.', 'General', 'ko')], [1234.5, 1234, 1234.5, { date: '2026-12-25' }]);
  assert.deepEqual(['en-GB', 'fr', 'de', 'fi'].map(locale => read('2.1.12', 'General', locale)), ['2.1.12', '2.1.12', { date: '2012-01-02' }, { date: '2012-01-02' }]);
  const arabic = new NumberDisplay('ar-EG', false);
  assert.equal(read(new Intl.NumberFormat('ar-EG').format(1234.5), 'General', 'ar-EG'), 1234.5);
  assert.equal(arabic.digits.length, 10);
});

test('editing text reads back as the same value', () => {
  const own = context('de'), round = (value: number, code: string) => { const format = classifyFormat(code), text = editableNumber(value, format, own), back = interpretText(text, format, own); return [text, back.ok && back.value]; };
  assert.deepEqual(round(1234.5, '0'), ['1234,5', 1234.5]);
  assert.deepEqual(round(0.07, '0%'), ['7%', 0.07]);
  assert.deepEqual(round(46381.5, 'dd.mm.yyyy'), ['2026-12-25 12:00', { date: '2026-12-25T12:00' }]);
  assert.deepEqual(round(0.5, 'h:mm'), ['12:00:00', 0.5]);
  assert.deepEqual(round(1 / 3, 'h:mm:ss'), ['08:00:00', 1 / 3]);
  assert.deepEqual(round(-3, 'yyyy'), ['-3', -3]);
  const text = (value: string, code = 'General') => editableText(value, classifyFormat(code), own);
  assert.deepEqual(['abc', '12', '=1', '\'x', '', 'wahr', 'true', '1.1.2020'].map(value => text(value)), ['abc', '\'12', '\'=1', '\'\'x', '\'', 'wahr', '\'true', '\'1.1.2020']);
  assert.deepEqual([text('12', '@'), text('\'x', '@'), text('=1', '@')], ['12', '\'\'x', '=1']);
});

test('extreme number formats, scientific overflow and year-10000 rounding never throw or corrupt dates', () => {
  assert.doesNotThrow(() => show(1.23, `0.${'0'.repeat(25)}E+00`));
  const padded = show(1.23, `0.0E+${'0'.repeat(40)}`);
  assert.ok(padded.length < 30, `exponent padding must be bounded: ${padded}`);
  assert.equal(show(1e307, '0.00E+00%'), '1E307');
  assert.equal(show(-1e307, '0.00E+00%;(0.00E+00%)'), '-1E307');
  assert.equal(serialToDate(2_958_465.999999, false), null);
  assert.equal(serialToDate(2_957_003.999999, true), null);
  assert.equal(show(2_958_465.999999, 'yyyy-mm-dd'), '2958465.999999');
});

test('date formats localize digits and day periods', () => {
  const moment = 46381 + (15 * 3600 + 4 * 60 + 5) / 86_400;
  const morning = 46381 + (3 * 3600 + 4 * 60 + 5) / 86_400;
  const arabic = new NumberDisplay('ar-EG', false);
  const shownArabic = arabic.show(moment, classifyFormat('yyyy-mm-dd h:mm AM/PM'));
  assert.ok(!/[0-9]/.test(shownArabic), `expected localized digits in ${shownArabic}`);
  assert.ok(!/\b(?:AM|PM)\b/.test(shownArabic), `expected localized day period in ${shownArabic}`);
  const japanese = new NumberDisplay('ja', false);
  const jaAm = japanese.show(morning, classifyFormat('h:mm A/P'));
  const jaPm = japanese.show(moment, classifyFormat('h:mm A/P'));
  assert.notEqual(jaAm, jaPm, 'short day periods must remain distinct across AM and PM');
});

test('overlong format codes, mixed invalid/valid number sections, and non-finite display values fall back safely', () => {
  assert.deepEqual(classifyFormat('0'.repeat(1_025)), { kind: 'plain' });
  const mixed = classifyFormat('# ?/?;0');
  assert.equal(mixed.kind, 'number');
  if (mixed.kind === 'number') assert.equal(mixed.percent, false);
  const display = new NumberDisplay('en', false);
  assert.equal(display.show(Number.NaN, { kind: 'general' }), 'NaN');
  assert.equal(display.show(Number.POSITIVE_INFINITY, { kind: 'general' }), 'Infinity');
});
