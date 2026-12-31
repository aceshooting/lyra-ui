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

test('a table says what it leaves out of a large result, which can still be read in full', () => {
  const columns = Array.from({ length: 40 }, (_, i) => `c${i}`);
  const result = { columns, rows: Array.from({ length: 250 }, (_, row) => columns.map((_, i) => i ? row : 'x'.repeat(600))) };
  const table = tableFromResult(result, 'T')!;
  assert.deepEqual([table.rows.length, table.columns.length, table.rows[0]![0]], [200, 32, `${'x'.repeat(500)}\u2026`]);
  assert.deepEqual([table.limited?.rows, table.limited?.columns], [250, 40]);
  assert.deepEqual(tableFromResult(table.limited!.result, 'T', true), { title: 'T', ...result });
  assert.equal(tableFromResult(Array.from({ length: 201 }, (_, id) => ({ id })), 'T')?.limited?.rows, 201);
  assert.equal(tableFromResult(Array.from({ length: 200 }, (_, id) => ({ id })), 'T')?.limited, undefined);
});

test('records make a column of every field, and a result too large to be read in full is refused', () => {
  const records = [...Array.from({ length: 200 }, (_, id) => ({ id })), { id: 200, note: 'last' }];
  assert.deepEqual(tableFromResult(records, 'T')?.columns, ['id', 'note']);
  const full = tableFromResult(records, 'T', true)!;
  assert.deepEqual([full.columns, full.rows[0], full.rows[200]], [['id', 'note'], [0, null], [200, 'last']]);
  const sparse = Array.from({ length: 2300 }, (_, index) => ({ [`f${index}`]: index }));
  assert.equal(tableFromResult(sparse, 'T')?.limited?.columns, 2300);
  assert.equal(tableFromResult(sparse, 'T', true), undefined);
});

test('a turn keeps its last 32 tool steps and counts the earlier ones', () => {
  let turn: Parameters<typeof applyTurnEvent>[0] = { id: 1, prompt: 'Q', reply: '', steps: [], status: 'running' };
  for (let index = 0; index < 35; index += 1) turn = applyTurnEvent(turn, { type: 'tool', id: `t${index}`, name: 'n', state: 'running' });
  assert.deepEqual([turn.steps.length, turn.steps[0]?.id, turn.omittedSteps], [32, 't3', 3]);
  // The end of a step that is no longer listed changes neither the list nor the count.
  for (let index = 0; index < 35; index += 1) turn = applyTurnEvent(turn, { type: 'tool', id: `t${index}`, name: 'n', state: 'done' });
  assert.deepEqual([turn.steps.map(step => `${step.id} ${step.state}`), turn.omittedSteps, turn.tool], [Array.from({ length: 32 }, (_, index) => `t${index + 3} done`), 3, undefined]);
});

test('a turn knows which call asks and what it shows of its reasoning', () => {
  type Turn = Parameters<typeof applyTurnEvent>[0];
  const after = (events: readonly Parameters<typeof applyTurnEvent>[1][]): Turn =>
    events.reduce<Turn>((turn, event) => applyTurnEvent(turn, event), { id: 1, prompt: 'Q', reply: '', steps: [], status: 'running' });
  const started = { type: 'tool', id: 'a', name: 'mail', state: 'running' } as const;
  const asked = { type: 'approval-request', callId: 'a', name: 'mail', args: {} } as const;
  assert.deepEqual(after([started, asked, asked]).asking, [{ callId: 'a', name: 'mail' }]);
  assert.deepEqual(after([started, asked, { type: 'approval-decision', callId: 'b', approved: true }]).asking, [{ callId: 'a', name: 'mail' }]);
  assert.equal(after([started, asked, { type: 'approval-decision', callId: 'a', approved: true }]).asking, undefined);
  const ended = { type: 'tool', id: 'a', name: 'mail', state: 'error', ms: 3000 } as const;
  assert.equal(after([started, asked, ended]).asking, undefined);
  const turn = after([started]);
  assert.equal(applyTurnEvent(turn, { type: 'error', code: 'failed' }), turn);

  const said = (...texts: string[]): (string | undefined)[] => {
    const turn = after(texts.map(text => ({ type: 'reasoning', text }) as const));
    return [turn.reasoning, turn.heading];
  };
  assert.deepEqual(said('Reading\n', 'Comparing\n'), ['Reading\nComparing\n', 'Comparing']);
  assert.deepEqual(said('First I ', 'read.\n'), ['First I read.\n', undefined]);
  assert.deepEqual(said('Reading\n', 'then prose', 'Comparing\n')[1], undefined);
  assert.equal(said(`${'x'.repeat(200)}\n`)[1], undefined);
  // Half of a pair of code units is not kept.
  assert.equal(said(`\u{1F600}${'x'.repeat(32_767)}`)[0], 'x'.repeat(32_767));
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
    const o = { turns: [], strings: {}, formatNumber: String, showUsage: false, label: (name: string) => name, hides: () => false, activity: { mode: 'steps', after: 'collapse', rows: 4, reasoningLines: 3, time: true }, toolLabel: undefined, locale, t: (key: string, values?: { tools?: string }) => { if (values?.tools) tools = values.tools; return key; } } as unknown as TranscriptOptions;
    const turn = { id: 1, prompt: 'Q', reply: 'A', status: 'done' as const, steps: [{ id: 'a', name: 'maps', state: 'done' as const }, { id: 'b', name: 'mail', state: 'done' as const }] };
    // `repeat` and `guard` run their templates only when lit renders; calling their values does the same.
    const [turns] = renderTranscript({ ...o, turns: [turn] }).values as [{ values: [unknown, unknown, (shown: typeof turn) => { values: [unknown, () => unknown] }] }];
    turns.values[2](turn).values[1]();
    return tools;
  };
  assert.equal(listed('de'), 'maps und mail');
  for (const locale of ['', 'not a locale']) assert.equal(listed(locale), 'maps & mail', locale);
  for (let index = 0; index < 40; index += 1) assert.equal(listed(`fr-x-page${index}`), 'maps et mail');
  assert.equal(listed('de'), 'maps und mail');
});

test('applyTurnEvent keeps bounded plain-text summary only on successful steps and leaves unsummarized steps unchanged', () => {
  type Turn = Parameters<typeof applyTurnEvent>[0];
  let turn: Turn = { id: 1, prompt: 'Q', reply: '', steps: [], status: 'running' };
  turn = applyTurnEvent(turn, { type: 'tool', id: 's1', name: 'query', state: 'running' });
  turn = applyTurnEvent(turn, { type: 'tool', id: 's1', name: 'query', state: 'done', ms: 12, summary: '  <b>2 rows</b>  ' });
  assert.deepEqual(turn.steps[0], { id: 's1', name: 'query', state: 'done', ms: 12, summary: '<b>2 rows</b>' });

  turn = applyTurnEvent(turn, { type: 'tool', id: 's2', name: 'plain', state: 'done', ms: 5 });
  assert.equal('summary' in turn.steps[1]!, false);

  turn = applyTurnEvent(turn, { type: 'tool', id: 's3', name: 'blank', state: 'done', ms: 5, summary: '   ' });
  assert.equal('summary' in turn.steps[2]!, false);

  turn = applyTurnEvent(turn, { type: 'tool', id: 's4', name: 'fail', state: 'error', ms: 5, summary: 'internal failure' });
  assert.equal('summary' in turn.steps[3]!, false);

  turn = applyTurnEvent(turn, { type: 'tool', id: 's5', name: 'long', state: 'done', ms: 5, summary: 'x'.repeat(250) });
  assert.equal(turn.steps[4]!.summary?.length, 200);
});
