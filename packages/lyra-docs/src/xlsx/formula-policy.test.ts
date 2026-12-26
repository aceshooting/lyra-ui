import assert from 'node:assert/strict';
import test from 'node:test';
import { xlsxColumnName, columnIndex, parseArea, areaName, parseXlsxCellName, xlsxCellName } from './address.js';
import { checkFormula, readableFormula } from './formula-policy.js';
import { shiftFormula, tokenizeFormula } from './formula-tokens.js';

const hasSheet = (name: string) => ['data', 'it\'s', 'my sheet'].includes(name.toLowerCase());
const check = (text: string) => { const result = checkFormula(text, hasSheet); return result.ok ? result.formula : result.code; };

test('complete formulas are accepted and stored the way files store them', () => {
  const cases: Record<string, string> = {
    'sum(a1:b2)': 'SUM(A1:B2)', ' 1 + 2 ': '1 + 2', '-A1%^2': '-A1%^2', '+-+1': '+-+1', '"a""b"&true': '"a""b"&TRUE', 'IF(A1,,2)': 'IF(A1,,2)', 'IF(A1,)': 'IF(A1,)', 'NOW()': 'NOW()',
    '$a$1:b$2': '$A$1:B$2', 'a:c': 'A:C', '1:$3': '1:$3', 'data!a1': 'data!A1', '\'My Sheet\'!a1:b2': '\'My Sheet\'!A1:B2', '\'It\'\'s\'!A1': '\'It\'\'s\'!A1', 'Rate*2': 'Rate*2', '#N/A': '#N/A', '1.5e-3+.5': '1.5e-3+.5',
    '{1,"a";-2,TRUE}': '{1,"a";-2,TRUE}', 'SUM((A1,B2))': 'SUM((A1,B2))', 'A1<>B1': 'A1<>B1', 'A1<=1=TRUE': 'A1<=1=TRUE', 'LOG10(1)': 'LOG10(1)', 'xlookup(1,A:A,B:B)': '_xlfn.XLOOKUP(1,A:A,B:B)', 'STDEV.S(A1)': '_xlfn.STDEV.S(A1)',
    '_xlfn.CONCAT(A1)': '_xlfn.CONCAT(A1)', 'MyOwn(1)': 'MYOWN(1)', 'SUM(\nA1)': 'SUM(\nA1)', 'data!Rate': 'data!Rate', 'SUM(A1:INDEX(A:A,3))': 'SUM(A1:INDEX(A:A,3))',
  };
  for (const [typed, stored] of Object.entries(cases)) assert.equal(check(typed), stored, typed);
});

test('incomplete or unreadable formulas are refused', () => {
  for (const text of ['', ' ', '1+', '*1', '(1', '1)', '()', '(1,)', '1 2', 'A1 B1', 'SUM(A1', 'SUM A1)', '"open', '\'open', 'F(1;2)', '{1,2', '{A1}', '{1;1,2}', '{}', '{--1}', '{-"a"}', '{1 2}', '1,2', ',', '1..2', '&', 'A1,', '~1', '#', '#NOPE!', 'Gone!A1', '\'Gone\'!A1',
    'a\u0001', 'a\ud800', '%', '1;2', '}', '{1}{2}', 'SUM(1)(2)', '"a""', `${'('.repeat(65)}1${')'.repeat(65)}`, `"${'x'.repeat(8_192)}"`, `${'xlookup(1,1,1)+'.repeat(500)}1`]) assert.equal(check(text), 'invalid-formula', JSON.stringify(text.slice(0, 40)));
});

test('formulas that reach outside the workbook are refused', () => {
  for (const text of ['WEBSERVICE("https://example.com")', 'webservice(A1)', '_xlfn.WEBSERVICE(A1)', '1+IF(A1,RTD("a","b"),2)', 'cmd|\'/c calc\'!A0', '\'cmd|x\'!A1', 'CALL("a","b")', 'REGISTER.ID("a","b")', '[1]Data!A1', '\'[Book.xlsx]Data\'!A1',
    '\'C:\\dir\\[Book.xlsx]Data\'!A1', '[Book.xlsx]Data!A1', '\'https://example.com/x\'!A1', '_xll.THING(1)', '_xlfn._xll.THING(1)', '_xludf.CUSTOM(1)', '_xlfn._xludf.CUSTOM(1)', 'CUBEVALUE("a")', 'PY(1)', '_xlfn._xlws.PY(1)', '_xlws.PY(1)', '_XLWS.WEBSERVICE("https://example.com")', '_xlfn._xlfn.WEBSERVICE("https://example.com")', 'IMAGE("https://example.com")', '[1]!Name']) assert.equal(check(text), 'unsafe-formula', text);
});

