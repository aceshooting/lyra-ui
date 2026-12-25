import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askHook, askStore, ignoreRejection, invokeSafe, LiveStoppedError, withTimeLimit } from './time-limit.js';

const stopped = (code: string) => (error: unknown): boolean => error instanceof LiveStoppedError && error.code === code;

test('a wait ends with its work, its caller or its limit, whichever comes first', async () => {
  const caller = new AbortController();
  assert.equal(await withTimeLimit(async () => 1, caller.signal, 1000), 1);
  let inner: AbortSignal | undefined;
  await assert.rejects(withTimeLimit(signal => { inner = signal; return new Promise(() => undefined); }, caller.signal, 5), stopped('timeout'));
  assert.equal(inner?.aborted, true, 'the work is told that nobody waits any more');
  const waiting = withTimeLimit(() => new Promise(() => undefined), caller.signal, 1000);
  caller.abort();
  await assert.rejects(waiting, stopped('aborted'));
  let started = false;
  await assert.rejects(withTimeLimit(async () => { started = true; }, caller.signal, 1000), stopped('aborted'));
  assert.equal(started, false, 'nothing starts for a caller that already left');
});

test('work that throws at once rejects like work that rejects', async () => {
  const boom = (): never => { throw new Error('boom'); };
  await assert.rejects(withTimeLimit(boom, new AbortController().signal, 1000), /boom/u);
  await assert.rejects(askStore(boom), /boom/u);
  await assert.rejects(askHook(boom, new AbortController().signal), /boom/u);
});

test('callbacks nobody waits for may throw, reject or return a hostile thenable', async () => {
  const hostile = Object.defineProperty({}, 'then', { get() { throw new Error('getter'); } });
  for (const value of [null, 1, {}, Promise.reject(new Error('late')), hostile]) ignoreRejection(value);
  invokeSafe(() => { throw new Error('now'); });
  await new Promise(resolve => { setImmediate(resolve); });
});
