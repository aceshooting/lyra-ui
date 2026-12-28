import assert from 'node:assert/strict';
import test from 'node:test';
import { configuredLineup, evaluateLineup, evaluateModel, evaluateSemantics, summarizeMeasurements, type EvaluationChunk, type EvaluationModel } from './evaluation.js';
import type { LyraGenView } from './types.js';

const budget = { maxCalls: 4, timeoutMs: 1000, maxInputBytes: 4096, maxOutputBytes: 4096, maxTokens: 1000, maxCostUsd: 0.3, maxCostUsdPerCall: 0.1 };
const model = (id: string): EvaluationModel => ({ provider: 'test', id, label: 'Opus' });
const streaming = (...chunks: EvaluationChunk[]) => async () => (async function* () { yield* chunks; })();

test('cumulative usage cannot fall back, and arrays or undefined members are handled', async () => {
  const rollback = await evaluateModel({ model: model('a'), prompt: 'p', budget, provider: streaming({ text: 'a', usage: { costUsd: 0.05 } }, { text: 'b', usage: { costUsd: 0.01 } }) });
  assert.deepEqual([rollback.status, rollback.error], ['provider-error', 'invalid-provider-usage']);
  const array = await evaluateModel({ model: model('a'), prompt: 'p', budget, provider: streaming({ text: 'a', usage: [] as unknown as EvaluationChunk['usage'] }) });
  assert.deepEqual([array.status, array.error], ['provider-error', 'invalid-provider-usage']);
  const kept = await evaluateModel({ model: model('a'), prompt: 'p', budget, provider: streaming({ text: 'a', usage: { costUsd: 0.05 } }, { text: 'b', usage: { costUsd: undefined, outputTokens: 3 } }) });
  assert.equal(kept.status, 'complete');
  assert.equal(kept.usage.costUsd, 0.05);
});

test('a lineup spends its budget exactly, without floating-point drift', async () => {
  const reports = await evaluateLineup({ prompt: 'p', budget, models: [model('a'), model('b'), model('c')], providers: { test: streaming({ text: 'ok', usage: { costUsd: 0.1 } }) } });
  assert.deepEqual(reports.map(report => report.status), ['complete', 'complete', 'complete']);
});

test('a malformed request is reported, not thrown', async () => {
  const report = await evaluateModel({ model: model('a'), prompt: 42 as unknown as string, budget, provider: streaming() });
  assert.deepEqual([report.status, report.error], ['budget-exceeded', 'request-budget']);
  const nameless = await evaluateModel({ model: { provider: 'test', id: 7 } as unknown as EvaluationModel, prompt: 'p', budget, provider: streaming() });
  assert.equal(nameless.status, 'budget-exceeded');
});

test('a lineup names exact models, and a provider answer that is no chunk or no usage ends the call', async () => {
  assert.deepEqual(configuredLineup({ Opus: { provider: 'test', id: 'exact', label: 'mine' } }), [{ provider: 'test', id: 'exact', label: 'Opus' }]);
  assert.throws(() => configuredLineup({ Opus: { provider: ' ', id: 'exact', label: 'x' } }), TypeError);
  const cases: [unknown, string][] = [
    [null, 'invalid-provider-chunk'], [{ text: 7 }, 'invalid-provider-chunk'], [{ text: '', usage: { costUsd: -1 } }, 'invalid-provider-usage'], [{ text: '', usage: { inputTokens: 1.5 } }, 'invalid-provider-usage'],
    [{ text: '', usage: { other: 1 } }, 'invalid-provider-usage'], [{ text: '', usage: { inputTokens: 1001 } }, 'provider-usage'], [{ text: '', usage: { costUsd: 0.2 } }, 'provider-usage'], [{ text: 'x'.repeat(4097) }, 'output-bytes'],
  ];
  for (const [chunk, code] of cases) assert.equal((await evaluateModel({ model: model('m'), prompt: 'p', budget, provider: streaming(chunk as EvaluationChunk) })).error, code, JSON.stringify(chunk)?.slice(0, 60));
});

test('a stopped caller, a missing adapter and an unusable budget call no provider; a cleanup that fails changes nothing', async () => {
  let calls = 0;
  const provider = async () => { calls += 1; return streaming()(); };
  assert.equal((await evaluateModel({ model: model('m'), prompt: 'p', budget, provider, signal: AbortSignal.abort() })).status, 'aborted');
  await assert.rejects(evaluateLineup({ models: [model('m')], providers: {}, prompt: 'p', budget }), TypeError);
  await assert.rejects(evaluateLineup({ models: [model('m')], providers: { test: provider }, prompt: 'p', budget: { ...budget, timeoutMs: 0 } }), TypeError);
  assert.deepEqual(await evaluateLineup({ models: [model('m')], providers: { test: provider }, prompt: 'p', budget, signal: AbortSignal.abort() }), []);
  assert.equal(calls, 0);
  const stubborn = async () => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }), return: () => { throw new Error('cleanup'); } }) }) as unknown as AsyncIterable<EvaluationChunk>;
  assert.equal((await evaluateModel({ model: model('m'), prompt: 'p', budget, provider: stubborn })).status, 'complete');
});

test('a semantic check lists every way a node differs from what was asked', () => {
  const view = { version: '1', catalog: { id: 'c', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'root', type: 'text', text: 'A', props: { tone: 'info' } } } as LyraGenView;
  assert.deepEqual(evaluateSemantics(view, { nodes: [{ id: 'gone' }, { id: 'root', type: 'card', text: 'B', action: 'save', props: { tone: 'danger' }, bindings: { value: '/a' } }] }).failures,
    ['gone: missing node', 'root: type mismatch', 'root: text mismatch', 'root: action mismatch', 'root: property tone mismatch', 'root: binding value mismatch']);
  assert.equal(evaluateSemantics(view, { nodes: [{ id: 'root', type: 'text', text: 'A', props: { tone: 'info' } }] }).ok, true);
  for (const samples of [[], [Number.NaN], [-1]]) assert.throws(() => summarizeMeasurements(samples), TypeError);
});

test('output bytes are counted over the stream, also when a chunk ends inside a character', async () => {
  const emoji = '\u{1f600}';
  const report = await evaluateModel({ model: model('a'), prompt: 'p', budget: { ...budget, maxOutputBytes: 4 }, provider: streaming({ text: emoji[0]! }, { text: emoji[1]! }) });
  assert.deepEqual([report.status, report.outputBytes], ['complete', 4]);
});

test('a call that breaks off uses up its reservation in the lineup budget', async () => {
  const calls: string[] = [];
  const reports = await evaluateLineup({ prompt: 'p', budget: { ...budget, maxCostUsd: 0.15 }, models: [model('a'), model('b')], providers: { test: async (request: { model: EvaluationModel }) => {
    calls.push(request.model.id);
    return (async function* () { yield { text: 'x', usage: { costUsd: 0.01 } }; throw new Error('gone'); })();
  } } });
  assert.deepEqual([calls, reports.map(report => report.status)], [['a'], ['provider-error', 'budget-exceeded']]);
});
