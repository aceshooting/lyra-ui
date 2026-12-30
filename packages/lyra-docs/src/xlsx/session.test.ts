import assert from 'node:assert/strict';
import test from 'node:test';
import { formula, GENERAL, number, row, workbook } from '../../test/xlsx-fixtures.js';
import { address, cellAt, commit, edit, openSession, savedBytes, setCells } from '../../test/xlsx-session.js';
import { createXlsxSession, fetchXlsxBytes, inspectXlsxPackage, XLSX_LIMITS, XLSX_REMOTE_LIMITS, type XlsxRange, type XlsxSession, type XlsxSessionOptions } from './index.js';
import { fetchXlsxBytesIn } from './workbook-source.js';

const book = () => workbook({ sheets: [row(1, number('A1', 1) + formula('B1', 'A1*2', 2)) + row(2, '<c r="A2" t="inlineStr"><is><t>x</t></is></c>'), { name: 'Hidden', state: 'hidden', rows: row(1, formula('A1', 'Sheet1!A1')) }, row(1, formula('A1', 'Sheet1!A1', 7))] });
const fresh = (options?: XlsxSessionOptions): XlsxSession => { const created = createXlsxSession(options); assert(created.ok); return created.value; };
const whole = (session: XlsxSession, sheet = 0) => { const read = session.readCells({ sheet, startRow: 0, startColumn: 0, endRow: 9, endColumn: 9 }); assert(read.ok); return read.value.cells.map(cell => [cell.row, cell.column, cell.display]); };

test('options are checked once and never trusted', async () => {
  for (const options of [null, [], { other: 1 }, { readOnly: 'yes' }, { locale: 'not a tag' }, { locale: 5 }, { maxRows: 0 }, { maxRows: 1.5 }, { maxCells: XLSX_LIMITS.cells + 1 }, { maxBytes: '5' }, { maxColumns: -1 }, { get locale() { throw new Error('getter'); } }]) {
    assert.deepEqual(createXlsxSession(options as never), { ok: false, code: 'invalid-option' });
  }
  assert.equal(fresh({ locale: 'EN-us' }).snapshot().locale, 'en-US');
  const session = fresh();
  for (const [bytes, options] of [['x', {}], [book(), { other: 1 }], [book(), { signal: {} }], [book(), null]]) assert.deepEqual(await session.open(bytes as never, options as never), { ok: false, code: 'invalid-option' });
  assert.equal(session.snapshot().status, 'idle');
  for (const [bytes, options] of [['x', {}], [book(), { other: 1 }], [book(), { signal: {} }], [book(), null]]) assert.deepEqual(await inspectXlsxPackage(bytes as never, options as never), { ok: false, code: 'invalid-option' });
});

test('the lifecycle allows one workbook, and destruction is final', async () => {
  const session = fresh(), states: string[] = [];
  const stop = session.subscribe(() => { states.push(session.snapshot().status); });
  assert.deepEqual([session.sheets(), session.undo(), await session.save(), session.can(address('A1')), session.readCells({} as never)], [{ ok: false, code: 'not-ready' }, { ok: false, code: 'not-ready', index: null }, { ok: false, code: 'not-ready' }, { enabled: false, reason: 'not-ready' }, { ok: false, code: 'not-ready' }]);
  const opening = session.open(book());
  assert.deepEqual(await session.open(book()), { ok: false, code: 'busy' });
  assert((await opening).ok);
  assert.deepEqual(await session.open(book()), { ok: false, code: 'already-open' });
  stop();
  const cached = session.snapshot();
  assert.equal(session.snapshot(), cached);
  session.destroy(); session.destroy();
  assert.deepEqual(states, ['opening', 'ready']);
  assert.deepEqual([session.snapshot().status, session.snapshot().commands.save.reason], ['destroyed', 'destroyed']);
  assert.deepEqual([await session.open(book()), session.sheets(), session.setReadOnly(true), session.setLocale('de'), session.setCells([]), session.acknowledgeSaved({} as never), await session.save()].map(result => !result.ok && result.code), Array(7).fill('destroyed'));
  session.subscribe(() => assert.fail('a destroyed session has nothing to say'))();
});

