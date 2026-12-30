import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { changedQueries, QueryRuns, type QueryCall } from './query-runs.js';
import { resolveLimits } from './schema.js';
import type { JsonValue, LyraGenDataQuery, LyraGenNode, LyraGenView } from './types.js';

const catalog = createCatalog({ id: 'q', version: '1', components: { stack: { tag: 'div', properties: {}, children: true } },
  queries: { sales: { params: { type: 'object', properties: { region: { type: 'string' } }, additionalProperties: false } } } });
const limits = resolveLimits();
const view = (queries: Record<string, LyraGenDataQuery>, surfaceId = 's'): LyraGenView => ({ version: '1', surfaceId, revision: 0, catalog: { id: 'q', version: '1' },
  root: { id: 'root', type: 'stack', children: Object.entries(queries).map(([id, dataQuery]): LyraGenNode => ({ id, type: 'stack', dataQuery })) } });

test('queries run once per parameters, are asked again after a failure and end with their surface', async () => {
  const asked: { readonly params: JsonValue; readonly signal: AbortSignal }[] = [], settled: QueryCall[] = [];
  let failing = true;
  const provider = async (request: { readonly params: JsonValue; readonly signal: AbortSignal }): Promise<JsonValue> => { asked.push(request); if (failing) throw new Error('offline'); return { total: 1 }; };
  const runs = new QueryRuns(() => limits, call => settled.push(call));
  const sync = (shown: LyraGenView | undefined, values: JsonValue = {}): void => runs.sync(shown, values, catalog, limits, provider as never);
  const until = async (count: number): Promise<void> => { while (settled.length < count) await new Promise(resolve => { setImmediate(resolve); }); };
  // An undeclared query and parameters outside the schema are never asked; a filter without a value is left out.
  sync(view({ a: { name: 'sales', paramReads: { region: '/region' } }, b: { name: 'sales' }, gone: { name: 'unknown' }, bad: { name: 'sales', params: { region: 5 } } }));
  await until(1);
  assert.deepEqual(asked.map(request => request.params), [{}]);
  assert.deepEqual([runs.get('a')?.status, runs.get('gone'), runs.get('bad')], ['error', undefined, undefined]);
  failing = false;
  runs.retryFailed();
  const before = runs.read();
  sync(view({ a: { name: 'sales' } }));
  await until(2);
  assert.deepEqual(runs.get('a')?.value, { total: 1 });
  assert.deepEqual([...changedQueries(before, runs.read())].sort(), ['a', 'b']);
  runs.keepSurface('s');
  assert.equal(runs.get('a')?.status, 'ready');
  runs.keepSurface('other');
  assert.equal(runs.get('a'), undefined);
  sync(view({ a: { name: 'sales' } }, 'other'));
  sync(undefined);
  await new Promise(resolve => { setImmediate(resolve); });
  assert.equal(asked.at(-1)?.signal.aborted, true);
  assert.equal(settled.length, 2, 'an ended call is not reported');
});

test('a node keeps its previous result while its own surface asks again, and never that of another surface', async () => {
  const replies: { readonly resolve: (value: JsonValue) => void; readonly reject: (reason: Error) => void }[] = [];
  let settled = 0;
  const provider = (): Promise<JsonValue> => new Promise((resolve, reject) => { replies.push({ resolve, reject }); });
  const runs = new QueryRuns(() => limits, () => { settled++; });
  const show = async (surfaceId: string, region: string): Promise<void> => {
    runs.sync(view({ n: { name: 'sales', params: { region } } }, surfaceId), {}, catalog, limits, provider as never);
    await new Promise(resolve => { setImmediate(resolve); });
  };
  const until = async (count: number): Promise<void> => { while (settled < count) await new Promise(resolve => { setImmediate(resolve); }); };
  const shown = (): unknown => [runs.get('n')?.status, runs.get('n')?.value];
  await show('a', 'eu');
  replies[0]!.resolve({ total: 1 });
  await until(1);
  await show('a', 'us');
  assert.deepEqual(shown(), ['pending', { total: 1 }]);
  await show('b', 'us');
  assert.deepEqual(shown(), ['pending', undefined]);
  replies[2]!.reject(new Error('offline'));
  await until(2);
  assert.deepEqual(shown(), ['error', undefined]);
  await show('a', 'us');
  assert.deepEqual(shown(), ['pending', undefined]);
});

test('two nodes share a call when only the order of their parameters differs', async () => {
  const pair = createCatalog({ ...catalog, queries: { sum: { params: { type: 'object', properties: { a: { type: 'integer' }, b: { type: 'object', properties: { x: { type: 'integer' }, y: { type: 'integer' } } } } } } } });
  const asked: JsonValue[] = [];
  const runs = new QueryRuns(() => limits, () => {});
  runs.sync(view({ one: { name: 'sum', params: { a: 1, b: { x: 1, y: 2 } } }, two: { name: 'sum', params: { b: { y: 2, x: 1 }, a: 1 } }, three: { name: 'sum', params: { a: 1, b: { x: 2, y: 1 } } } }), {}, pair, limits,
    (request => { asked.push(request.params); return {}; }));
  await new Promise(resolve => { setImmediate(resolve); });
  assert.deepEqual(asked, [{ a: 1, b: { x: 1, y: 2 } }, { a: 1, b: { x: 2, y: 1 } }]);
  assert.equal(runs.get('one')?.call, runs.get('two')?.call);
});

test('swapping panels keeps pending and ready calls for the same arguments', async () => {
  const calls: AbortSignal[] = [];
  let finish!: (value: number) => void;
  const pending = new Promise<number>(resolve => { finish = resolve; });
  const runs = new QueryRuns(() => limits, () => {});
  const show = (a: string, b: string): void => runs.sync(view({
    a: { name: 'sales', params: { region: a } },
    b: { name: 'sales', params: { region: b } },
  }), {}, catalog, limits, ({ signal, nodeId }) => {
    calls.push(signal);
    return nodeId === 'a' ? 1 : pending;
  });
  show('eu', 'us');
  await new Promise(resolve => { setImmediate(resolve); });
  show('us', 'eu');
  assert.equal(runs.get('b')?.value, 1, 'the ready result moves immediately');
  finish(2);
  await new Promise(resolve => { setImmediate(resolve); });
  assert.equal(runs.get('a')?.value, 2, 'the original pending call reaches its new panel');
  assert.deepEqual(calls.map(signal => signal.aborted), [false, false]);
  runs.stop();
  assert.deepEqual(calls.map(signal => signal.aborted), [true, true]);
});

test('ending a query skips queued providers and admission of late results', async () => {
  const work: string[] = [];
  const runs = new QueryRuns(() => { work.push('admit'); return limits; }, () => work.push('settled'));
  const show = (): void => runs.sync(view({ a: { name: 'sales' } }), {}, catalog, limits, () => {
    work.push('provide');
    return { total: 1 };
  });
  show();
  runs.stop();
  await new Promise(resolve => { setImmediate(resolve); });
  assert.deepEqual(work, []);
  show();
  await Promise.resolve();
  runs.stop();
  await new Promise(resolve => { setImmediate(resolve); });
  assert.deepEqual(work, ['provide']);
});
