import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateLineup, evaluateModel, type EvaluationChunk, type EvaluationModel } from './evaluation.js';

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