test('opening and saving stop when aborted or destroyed', async () => {
  const aborted = AbortSignal.abort();
  assert.deepEqual([await fresh().open(book(), { signal: aborted }), await inspectXlsxPackage(book(), { signal: aborted })], [{ ok: false, code: 'aborted' }, { ok: false, code: 'aborted' }]);
  const large = workbook({ sheets: [Array.from({ length: 20_000 }, (_, index) => row(index + 1, number(`A${index + 1}`, 1) + number(`B${index + 1}`, 1))).join('')] });
  const controller = new AbortController(), session = fresh(), opening = session.open(large, { signal: controller.signal });
  setTimeout(() => controller.abort(), 1);
  assert.deepEqual([await opening, session.snapshot().status, session.snapshot().error], [{ ok: false, code: 'aborted' }, 'error', { code: 'aborted' }]);
  const gone = fresh(), pending = gone.open(large);
  setTimeout(() => gone.destroy(), 1);
  assert.deepEqual(await pending, { ok: false, code: 'destroyed' });
  const saving = await openSession(large);
  commit(saving, edit('A1', 5));
  const stop = new AbortController(), first = saving.save({ signal: stop.signal });
  assert.deepEqual([saving.snapshot().activity, saving.can('save'), await saving.save()], ['saving', { enabled: false, reason: 'busy' }, { ok: false, code: 'busy' }]);
  stop.abort();
  assert.deepEqual([await first, await saving.save({ signal: AbortSignal.abort() }), saving.snapshot().activity], [{ ok: false, code: 'aborted' }, { ok: false, code: 'aborted' }, null]);
  const last = saving.save();
  saving.destroy();
  assert.deepEqual(await last, { ok: false, code: 'destroyed' });
});

test('edits made while a save runs are kept and are not part of it', async () => {
  const session = await openSession(book());
  commit(session, edit('A1', 5));
  const saving = session.save();
  commit(session, edit('A1', 6));
  assert.deepEqual([session.undo().ok, session.redo().ok, session.snapshot().activity], [true, true, 'saving']);
  const saved = await saving;
  assert(saved.ok);
  assert.equal(cellAt(await openSession(saved.value.bytes), 'A1')!.value, 5);
  assert.deepEqual([cellAt(session, 'A1')!.value, session.acknowledgeSaved(saved.value), session.snapshot().dirty], [6, { ok: false, code: 'stale-save' }, true]);
});

test('the opened bytes are a copy', async () => {
  const bytes = book(), session = fresh(), opening = session.open(bytes);
  bytes.fill(0);
  assert((await opening).ok);
  assert.equal(Buffer.from(await savedBytes(session)).equals(Buffer.from(book())), true);
});

test('sparse reads return what exists, in row order, with edits', async () => {
  const session = await openSession(book());
  assert.deepEqual(whole(session), [[0, 0, '1'], [0, 1, '2'], [1, 0, 'x']]);
  commit(session, edit('C1', 3), edit('A5', 5), edit('A1', 9));
  assert.deepEqual(whole(session), [[0, 0, '9'], [0, 1, '=A1*2'], [0, 2, '3'], [1, 0, 'x'], [4, 0, '5']]);
  const sheets = session.sheets();
  assert(sheets.ok);
  assert.deepEqual([sheets.value[0]!.rowCount, sheets.value[0]!.columnCount, sheets.value.length], [5, 3, 2]);
  const one = session.readCells({ sheet: 0, startRow: 0, startColumn: 1, endRow: 0, endColumn: 1 });
  assert(one.ok);
  assert.deepEqual(one.value.cells, [{ sheet: 0, row: 0, column: 1, kind: 'formula', value: { formula: 'A1*2' }, display: '=A1*2', editText: '=A1*2', stale: true, formulaHidden: false, numeric: false, refusal: null }]);
  const range = { sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 };
  for (const bad of [null, { ...range, sheet: 2 }, { ...range, startRow: 1 }, { ...range, startColumn: 1 }, { ...range, endRow: XLSX_LIMITS.rows }, { ...range, endColumn: 0.5 }, { ...range, startRow: -1 }]) assert.deepEqual(session.readCells(bad as XlsxRange), { ok: false, code: 'invalid-option' });
});

