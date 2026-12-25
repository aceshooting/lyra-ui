import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { changedParts, partText, readSheet } from '../../test/xlsx-compare.js';
import { everything, zip } from '../../test/xlsx-fixtures.js';
import { cellAt, openSession, savedBytes } from '../../test/xlsx-session.js';
import { columnIndex, parseXlsxCellName, xlsxCellName, xlsxColumnName } from './address.js';
import { AreaIndex } from './area-index.js';
import { editableNumber, editableText, interpretText } from './cell-input.js';
import { checkFormula } from './formula-policy.js';
import { shiftFormula, tokenizeFormula } from './formula-tokens.js';
import { classifyFormat, NumberDisplay } from './number-display.js';
import { decodeCellText, encodeCellText } from './xml-scan.js';

const coreRequire = createRequire(createRequire(import.meta.url).resolve('@aceshooting/lyra-ui/package.json'));
const fc = coreRequire('fast-check');
const { propertyRuns } = coreRequire('./test/property-options.ts');
const run = (arbitraries: readonly unknown[], check: (...values: never[]) => unknown, runs?: number): Promise<void> => fc.assert(fc.asyncProperty(...arbitraries, async (...values: never[]) => { await check(...values); }), propertyRuns(runs));
const column = fc.nat(16_383), rowIndex = fc.nat(1_048_575), text = fc.oneof(fc.string({ unit: 'binary', maxLength: 30 }), fc.string({ maxLength: 30 }));

test('column letters and cell names read back', async () => {
  await run([column, rowIndex], (own: number, row: number) => {
    assert.equal(columnIndex(xlsxColumnName(own)), own);
    assert.deepEqual(parseXlsxCellName(xlsxCellName({ row, column: own })), { row, column: own });
  });
});

const piece = fc.oneof(fc.constantFrom('A1', '$B$2', 'C$3:$D4', 'A:B', '3:4', 'Data!A1', '\'a b\'!B2', '"A1""B2"', 'SUM(', ')', ',', '+', '#REF!', '[x]', '{1;2}', ' ', '\'', '"', '1.5', 'Rate', 'TRUE', '|', '!'), fc.string({ maxLength: 4 }));
test('tokens cover any text without gaps, and any text gets an answer', async () => {
  await run([fc.array(piece, { maxLength: 12 })], (pieces: string[]) => {
    const formula = pieces.join(''), tokens = tokenizeFormula(formula);
    assert.equal(tokens.map(token => formula.slice(token.start, token.end)).join(''), formula);
    const checked = checkFormula(formula, name => name === 'Data');
    // What is accepted once is accepted again, unchanged.
    if (checked.ok) assert.deepEqual(checkFormula(checked.formula, name => name === 'Data'), checked);
  });
});

test('moving a formula there and back changes nothing', async () => {
  const cell = fc.tuple(fc.boolean(), fc.integer({ min: 50, max: 600 }), fc.boolean(), fc.integer({ min: 50, max: 600 })).map(([a, c, b, r]: [boolean, number, boolean, number]) => `${a ? '$' : ''}${xlsxColumnName(c)}${b ? '$' : ''}${r}`);
  await run([fc.array(cell, { minLength: 1, maxLength: 4 }), fc.integer({ min: -40, max: 40 }), fc.integer({ min: -40, max: 40 })], (cells: string[], rows: number, columns: number) => {
    const formula = `SUM(${cells.join(',')},"${cells[0]}")`, moved = shiftFormula(formula, rows, columns);
    assert(moved);
    assert.equal(shiftFormula(moved, -rows, -columns), formula);
  });
});