test('formulas this editor cannot store correctly are refused as unsupported', () => {
  for (const text of ['FILTER(A:A,B:B)', '_xlfn._xlws.SORT(A:A)', '_xlws.SORT(A:A)', '_XLWS.FILTER(A:A,B:B)', 'LET(x,1,x)', 'LAMBDA(x,x)(1)', 'UNIQUE(A:A)', 'Table1[Amount]', 'SUM(Table1[[#All],[A]])', 'A1#', '@A1', 'SUM(Data:Other!A1)', 'SUM(Data :Other!A1)', 'SUM(Data: Other!A1)', 'SUM(Data : Other!A1)', 'SUM(\'Data:Other\'!A1)', 'data!Own(1)']) assert.equal(check(text), 'unsupported-formula', text);
});

test('stored prefixes are canonicalized to lower case with upper-case function names', () => {
  assert.equal(check('_XLFN.concat(A1)'), '_xlfn.CONCAT(A1)');
  assert.equal(check('_XLFN._XLWS.custom(A1)'), '_xlfn._xlws.CUSTOM(A1)');
  assert.equal(check('_XLWS.custom(A1)'), '_xlws.CUSTOM(A1)');
});

test('stored prefixes are hidden from people, and only where they come back', () => {
  assert.equal(readableFormula('_xlfn.CONCAT(A1,"_xlfn.CONCAT")+_xlfn.SOMETHINGNEW(1)'), 'CONCAT(A1,"_xlfn.CONCAT")+_xlfn.SOMETHINGNEW(1)');
  assert.equal(readableFormula('_xlfn._xlws.SORT(A:A)+SUM(1)'), 'SORT(A:A)+SUM(1)');
  assert.equal(readableFormula('SUM(1)'), 'SUM(1)');
});

test('tokens name what they are', () => {
  const kinds = (text: string) => tokenizeFormula(text).map(token => token.kind).join(' ');
  assert.equal(kinds('IF(A1>=1.5,"x",#REF!)&{1;TRUE} '), 'function open reference operator number comma text comma error close operator open-array number semicolon boolean close-array space');
  assert.equal(kinds('A1048577+XFE1+LOG10+A1B'), 'name operator name operator reference operator name');
  assert.equal(kinds('XFE:XFE+1048577:1048577'), 'name operator name operator number operator number');
  assert.equal(kinds('A1!B2'), 'reference');
  assert.equal(tokenizeFormula('A1!B2')[0]!.sheet, 'A1');
  assert.equal(kinds('Data!\'x\'.\u00a7[a'), 'unknown unknown unknown unknown unknown');
  assert.equal(kinds('T[\'[a]'), 'name bracket');
});

test('references move with their cell, and fixed parts stay', () => {
  assert.equal(shiftFormula('A1+$A1+A$1+$A$1+A:B+$A:B+1:2+$1:2+"A1"+Data!C3', 2, 1), 'B3+$A3+B$1+$A$1+B:C+$A:C+3:4+$1:4+"A1"+Data!D5');
  assert.equal(shiftFormula('a1+b2', 0, 0), 'a1+b2');
  assert.equal(shiftFormula('A1', -1, 0), null);
  assert.equal(shiftFormula('A1:XFD1', 0, 1), null);
});

test('cell names and areas', () => {
  assert.deepEqual([0, 25, 26, 701, 702, 16_383].map(xlsxColumnName), ['A', 'Z', 'AA', 'ZZ', 'AAA', 'XFD']);
  assert.deepEqual([-1, 16_384, 1.5, NaN].map(xlsxColumnName), ['', '', '', '']);
  assert.deepEqual(['a', 'XFD', 'XFE', 'AAAA', '1', ''].map(columnIndex), [0, 16_383, -1, -1, -1, -1]);
  assert.deepEqual([parseXlsxCellName('$b$3'), parseXlsxCellName('B0'), parseXlsxCellName('A1048577'), parseXlsxCellName('XFE1')], [{ row: 2, column: 1 }, null, null, null]);
  assert.deepEqual([xlsxCellName({ row: 1_048_576, column: 0 }), xlsxCellName({ row: -1, column: 0 }), xlsxCellName({ row: 2, column: 1 })], ['', '', 'B3']);
  assert.deepEqual(['B2:A1', 'C3', 'A:B', '2:1', '$A:$B'].map(text => areaName(parseArea(text)!)), ['A1:B2', 'C3', 'A1:B1048576', 'A1:XFD2', 'A1:B1048576']);
  assert.deepEqual(['A', 'A1:', 'A1:B2:C3', 'A:1', '1048577:1', '1'].map(parseArea), [null, null, null, null, null, null]);
});

test('tokenizer handles sheet-qualified errors and invalid quoted-sheet operands', () => {
  const errTokens = tokenizeFormula('Data!#REF!');
  assert.equal(errTokens.some(t => t.kind === 'error'), true);
  const badQuoted = tokenizeFormula("'My Sheet'!+1");
  assert.equal(badQuoted[0]?.kind, 'unknown');
});