test('edits are applied together or not at all, and name the one that failed', async () => {
  const session = await openSession(book()), revision = session.snapshot().revision!;
  const good = edit('A1', 5), bad: [unknown, string][] = [[edit('B9', { formula: '1+' }), 'invalid-formula'], [edit('B9', { formula: 'RTD(1)' }), 'unsafe-formula'], [edit('B9', NaN), 'invalid-option'], [edit('B9', { date: 'today' }), 'invalid-option'], [edit('B9', { error: '#OOPS' }), 'invalid-option'],
    [edit('B9', { formula: '1', date: '2026-01-01' } as never), 'invalid-option'], [edit('B9', undefined as never), 'invalid-option'], [address('B9'), 'invalid-option'], [good, 'invalid-option'], [{ ...good, row: XLSX_LIMITS.rows }, 'invalid-option'], [null, 'invalid-option'], [edit('B9', 'x'.repeat(XLSX_LIMITS.text + 1)), 'resource-limit'],
    [edit('B9', { formula: '1'.repeat(XLSX_LIMITS.formula + 1) }), 'resource-limit'], [edit('B9', 5n as never), 'invalid-option']];
  for (const [other, code] of bad) assert.deepEqual(session.setCells([good, other as never]), { ok: false, code, index: 1 });
  assert.deepEqual([session.snapshot().revision, session.snapshot().dirty, cellAt(session, 'A1')!.value], [revision, false, 1]);
  assert.deepEqual([session.setCells('x' as never), session.setCells([], { other: 1 } as never), session.setCells(Array.from({ length: XLSX_LIMITS.edits + 1 }, () => good))].map(result => !result.ok && [result.code, result.index]), [['invalid-option', null], ['invalid-option', null], ['resource-limit', null]]);
  assert.deepEqual(setCells(session, edit('A1', 1), edit('D4', null), edit('B1', { formula: 'a1*2' }), edit('A2', 'x')), { ok: true, value: { revision, cells: [] } }, 'nothing changed');
  assert.equal(session.snapshot().commands.undo.enabled, false);
});

test('receipts list every cell to draw again, without hidden sheets', async () => {
  const session = await openSession(book()), result = setCells(session, edit('A1', 5));
  assert(result.ok);
  assert.deepEqual(result.value.cells, [address('A1'), address('B1'), address('A1', 1)]);
  assert.equal(result.value.revision.value, 1);
});

test('one history covers all sheets, keeps 100 steps and is cut by a new edit', async () => {
  const session = await openSession(book());
  assert.deepEqual([session.undo(), session.redo()], [{ ok: false, code: 'nothing-to-undo', index: null }, { ok: false, code: 'nothing-to-redo', index: null }]);
  commit(session, edit('A1', 5)); commit(session, edit('C1', 'new', 1)); commit(session, edit('A1', 6), edit('A3', 7));
  assert(session.undo().ok);
  assert.deepEqual([cellAt(session, 'A1')!.value, cellAt(session, 'A3')], [5, undefined]);
  assert(session.undo().ok && session.undo().ok);
  assert.deepEqual([cellAt(session, 'A1')!.value, cellAt(session, 'B1')!.display, cellAt(session, 'C1', 1), session.can('undo')], [1, '2', undefined, { enabled: false, reason: 'nothing-to-undo' }]);
  assert(session.redo().ok);
  assert.deepEqual([cellAt(session, 'A1')!.value, cellAt(session, 'B1')!.stale], [5, true]);
  commit(session, edit('A1', 8));
  assert.equal(session.can('redo').reason, 'nothing-to-redo');
  for (let step = 0; step < XLSX_LIMITS.history + 5; step++) commit(session, edit('A1', 100 + step));
  let undone = 0;
  while (session.undo().ok) undone++;
  assert.equal(undone, XLSX_LIMITS.history);
});

test('ceilings for cells and formulas hold for edits, and undo gives the room back', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1))] }), { maxCells: 2 });
  commit(session, edit('B1', 1));
  assert.deepEqual(setCells(session, edit('B1', null), edit('C1', 1), edit('D1', 1)), { ok: false, code: 'resource-limit', index: 2 });
  assert(session.undo().ok);
  commit(session, edit('D1', { formula: '1+1' }));
});

