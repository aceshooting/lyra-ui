import assert from 'node:assert/strict';
import test from 'node:test';
import type { DocxEngineEvent } from './engine-port.js';
import { deferred, found, harness, openSubscribed, settled, tableHarness } from '../../test/eigenpal-adapter-harness.js';

const search = { matchCase: false, wholeWord: false, limit: 2 };
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

test('search, match selection and replacement wait for native input to settle', async () => {
  const h = harness(), port = await openSubscribed(h);
  const match = found(port.find('a', search)).matches[0]!;
  h.child.dispatchEvent(new Event('beforeinput', { cancelable: true }));
  assert.deepEqual(port.find('a', search), { ok: false, code: 'busy' });
  assert.deepEqual(port.selectMatch(match.token), { ok: false, code: 'busy' });
  assert.deepEqual(port.replaceMatch(match.token, 'b'), { ok: false, code: 'busy' });
  assert.equal(h.executions(), 0);
  await tick(); await tick();
  assert.equal(found(port.find('a', search)).matches.length, 2, 'settled input searches again');
  port.destroy();
});

test('a save that starts while native input settles refreshes state only once it has ended', async () => {
  const h = harness(), port = await openSubscribed(h), events: DocxEngineEvent[] = [];
  port.subscribe(event => { events.push(event); });
  h.child.dispatchEvent(new Event('beforeinput', { cancelable: true }));
  const bytes = deferred<ArrayBuffer>();
  h.saveWith(() => bytes.promise);
  const saving = port.save(new AbortController().signal);
  await tick(); await tick(); await tick();
  assert.deepEqual(events, [], 'the settlement timer did not refresh state during the save');
  bytes.resolve(new Uint8Array([1]).buffer);
  await saving;
  assert.deepEqual(events, ['state'], 'the postponed refresh follows the save');
  port.destroy();
});

test('a table command qualifies nothing once flushing input faults the engine', async () => {
  const h = await tableHarness(), surface = h.engine.surface!;
  let reads = 0, flushed = false;
  const state = surface.state.bind(surface);
  Object.assign(surface, { state: () => { if (flushed) reads++; return state(); } });
  h.duringFlush(() => { flushed = true; h.emit('error'); });
  assert.deepEqual(await h.port.execute({ type: 'insert-table', rows: 1, columns: 1 }, undefined, settled), { ok: false, code: 'engine-failed' });
  assert.equal(reads, 0, 'the table was not qualified against a faulted engine');
  assert.equal(h.executions(), 0);
  h.port.destroy();
});

/** Replaces the fake table surface's caret with one the test moves. */
function movableCaret(h: Awaited<ReturnType<typeof tableHarness>>) {
  const caret = { paragraphId: 'p', offset: 0 };
  Object.assign(h.engine.surface!, { state: () => ({ selection: { anchor: { ...caret }, head: { ...caret } }, cellSelection: null }) });
  return { move(paragraphId: string, offset = 0) { Object.assign(caret, { paragraphId, offset }); h.emit('selectionChange'); } };
}
const insertTable = { type: 'insert-table', rows: 1, columns: 1 } as const;

test('a table command is refused when flushing input leaves the caret in another paragraph', async () => {
  const h = await tableHarness(), caret = movableCaret(h);
  h.duringFlush(() => caret.move('other'));
  assert.deepEqual(await h.port.execute(insertTable, undefined, settled), { ok: false, code: 'stale-selection' });
  assert.equal(h.executions(), 0);
  h.port.destroy();
});

test('pending text that advances the caret inside its paragraph does not refuse a table command', async () => {
  const h = await tableHarness(), caret = movableCaret(h);
  let typed = false;
  h.duringFlush(() => { if (!typed) { typed = true; caret.move('p', 3); } });
  assert.equal((await h.port.execute(insertTable, undefined, settled)).ok, true);
  assert.equal(h.executions(), 1);
  h.port.destroy();
});

test('a retained selection that moved refuses commands; re-reporting the same one does not', async () => {
  for (const command of ['bold', insertTable] as const) {
    const moved = await tableHarness(), caret = movableCaret(moved), pin = moved.port.retainSelection();
    caret.move('other', 1);
    assert.deepEqual(await moved.port.execute(command, pin, settled), { ok: false, code: 'stale-selection' });
    assert.equal(moved.executions(), 0);
    moved.port.destroy();
    const focused = await tableHarness(), kept = focused.port.retainSelection();
    focused.emit('selectionChange');
    assert.equal((await focused.port.execute(command, kept, settled)).ok, true, 'focus moved to a control');
    focused.port.destroy();
  }
});
