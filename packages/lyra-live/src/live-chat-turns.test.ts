import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tableFromResult } from './live-chat-turns.js';

test('tableFromResult caps { columns, rows } tables with more than 32 string columns to 32', () => {
  const columns = Array.from({ length: 35 }, (_, i) => `col_${i}`);
  const row = Array.from({ length: 35 }, (_, i) => i + 1);
  const table = tableFromResult({ columns, rows: [row] }, 'Wide table');
  assert.ok(table, 'expected table instead of undefined');
  assert.equal(table.columns.length, 32);
  assert.equal(table.columns[0], 'col_0');
  assert.equal(table.columns[31], 'col_31');
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0]?.length, 32);
  assert.equal(table.rows[0]?.[31], 32);
});

test('tableFromResult still rejects { columns, rows } containing any non-string column name', () => {
  const columns = [...Array.from({ length: 33 }, (_, i) => `c${i}`), 42 as unknown as string];
  assert.equal(tableFromResult({ columns, rows: [[]] }, 'Bad columns'), undefined);
});
