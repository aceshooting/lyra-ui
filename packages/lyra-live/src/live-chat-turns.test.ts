import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyTurnEvent, renderTranscript, spokenReply, tableFromResult, type TranscriptOptions } from './live-chat-turns.js';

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

test('tableFromResult reads flat records, empties what a cell cannot show and refuses lists without columns', () => {
  assert.deepEqual(tableFromResult([{ day: 'Mon', high: 9, note: { a: 1 } }, { day: null, high: Number.NaN }], 'T'), {
    title: 'T', columns: ['day', 'high', 'note'], rows: [['Mon', 9, null], [null, null, null]],
  });
  for (const result of [[], [{}], [1], 'x', undefined]) assert.equal(tableFromResult(result, 'T'), undefined);
});

test('a history notice is no tool the reader waits for, and a long word is spoken cut', () => {
  const turn = { id: 1, prompt: 'Q', reply: '', steps: [], status: 'running' as const, tool: 'lookup' };
  assert.equal(applyTurnEvent(turn, { type: 'status', tool: 'history-failed' }).tool, 'lookup');
  assert.equal(applyTurnEvent(turn, { type: 'status', tool: 'other' }).tool, 'other');
  assert.equal(spokenReply('x'.repeat(1200)), `${'x'.repeat(1000)}\u2026`);
});

test('the tools of a turn are listed in the language shown, in English when its tag is unusable', () => {
  const listed = (locale: string): string => {
    let tools = '';
    const o = { turns: [], strings: {}, formatNumber: String, showUsage: false, label: (name: string) => name, toolLabel: undefined, locale, t: (key: string, values?: { tools?: string }) => { if (values?.tools) tools = values.tools; return key; } } as unknown as TranscriptOptions;
    const turn = { id: 1, prompt: 'Q', reply: 'A', status: 'done' as const, steps: [{ id: 'a', name: 'maps', state: 'done' as const }, { id: 'b', name: 'mail', state: 'done' as const }] };
    // `guard` runs its template only when lit renders; calling its value does the same.
    const [turns] = renderTranscript({ ...o, turns: [turn] }).values as [{ values: [unknown, () => unknown] }[]];
    turns[0]!.values[1]();
    return tools;
  };
  assert.equal(listed('de'), 'maps und mail');
  for (const locale of ['', 'not a locale']) assert.equal(listed(locale), 'maps & mail', locale);
  for (let index = 0; index < 40; index += 1) assert.equal(listed(`fr-x-page${index}`), 'maps et mail');
  assert.equal(listed('de'), 'maps und mail');
});
