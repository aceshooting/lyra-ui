import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPrintableHtml, exportableNodes, exportViewData, toCsv, toCsvBundle } from './data-export.js';
import type { LyraGenNode, LyraGenView } from './types.js';

const wrap = (...children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'root', type: 'stack', children } } as LyraGenView);
const stat = (id: string, label: string): LyraGenNode => ({ id, type: 'stat', props: { label, value: 1 } } as LyraGenNode);
const ok = <T>(result: { ok: boolean; value?: T }): T => { assert.equal(result.ok, true); return (result as { value: T }).value; };

test('suggested file names stay unique when a title slugs to an already numbered name', () => {
  const names = exportableNodes(wrap(stat('a', 'Sales'), stat('b', 'Sales'), stat('c', 'Sales 2'), stat('d', 'Sales 2'))).map(node => node.suggestedFilename);
  assert.deepEqual(names, ['sales.csv', 'sales-2.csv', 'sales-2-2.csv', 'sales-2-3.csv']);
  assert.equal(new Set(names).size, names.length);
});

test('suggested file names never use a Windows reserved device stem', () => {
  const titles = ['CON', 'nul', 'Prn', 'aux', 'COM1', 'lpt9', 'com0', 'com10', 'console'];
  const names = exportableNodes(wrap(...titles.map((title, index) => stat(`n${index}`, title)))).map(node => node.suggestedFilename);
  assert.deepEqual(names, ['con-data.csv', 'nul-data.csv', 'prn-data.csv', 'aux-data.csv', 'com1-data.csv', 'lpt9-data.csv', 'com0-data.csv', 'com10.csv', 'console.csv']);
  assert.deepEqual(exportableNodes(wrap(stat('x', 'CON'), stat('y', 'con data'))).map(node => node.suggestedFilename), ['con-data.csv', 'con-data-2.csv']);
});

test('caps clamp to hard ceilings: Infinity or a non-positive value keeps the default, a huge one is bounded', async () => {
  const many = wrap(...Array.from({ length: 300 }, (_, index) => stat(`s${index}`, `S${index}`)));
  assert.equal(exportViewData(many, undefined, { maxTables: Number.POSITIVE_INFINITY }).ok, false, 'Infinity falls back to the 256-table default');
  assert.equal(exportViewData(wrap(stat('one', 'One')), undefined, { maxTables: -1 }).ok, true, 'a negative cap falls back to the default');
  assert.equal(exportViewData(wrap(stat('one', 'One')), undefined, { maxCells: 0 }).ok, true, 'a zero cap falls back to the default');
  const long: LyraGenNode = { id: 'spark', type: 'sparkline', props: { values: Array.from({ length: 1_000_001 }, () => 1) } } as LyraGenNode;
  const huge = exportViewData(wrap(long), undefined, { maxCells: 1e12 });
  assert.equal(huge.ok, false, 'a cell cap above the hard ceiling is clamped to it');
  assert.equal(huge.diagnostics[0]!.code, 'export.limit');
  const wide = { columns: ['v'], rows: Array.from({ length: 6 }, () => ['x'.repeat(1_000_000)]) };
  assert.equal(toCsv(wide, { maxLength: Number.POSITIVE_INFINITY }).ok, false, 'Infinity falls back to the CSV default');
  assert.equal(ok(toCsv({ columns: ['v'], rows: [[1]] }, { maxLength: -5 })), 'v\r\n1\r\n');
  assert.equal((await exportPrintableHtml(`<p>${'x'.repeat(10_000_001)}</p>`, { maxBytes: Number.POSITIVE_INFINITY })).ok, false);
  assert.equal((await exportPrintableHtml('<p>x</p>', { maxBytes: -1 })).ok, true);
});

test('a CSV bundle joins tables with a blank record, one BOM and optional neutralized title rows', () => {
  const tables = [
    { title: 'Sales', columns: ['Q', 'EUR'], rows: [['Q1', 1.5], ['Q2', null]] },
    { title: '=cmd', columns: ['n'], rows: [[2]] },
    { title: '', columns: ['m'], rows: [] },
  ];
  assert.equal(ok(toCsvBundle(tables)), 'Q,EUR\r\nQ1,1.5\r\nQ2,\r\n\r\nn\r\n2\r\n\r\nm\r\n');
  assert.equal(ok(toCsvBundle(tables, { titles: true, bom: true, locale: 'de', delimiter: ';' })), '\ufeffSales\r\nQ;EUR\r\nQ1;1,5\r\nQ2;\r\n\r\n\'=cmd\r\nn\r\n2\r\n\r\nm\r\n');
  assert.equal(ok(toCsvBundle([])), '');
  assert.equal(toCsvBundle(tables, { delimiter: '\n' }).diagnostics[0]!.code, 'csv.delimiter');
  assert.equal(toCsvBundle(tables, { locale: 'not a locale!' }).diagnostics[0]!.code, 'csv.locale');
});

test('the CSV bundle size bound covers every table together', () => {
  const table = { title: 'T', columns: ['v'], rows: [['x'.repeat(40)]] };
  assert.equal(toCsv(table, { maxLength: 60 }).ok, true);
  const bundled = toCsvBundle([table, table], { maxLength: 60 });
  assert.equal(bundled.ok, false);
  assert.equal(bundled.diagnostics[0]!.code, 'csv.limit');
  const exact = ok(toCsvBundle([table, table], { maxLength: 200 }));
  assert.ok(toCsvBundle([table, table], { maxLength: exact.length }).ok);
  assert.equal(toCsvBundle([table, table], { maxLength: exact.length - 1 }).ok, false);
});