test('cell text survives the file format', async () => {
  await run([text], (value: string) => { assert.equal(decodeCellText(encodeCellText(value).replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')), value); });
});

test('the text of an editing field reads back as the value, in every locale and format', async () => {
  const locales = ['en', 'de', 'fr', 'de-CH', 'ar-EG', 'hi-IN', 'sv', 'pt-PT'].map(locale => ({ display: new NumberDisplay(locale, false), date1904: false, hasSheet: () => false }));
  const formats = ['General', '0.00', '0%', '#,##0', '@'].map(classifyFormat), number = fc.oneof(fc.integer(), fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e14, max: 1e14 }), fc.constantFrom(0.07, 0.1, 1e-7, 123456.789));
  await run([number, text, fc.constantFrom(...locales), fc.constantFrom(...formats)], (value: number, own: string, context: (typeof locales)[number], format: (typeof formats)[number]) => {
    if (format.kind !== 'text') assert.deepEqual(interpretText(editableNumber(value, format, context), format, context), { ok: true, value: value || 0 });
    const line = own.replace(/\r\n?/g, '\n');
    assert.deepEqual(interpretText(editableText(line, format, context), format, context), { ok: true, value: line === '' ? '' : line });
  });
});

test('the rectangle index finds what a plain search finds', async () => {
  const area = fc.tuple(fc.nat(300), fc.nat(40), fc.nat(300), fc.nat(40)).map(([row, own, rows, columns]: number[]) => ({ startRow: row!, startColumn: own!, endRow: row! + rows!, endColumn: own! + columns! }));
  await run([fc.array(area, { maxLength: 20 }), fc.nat(600), fc.nat(80)], (areas: { startRow: number; startColumn: number; endRow: number; endColumn: number }[], row: number, own: number) => {
    const index = new AreaIndex();
    areas.forEach((one, id) => index.add(one, id));
    assert.equal(index.first(row, own), areas.findIndex(one => row >= one.startRow && row <= one.endRow && own >= one.startColumn && own <= one.endColumn));
  });
});

test('a coarse area may cover more cells, never fewer, and areas outside the index are left out', async () => {
  const wide = { startRow: 1, startColumn: 1, endRow: 131_070, endColumn: 1_022 }, coarse = new AreaIndex(), exact = new AreaIndex();
  coarse.add(wide, 0, true); exact.add(wide, 0);
  assert.ok(coarse.entries < exact.entries);
  assert.deepEqual([coarse.first(1, 1), coarse.first(131_070, 1_022), coarse.first(0, 1), exact.first(0, 1), exact.first(1, 0)], [0, 0, -1, -1, -1]);
  exact.add({ startRow: 131_072, startColumn: 0, endRow: 131_073, endColumn: 0 }, 1);
  assert.equal(exact.first(131_071, 0), -1);
});

const before = zip(everything(true)), parts = ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'];
/** Parts that some edit may change: the sheets, the calculation flag and chain, and the list of cell formats. */
const allowed = new Set([...parts, 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', '[Content_Types].xml', 'xl/styles.xml']);
const value = fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), text, fc.constantFrom({ formula: 'SUM(B2:B6)' }, { formula: 'Data!A1' }, { date: '2026-12-25' }, { error: '#N/A' }));
const step = fc.oneof({ weight: 5, arbitrary: fc.array(fc.record({ sheet: fc.nat(1), row: fc.nat(12), column: fc.nat(7), value }), { maxLength: 5 }) }, { weight: 1, arbitrary: fc.constantFrom('undo', 'redo') });
test('any set of edits leaves every untouched part and cell as it was', async () => {
  await run([fc.array(step, { minLength: 1, maxLength: 6 })], async (steps: ('undo' | 'redo' | { sheet: number; row: number; column: number; value: never }[])[]) => {
    const session = await openSession(before), touched = new Set<string>();
    for (const own of steps) {
      const result = own === 'undo' ? session.undo() : own === 'redo' ? session.redo() : session.setCells(own);
      if (result.ok) for (const cell of result.value.cells) touched.add(`${cell.sheet}:${xlsxCellName(cell)}`);
    }
    const after = await savedBytes(session), { changed, removed, added } = changedParts(before, after);
    assert.deepEqual(changed.filter(name => !allowed.has(name)), []);
    assert.deepEqual([added, removed.filter(name => name !== 'xl/calcChain.xml')], [[], []]);
    const again = await openSession(after);
    for (const [sheet, part] of parts.entries()) {
      const old = readSheet(partText(before, part)), now = readSheet(partText(after, part));
      const rest = (own: typeof old) => own.rest.filter(entry => !/^(?:dimension|row) /.test(entry));
      assert.deepEqual(rest(now), rest(old));
      for (const [name, cell] of old.cells) {
        if (touched.has(`${sheet}:${name}`)) continue;
        // A cell that shared the text of a replaced formula gets its own; the comparison below covers what it says.
        const ungrouped = cell.formula?.attributes['t'] === 'shared' && now.cells.get(name)?.formula?.attributes['t'] === undefined;
        assert.deepEqual(ungrouped ? { ...now.cells.get(name), formula: cell.formula } : now.cells.get(name), cell, name);
      }
      for (const name of new Set([...old.cells.keys(), ...now.cells.keys()])) {
        const mine = cellAt(session, name, sheet), theirs = cellAt(again, name, sheet);
        assert.deepEqual([theirs?.value ?? null, theirs?.display ?? '', theirs?.editText ?? ''], [mine?.value ?? null, mine?.display ?? '', mine?.editText ?? ''], name);
      }
    }
  }, 120);
});