test('revisions and receipts are only good for the state they were made at', async () => {
  const session = await openSession(book()), old = session.snapshot().revision!;
  commit(session, edit('A1', 2));
  assert.deepEqual(session.setCells([edit('A1', 3)], { expectedRevision: old }), { ok: false, code: 'stale-revision', index: null });
  assert.deepEqual(session.setCells([edit('A1', 3)], { expectedRevision: { value: 1 } as never }), { ok: false, code: 'invalid-option', index: null });
  assert.deepEqual(await session.save({ expectedRevision: old }), { ok: false, code: 'stale-revision' });
  assert.deepEqual(await session.save({ expectedRevision: 'x' as never }), { ok: false, code: 'invalid-option' });
  const saved = await session.save({ expectedRevision: session.snapshot().revision! });
  assert(saved.ok);
  assert((await session.exportBytes()).ok, 'an export keeps the receipt');
  for (const receipt of [{ ...saved.value }, null]) assert.deepEqual(session.acknowledgeSaved(receipt as never), { ok: false, code: 'stale-save' });
  assert.equal(session.snapshot().dirty, true);
  assert(session.acknowledgeSaved(saved.value).ok && session.acknowledgeSaved(saved.value).ok);
  assert.equal(session.snapshot().dirty, false);
  commit(session, edit('A1', 4));
  assert.deepEqual([session.acknowledgeSaved(saved.value), session.snapshot().dirty], [{ ok: false, code: 'stale-save' }, true]);
});

test('read-only blocks edits and history, not reading or saving', async () => {
  const session = await openSession(book(), { readOnly: true });
  assert.deepEqual([setCells(session, edit('A1', 2)), session.can('undo'), session.can(address('A1')), (await session.save()).ok], [{ ok: false, code: 'read-only', index: null }, { enabled: false, reason: 'read-only' }, { enabled: false, reason: 'read-only' }, true]);
  assert.equal(cellAt(session, 'B1')!.refusal, 'read-only');
  assert(session.setReadOnly(false).ok);
  commit(session, edit('A1', 2), edit('C1', 3));
  session.setReadOnly(true);
  assert.deepEqual(['A1', 'C1'].map(name => cellAt(session, name)!.refusal), ['read-only', 'read-only']);
  assert.equal(session.undo().ok, false);
  session.setReadOnly(false);
  assert.equal(cellAt(session, 'C1')!.refusal, null);
  assert(session.undo().ok);
  assert.deepEqual([session.setReadOnly(1 as never), session.setLocale('!!')], [{ ok: false, code: 'invalid-option' }, { ok: false, code: 'invalid-option' }]);
  assert.deepEqual([session.can({ sheet: 9, row: 0, column: 0 }), session.can('nonsense' as never)], [{ enabled: false, reason: 'invalid-option' }, { enabled: false, reason: 'invalid-option' }]);
});

test('the locale changes what is shown and typed, not what is stored', async () => {
  const session = await openSession(workbook({ styles: [GENERAL.replace('numFmtId="0"', 'numFmtId="4"'), GENERAL.replace('numFmtId="0"', 'numFmtId="14"')], sheets: [row(1, number('A1', 1234.5, ' s="1"') + number('B1', 46381, ' s="2"') + '<c r="C1" s="2"/>')] }));
  assert.deepEqual([cellAt(session, 'A1')!.display, cellAt(session, 'B1')!.display], ['1,234.50', '12/25/2026']);
  assert(session.setLocale('de').ok && session.setLocale('de').ok);
  assert.deepEqual([cellAt(session, 'A1')!.display, cellAt(session, 'A1')!.editText, cellAt(session, 'A1')!.value, cellAt(session, 'B1')!.display], ['1.234,50', '1234,5', 1234.5, '25.12.2026']);
  assert.deepEqual([session.interpretInput(address('A1'), '2,5'), session.interpretInput(address('C1'), '1.2.2026'), session.interpretInput(address('A1'), 5 as never), session.interpretInput(address('A1', 5), '1')],
    [{ ok: true, value: 2.5 }, { ok: true, value: { date: '2026-02-01' } }, { ok: false, code: 'invalid-option' }, { ok: false, code: 'invalid-option' }]);
  assert.equal(session.snapshot().dirty, false);
  const waiting = fresh(), opening = waiting.open(book());
  waiting.setLocale('fr');
  await opening;
  commit(waiting, edit('A1', 1.5));
  assert.equal(cellAt(waiting, 'A1')!.display, '1,5');
});

test('a date gives a cell a date format until it is taken back, and unchanged text keeps its value', async () => {
  const session = await openSession(book());
  commit(session, edit('A1', { date: '2026-12-25' }));
  assert.deepEqual([cellAt(session, 'A1')!.kind, cellAt(session, 'A1')!.display, session.interpretInput(address('A1'), '2026-12-25')], ['date', '12/25/2026', { ok: true, value: { date: '2026-12-25' } }]);
  commit(session, edit('A1', 1));
  assert.deepEqual(cellAt(session, 'A1')!.value, { date: '1900-01-01' }, 'the format stays, as in a spreadsheet program');
  assert(session.undo().ok && session.undo().ok);
  assert.equal(cellAt(session, 'A1')!.value, 1);
  assert.deepEqual(session.interpretInput(address('B1'), '=A1*2'), { ok: true, value: { formula: 'A1*2' } });
});

test('one failing or leaving subscriber does not stop the others', async () => {
  const session = await openSession(book()), heard: string[] = [];
  let stopLast = () => {};
  session.subscribe(() => { heard.push('first'); stopLast(); throw new Error('subscriber'); });
  session.subscribe(() => { heard.push('second'); if (cellAt(session, 'A1')!.value === 2) commit(session, edit('A1', 3)); });
  stopLast = session.subscribe(() => { heard.push('never'); });
  session.subscribe(() => { heard.push('last'); });
  commit(session, edit('A1', 2));
  assert.deepEqual([heard, cellAt(session, 'A1')!.value], [['first', 'second', 'first', 'second', 'last'], 3]);
});

test('workbook bytes are fetched within bounds', async () => {
  const bytes = book(), fetch = (async () => new Response(bytes.slice())) as typeof globalThis.fetch;
  const fetched = await fetchXlsxBytes('https://example.com/a.xlsx', { fetch });
  assert(fetched.ok);
  assert.equal(Buffer.from(fetched.value).equals(Buffer.from(bytes)), true);
  const large = (async () => new Response(null, { headers: { 'content-length': String(XLSX_REMOTE_LIMITS.bytes + 1) } })) as typeof globalThis.fetch;
  const missing = (async () => new Response(null, { status: 404 })) as typeof globalThis.fetch;
  assert.deepEqual([await fetchXlsxBytes('javascript:alert(1)', { fetch }), await fetchXlsxBytes('https://example.com/a', { fetch: missing }), await fetchXlsxBytes('https://example.com/a', { fetch: large })].map(result => result.ok || result.code), ['invalid-option', 'fetch-failed', 'resource-limit']);
  assert.deepEqual(await fetchXlsxBytesIn('https://example.com/a.xlsx', { fetch }, null, 100), { ok: false, code: 'resource-limit' });
});

test('hostile inputs never throw and cannot bypass the edit ceiling', async () => {
  const session = await openSession(book());
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();
  assert.deepEqual(session.setCells(revoked as never), { ok: false, code: 'invalid-option', index: null });

  let iterated = false;
  const hostileIterator = [edit('A1', 2)];
  Object.defineProperty(hostileIterator, Symbol.iterator, {
    value: function* () {
      iterated = true;
      for (let count = 0; count < XLSX_LIMITS.edits + 5; count++) yield edit('A1', count);
    },
  });
  assert.equal(session.setCells(hostileIterator).ok, true);
  assert.equal(iterated, false, 'setCells must snapshot indexed own properties, never Symbol.iterator');

  let getterRan = false;
  const withGetter: unknown[] = [edit('A1', 3)];
  Object.defineProperty(withGetter, 0, { get() { getterRan = true; throw new Error('boom'); }, enumerable: true, configurable: true });
  assert.deepEqual(session.setCells(withGetter as never), { ok: false, code: 'invalid-option', index: 0 });
  assert.equal(getterRan, false);

  const bytes = book();
  const detachedBuffer = bytes.buffer.slice(0);
  const detached = new Uint8Array(detachedBuffer);
  structuredClone(detachedBuffer, { transfer: [detachedBuffer] });
  assert.deepEqual(await fresh().open(detached), { ok: false, code: 'invalid-option' });
  assert.deepEqual(await inspectXlsxPackage(detached), { ok: false, code: 'invalid-option' });
});

test('reentrant subscribers during save cannot pin a stale receipt or outlive destroy', async () => {
  const session = await openSession(book());
  commit(session, edit('A1', 5));
  let mutated = false;
  const stop = session.subscribe(() => {
    if (!mutated && session.snapshot().activity === null && session.snapshot().revision?.value === 1) {
      mutated = true;
      commit(session, edit('A1', 6));
    }
  });
  const saved = await session.save();
  stop();
  assert(saved.ok);
  assert.equal(mutated, true);
  assert.deepEqual(session.acknowledgeSaved(saved.value), { ok: false, code: 'stale-save' });
  // Internal receipt must have been cleared by the reentrant edit, never overwritten afterward.
  assert.equal((session as unknown as { receipt: unknown }).receipt, null);

  const doomed = await openSession(book());
  commit(doomed, edit('A1', 5));
  doomed.subscribe(() => {
    if (doomed.snapshot().activity === null) doomed.destroy();
  });
  assert.deepEqual(await doomed.save(), { ok: false, code: 'destroyed' });
  assert.equal((doomed as unknown as { receipt: unknown }).receipt, null);
});

test('setCells refuses arrays with hostile length descriptors and mid-snapshot gate transitions', async () => {
  const session = await openSession(book());
  const accessorLen = new Proxy([] as unknown[], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') return { get: () => 0, enumerable: false, configurable: true };
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.deepEqual(session.setCells(accessorLen as never), { ok: false, code: 'invalid-option', index: null });

  const negativeLen = new Proxy([] as unknown[], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') return { value: -1, writable: true, enumerable: false, configurable: true };
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.deepEqual(session.setCells(negativeLen as never), { ok: false, code: 'invalid-option', index: null });

  const flipReadOnly = new Proxy([edit('A1', 7)], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') session.setReadOnly(true);
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.deepEqual(session.setCells(flipReadOnly), { ok: false, code: 'read-only', index: null });
});

test('an empty stored result of a formula is no result, except where the formula returns text', async () => {
  const cell = (ref: string, type: string, value: string) => `<c r="${ref}"${type}><f>A1*2</f>${value}</c>`;
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1) + cell('B1', '', '<v></v>') + cell('C1', '', '<v/>') + cell('D1', '', '') + cell('E1', ' t="str"', '<v></v>') + cell('F1', '', '<v>2</v>'))] }));
  for (const ref of ['B1', 'C1', 'D1']) assert.deepEqual([cellAt(session, ref)!.display, cellAt(session, ref)!.stale], ['=A1*2', true], ref);
  assert.deepEqual([cellAt(session, 'E1')!.display, cellAt(session, 'E1')!.stale], ['', false]);
  assert.deepEqual([cellAt(session, 'F1')!.display, cellAt(session, 'F1')!.stale], ['2', false]);
});

test('single edits do not go through the earlier ones to describe the sheets', async () => {
  const session = await openSession(workbook({ sheets: [{ before: '<cols><col min="1" max="1" width="9"/></cols>', rows: row(2, number('B2', 1)) }, row(1, number('A1', 1)), { state: 'hidden', rows: row(1, number('A1', 1)) }] }));
  const { state } = session as unknown as { state: { writes: Map<number, unknown>[] } };
  // Taking a value back also follows the formulas from the start, which is not counted.
  let visits = 0, describing = false;
  for (const writes of state.writes) {
    const values = writes.values.bind(writes);
    writes.values = () => { visits += Number(describing); return values(); };
  }
  const sheets = () => { describing = true; const read = session.sheets(); describing = false; assert(read.ok); return read.value; }, sizes = () => sheets().map(({ rowCount, columnCount }) => [rowCount, columnCount]);
  const [first, second] = sheets();
  for (let index = 0; index < 200; index++) { commit(session, edit(`A${index + 1}`, index)); sheets(); }
  assert.equal(visits, 0);
  assert.deepEqual(sizes(), [[200, 2], [1, 1]]);
  assert.deepEqual([sheets()[0]!.columns === first!.columns, sheets()[1] === second], [true, true], 'what did not change is the same object');
  commit(session, edit('C1', 5, 1));
  assert.deepEqual(sizes(), [[200, 2], [1, 3]]);
  // A cell inside the area can go without a new count, one at its edge cannot.
  commit(session, edit('A100', null));
  assert.deepEqual([sizes()[0], visits], [[200, 2], 0]);
  commit(session, edit('A200', null), edit('A199', null));
  assert.deepEqual([sizes(), visits], [[[198, 2], [1, 3]], 1]);
  assert(session.undo().ok);
  assert.deepEqual(sizes()[0], [200, 2]);
  assert(session.undo().ok && session.undo().ok);
  assert.deepEqual(sizes(), [[200, 2], [1, 1]]);
  while (session.can('undo').enabled) session.undo();
  assert.deepEqual(sizes()[0], [103, 2], 'the last 100 steps');
  // One step that removes the edge and sets another one.
  commit(session, edit('A103', null), edit('D50', 1));
  assert.deepEqual(sizes()[0], [102, 4]);
  // The cells of the file keep their place.
  commit(session, edit('B2', null));
  assert.deepEqual(sizes()[0], [102, 4]);
});
