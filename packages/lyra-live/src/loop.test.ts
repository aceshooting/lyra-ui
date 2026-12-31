import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeConnector, sleep, textRound, toolRound, type FakeRound } from '../test/fake-connector.js';
import { LiveProviderError, type LiveStreamEvent } from './connector.js';
import { clampLimits, runAgentTurn, type AgentTurnOptions } from './loop.js';
import { defineTool, type LiveTool } from './tools.js';
import type { JsonValue, LiveMessage, LivePart, LiveWireEvent } from './types.js';

const objectSchema = { type: 'object', properties: { q: { type: 'string' } }, additionalProperties: false } as const;

function tool(name: string, run: LiveTool['run']): LiveTool {
  return defineTool({ name, description: `${name} tool`, inputSchema: objectSchema, run });
}

const prior: LiveMessage[] = [
  { role: 'user', parts: [{ type: 'text', text: 'earlier' }] },
  { role: 'assistant', parts: [{ type: 'text', text: 'earlier answer' }] },
];

function turn(rounds: FakeRound[], extra: Partial<AgentTurnOptions> = {}) {
  const connector = fakeConnector(rounds);
  const events: LiveWireEvent[] = [];
  const options: AgentTurnOptions = {
    connector, model: 'model-a', system: 'sys', history: prior, prompt: 'Show rainfall', tools: [],
    signal: new AbortController().signal, onEvent: event => events.push(event), ...extra,
  };
  return { connector, events, run: () => runAgentTurn(options) };
}

const types = (events: LiveWireEvent[]) => events.map(event => event.type);
const userText = (message: LiveMessage | undefined) => (message?.parts ?? []).map(part => (part.type === 'text' ? part.text : '')).join('|');
const results = (message: LiveMessage | undefined) =>
  (message?.parts ?? []).filter((part): part is Extract<LivePart, { type: 'tool-result' }> => part.type === 'tool-result');

test('a plain text turn streams text, ends with done and appends two messages', async () => {
  const { events, run, connector } = turn([[{ type: 'text-delta', text: 'Hel' }, ...textRound('lo')]]);
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(result.history.length, prior.length + 2);
  assert.deepEqual(result.history.slice(0, 2), prior);
  assert.deepEqual(result.history[3], { role: 'assistant', parts: [{ type: 'text', text: 'Hello' }] });
  assert.deepEqual(types(events), ['text', 'text', 'done']);
  const done = events.at(-1);
  assert.ok(done?.type === 'done');
  assert.deepEqual(done.history, result.history);
  assert.equal(done.provider, 'fake');
  assert.equal(done.model, 'model-a');
  assert.equal(done.usageSource, 'provider');
  assert.equal(done.stopReason, 'end');
  assert.equal(connector.requests[0]?.messages.length, prior.length + 1);
  assert.equal(connector.requests[0]?.maxTokens, 16000);
});

test('a tool round then a text round appends four messages and runs tools in parallel', async () => {
  const spans: Record<string, [number, number]> = {};
  const timed = (name: string) => tool(name, async () => {
    const start = Date.now();
    await sleep(60);
    spans[name] = [start, Date.now()];
    return `${name} ok`;
  });
  const { events, run, connector } = turn(
    [toolRound([{ id: 'c1', name: 'alpha', input: { q: 'a' } }, { id: 'c2', name: 'beta', input: {} }]), textRound('done')],
    { tools: [timed('alpha'), timed('beta')] },
  );
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(result.history.length, prior.length + 4);
  const [alpha, beta] = [spans['alpha'], spans['beta']];
  assert.ok(alpha && beta);
  assert.ok(alpha[0] < beta[1] && beta[0] < alpha[1], 'both tools overlap in time');
  assert.deepEqual(results(result.history[4]).map(part => [part.id, part.output, part.isError ?? false]), [['c1', 'alpha ok', false], ['c2', 'beta ok', false]]);
  assert.equal(connector.requests[1]?.messages.length, prior.length + 3);
  assert.deepEqual(connector.requests[0]?.tools.map(spec => spec.name), ['alpha', 'beta']);
  const toolEvents = events.filter(event => event.type === 'tool');
  assert.deepEqual(toolEvents.map(event => event.type === 'tool' && `${event.id}:${event.state}`).sort(), ['c1:done', 'c1:running', 'c2:done', 'c2:running']);
  const running = toolEvents.find(event => event.type === 'tool' && event.id === 'c1' && event.state === 'running');
  assert.deepEqual(running?.type === 'tool' && running.input, { q: 'a' });
  const done = toolEvents.find(event => event.type === 'tool' && event.id === 'c1' && event.state === 'done');
  assert.ok(done?.type === 'tool' && typeof done.ms === 'number' && done.ms >= 0);
  assert.deepEqual(events.filter(event => event.type === 'status').map(event => event.type === 'status' && event.tool).sort(), ['alpha', 'beta']);
});

test('the default round cap ends the turn with too-many-rounds before a seventh call', async () => {
  let runs = 0;
  const echo = tool('echo', async () => {
    runs += 1;
    return 'again';
  });
  const rounds = Array.from({ length: 8 }, (_, i) => toolRound([{ id: `c${i}`, name: 'echo', input: {} }]));
  const { events, run, connector } = turn(rounds, { tools: [echo] });
  const result = await run();
  assert.equal(result.ok, false);
  assert.equal(result.error, 'too-many-rounds');
  assert.equal(connector.calls, 6);
  assert.equal(runs, 5, 'the last allowed round does not run tools whose results would be discarded');
  assert.deepEqual(result.history, prior);
  assert.deepEqual(events.at(-1), { type: 'error', code: 'too-many-rounds' });
});

test('calls past the per-round cap are answered with an error result and never run', async () => {
  let runs = 0;
  const counted = tool('count', async () => {
    runs += 1;
    return 'ok';
  });
  const calls = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: 'count', input: {} }));
  const { run } = turn([toolRound(calls), textRound('fine')], { tools: [counted] });
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(runs, 8);
  const answered = results(result.history[4]);
  assert.equal(answered.length, 10);
  assert.deepEqual(answered.slice(8).map(part => [part.output, part.isError]), [['too many tool calls', true], ['too many tool calls', true]]);
});

test('truncates history when the stream dies inside a tool call', async () => {
  let ran = false;
  const never = tool('never', async () => {
    ran = true;
    return 'no';
  });
  // The connector discards a partial tool call, so the loop sees text and then the failure.
  const cut: FakeRound = { events: [{ type: 'text-delta', text: 'Let me ' }], fail: new LiveProviderError('provider-stream') };
  const first = turn([cut], { tools: [never] });
  const failed = await first.run();
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'provider-stream');
  assert.deepEqual(failed.history, prior);
  assert.equal(ran, false);
  assert.deepEqual(first.events.at(-1), { type: 'error', code: 'provider-stream' });
  assert.equal(first.connector.calls, 1, 'a failure after the first event is never retried');

  // Cut in a later round, after a complete tool exchange: the whole turn is still discarded.
  const later = turn([toolRound([{ id: 'c1', name: 'never', input: {} }]), { events: [{ type: 'text-delta', text: 'x' }] }], { tools: [never] });
  const dropped = await later.run();
  assert.equal(dropped.error, 'provider-stream', 'a stream that ends without stop failed');
  assert.deepEqual(dropped.history, prior);
});

test('tool output over maxToolOutputBytes becomes an error result that asks for less', async () => {
  const sized = tool('sized', async input => (input as { q: string }).q);
  const calls = [{ id: 'fits', name: 'sized', input: { q: '\u00e9'.repeat(511) } }, { id: 'over', name: 'sized', input: { q: '\u00e9'.repeat(512) } }];
  const { run, events } = turn([toolRound(calls), textRound('fine')], { tools: [sized], limits: { maxToolOutputBytes: 1024 } });
  const result = await run();
  assert.equal(result.ok, true);
  const [fits, over] = results(result.history[4]);
  assert.equal(fits?.output, '\u00e9'.repeat(511), '1024 bytes as JSON');
  assert.deepEqual([over?.output, over?.isError], ['tool output is over 1024 bytes; ask for less data', true]);
  assert.equal(events.filter(event => event.type === 'tool' && event.state === 'error').length, 1);
  assert.equal(clampLimits({ maxToolOutputBytes: 1e9 }).maxToolOutputBytes, 524288);
  assert.equal(clampLimits({ maxToolOutputBytes: 10 }).maxToolOutputBytes, 131072);
});

test('the owner and the tool error hook reach every tool call of a turn', async () => {
  const errors: unknown[] = [];
  const cause = new Error('boom');
  const broken = tool('broken', async (_input, ctx) => {
    assert.deepEqual(ctx.owner, { user: 'ada' });
    throw cause;
  });
  const { run } = turn([toolRound([{ id: 'c1', name: 'broken', input: {} }]), textRound('fine')], {
    tools: [broken], owner: { user: 'ada' }, onToolError: (error, name) => void errors.push([error, name]),
  });
  const result = await run();
  assert.equal(results(result.history[4])[0]?.output, 'tool failed');
  assert.deepEqual(errors, [[cause, 'broken']]);
});

test('unknown tool and unparseable input become error results', async () => {
  let ran = 0;
  const known = tool('known', async () => {
    ran += 1;
    return 'ran';
  });
  const { run, connector } = turn(
    [toolRound([{ id: 'u1', name: 'missing', input: {} }, { id: 'u2', name: 'known', input: '{"q": ' }]), textRound('recovered')],
    { tools: [known] },
  );
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(ran, 0);
  const answered = results(result.history[4]);
  assert.deepEqual(answered.map(part => [part.id, part.isError]), [['u1', true], ['u2', true]]);
  assert.match(String(answered[0]?.output), /unknown tool/u);
  assert.match(String(answered[1]?.output), /not valid JSON/u);
  assert.ok(answered.every(part => String(part.output).length <= 200), 'messages stay short');
  assert.equal(connector.calls, 2, 'the loop continues after error results');
  const call = result.history[3]?.parts.find(part => part.type === 'tool-call' && part.id === 'u2');
  assert.deepEqual(call, { type: 'tool-call', id: 'u2', name: 'known', input: '{"q": ' });
});

test('aborting mid-stream returns aborted with the history unchanged', async () => {
  const controller = new AbortController();
  const { events, run } = turn([{ events: [{ type: 'text-delta', text: 'partial' }], waitForAbort: true, onEvent: () => controller.abort() }], { signal: controller.signal });
  const result = await run();
  assert.equal(result.error, 'aborted');
  assert.deepEqual(result.history, prior);
  assert.deepEqual(events.at(-1), { type: 'error', code: 'aborted' });
});

test('aborting while a tool runs aborts the signal the tool received', async () => {
  const controller = new AbortController();
  let seen: AbortSignal | undefined;
  const slow = tool('slow', (_input, ctx) => {
    seen = ctx.signal;
    setTimeout(() => controller.abort(), 10);
    return new Promise(resolve => ctx.signal.addEventListener('abort', () => resolve('late'), { once: true }));
  });
  const { run, connector } = turn([toolRound([{ id: 's1', name: 'slow', input: {} }]), textRound('never')], { tools: [slow], signal: controller.signal });
  const result = await run();
  assert.equal(result.error, 'aborted');
  assert.equal(seen?.aborted, true);
  assert.deepEqual(result.history, prior);
  assert.equal(connector.calls, 1);
});

test('a network error before the first event is retried exactly once', async () => {
  const network = () => ({ fail: new LiveProviderError('network') });
  const once = turn([network(), textRound('second try')]);
  const recovered = await once.run();
  assert.equal(recovered.ok, true);
  assert.equal(once.connector.calls, 2);

  const twice = turn([network(), network(), textRound('never')]);
  const failed = await twice.run();
  assert.equal(failed.error, 'network');
  assert.equal(twice.connector.calls, 2);

  const other = turn([{ fail: new LiveProviderError('provider-unavailable') }, textRound('never')]);
  assert.equal((await other.run()).error, 'provider-unavailable');
  assert.equal(other.connector.calls, 1, 'only network errors are retried');

  const late = turn([{ events: [{ type: 'text-delta', text: 'a' }], fail: new LiveProviderError('network') }, textRound('never')]);
  assert.equal((await late.run()).error, 'network');
  assert.equal(late.connector.calls, 1, 'never after the first event');
});

test('usage is summed across rounds and priced into done', async () => {
  const echo = tool('echo', async () => 'ok');
  const priced: unknown[] = [];
  const { events, run } = turn(
    [toolRound([{ id: 'c1', name: 'echo', input: {} }], { input: 100, output: 10, cacheRead: 5 }), textRound('x', { input: 200, output: 20 })],
    { tools: [echo], usageSource: 'browser', price: (...args) => (priced.push(args), 0.25) },
  );
  const result = await run();
  assert.deepEqual(result.usage, { input: 300, output: 30, cacheRead: 5 });
  const done = events.at(-1);
  assert.ok(done?.type === 'done');
  assert.equal(done.costUsd, 0.25);
  assert.equal(done.usageSource, 'browser');
  assert.deepEqual(priced, [['fake', 'model-a', { input: 300, output: 30, cacheRead: 5 }]]);

  for (const bad of [() => Number.NaN, () => -1, () => undefined, () => { throw new Error('no price'); }]) {
    const unpriced = turn([textRound('x')], { price: bad });
    await unpriced.run();
    const last = unpriced.events.at(-1);
    assert.ok(last?.type === 'done' && !('costUsd' in last));
  }
});

test('a stopped or broken turn counts and prices the round it ended in', async () => {
  const echo = tool('echo', async () => 'ok');
  const first = toolRound([{ id: 'c1', name: 'echo', input: {} }], { input: 100, output: 10 });
  const priced: unknown[] = [];
  const price = (...args: unknown[]): number => (priced.push(args[2]), 0.5);
  const broken = turn([first, { events: [{ type: 'usage', usage: { input: 200, output: 1 } }, { type: 'text-delta', text: 'x' }], fail: new LiveProviderError('provider-stream') }], { tools: [echo], price });
  const result = await broken.run();
  assert.equal(result.error, 'provider-stream');
  assert.deepEqual(result.usage, { input: 300, output: 11, estimated: true });
  assert.equal(result.costUsd, 0.5);
  assert.deepEqual(priced, [{ input: 300, output: 11, estimated: true }]);

  const controller = new AbortController();
  const stopped = await turn([{ events: [{ type: 'text-delta', text: 'partial' }], waitForAbort: true, onEvent: () => controller.abort() }], { signal: controller.signal }).run();
  assert.deepEqual(stopped.usage, { input: 0, output: 0, estimated: true }, 'a provider that had not reported yet');
  // A connector stream that ends normally right after the signal aborts still settles as aborted (loop.ts:213).
  const controllerEnd = new AbortController();
  const endedAborted = await runAgentTurn({
    connector: {
      provider: 'fake',
      async *stream() {
        yield { type: 'text-delta', text: 'x' };
        controllerEnd.abort();
      },
    },
    model: 'm',
    system: 's',
    history: [],
    prompt: 'hi',
    tools: [],
    signal: controllerEnd.signal,
    onEvent() {},
  });
  assert.equal(endedAborted.error, 'aborted');
  const refused = await turn([[...textRound('no').slice(0, 2), { type: 'stop', reason: 'refusal' }]]).run();
  assert.deepEqual(refused.usage, { input: 10, output: 5 }, 'a complete round counts once');
});

test('a reply cut by the output limit is done when it is text and too-long otherwise', async () => {
  const cut = (...events: LiveStreamEvent[]): FakeRound => [...events, { type: 'usage', usage: { input: 1, output: 9 } }, { type: 'stop', reason: 'max-tokens' }];
  const text = turn([cut({ type: 'text-delta', text: 'The first half' })]);
  const kept = await text.run();
  assert.equal(kept.ok, true);
  assert.equal(kept.stopReason, 'max-tokens');
  assert.deepEqual(kept.history.at(-1), { role: 'assistant', parts: [{ type: 'text', text: 'The first half' }] });
  const last = text.events.at(-1);
  assert.ok(last?.type === 'done' && last.stopReason === 'max-tokens');

  let ran = false;
  const never = tool('never', async () => { ran = true; return 'no'; });
  for (const events of [[], [{ type: 'text-delta' as const, text: ' ' }], [{ type: 'text-delta' as const, text: 'Here:' }, { type: 'tool-call' as const, id: 'c1', name: 'never', input: '{"q": "a' }]]) {
    const { run, connector } = turn([cut(...events), textRound('never')], { tools: [never] });
    const result = await run();
    assert.equal(result.error, 'too-long');
    assert.deepEqual(result.history, prior);
    assert.equal(connector.calls, 1, 'the model is not asked to write the same call again');
  }
  assert.equal(ran, false);
});

test('an unknown stop fails only when the reply is empty', async () => {
  const other = (...events: LiveStreamEvent[]): FakeRound => [...events, { type: 'stop', reason: 'other' }];
  assert.equal((await turn([other()]).run()).error, 'provider-stream');
  const said = await turn([other({ type: 'text-delta', text: 'Done.' })]).run();
  assert.equal(said.ok, true);
  assert.equal(said.stopReason, 'other');
});

test('clampLimits applies defaults and hard caps', () => {
  assert.deepEqual(clampLimits(), {
    maxRounds: 6, maxToolCallsPerRound: 8, toolTimeoutMs: 15000, maxTokens: 16000, maxPromptChars: 4000, maxTurns: 10, maxServerToolUses: 6, maxToolOutputBytes: 131072,
  });
  const capped = clampLimits({
    maxRounds: 99,
    toolTimeoutMs: 1e9,
    maxTokens: 1e9,
    maxTurns: 1000,
    maxToolCallsPerRound: 1000,
    maxToolCallsPerTurn: 999,
    maxTurnInputTokens: 99_000_000,
    maxTurnOutputTokens: 9_000_000,
  });
  assert.equal(capped.maxRounds, 24);
  assert.equal(capped.toolTimeoutMs, 300_000);
  assert.equal(capped.maxTokens, 64000);
  assert.equal(capped.maxTurns, 50);
  assert.equal(capped.maxToolCallsPerRound, 32);
  assert.equal(capped.maxToolCallsPerTurn, 256);
  assert.equal(capped.maxTurnInputTokens, 10_000_000);
  assert.equal(capped.maxTurnOutputTokens, 500_000);
  const invalid = clampLimits({
    maxRounds: Number.NaN,
    maxTokens: -5,
    maxTurns: 0,
    maxServerToolUses: Infinity,
    maxToolCallsPerTurn: 0,
    maxTurnInputTokens: Number.NaN,
    maxTurnOutputTokens: -1,
  });
  assert.equal(invalid.maxRounds, 6);
  assert.equal(invalid.maxTokens, 16000);
  assert.equal(invalid.maxTurns, 10);
  assert.equal(invalid.maxServerToolUses, 6);
  assert.equal(invalid.maxToolCallsPerTurn, undefined);
  assert.equal(invalid.maxTurnInputTokens, undefined);
  assert.equal(invalid.maxTurnOutputTokens, undefined);
  assert.equal(clampLimits({ maxServerToolUses: 0 }).maxServerToolUses, 0, 'zero disables server tools');
  assert.equal(clampLimits({ maxRounds: 3.7 }).maxRounds, 3);
});

test('an over-long or empty prompt fails with request before any provider call', async () => {
  for (const prompt of ['a'.repeat(4001), '   ']) {
    const { run, connector, events } = turn([textRound('never')], { prompt });
    const result = await run();
    assert.equal(result.error, 'request');
    assert.equal(connector.calls, 0);
    assert.deepEqual(events, [{ type: 'error', code: 'request' }]);
  }
  const { run } = turn([textRound('ok')], { prompt: 'a'.repeat(4000) });
  assert.equal((await run()).ok, true);
});

test('a full conversation fails with conversation-full before any provider call', async () => {
  const turns = (n: number): LiveMessage[] => Array.from({ length: n }, (_, i) => [
    { role: 'user' as const, parts: [{ type: 'text' as const, text: `q${i}` }] },
    { role: 'assistant' as const, parts: [{ type: 'text' as const, text: `a${i}` }] },
  ]).flat();
  const full = turn([textRound('never')], { history: turns(10) });
  assert.equal((await full.run()).error, 'conversation-full');
  assert.equal(full.connector.calls, 0);
  const room = turn([textRound('ok')], { history: turns(9) });
  assert.equal((await room.run()).ok, true);
  const raised = turn([textRound('ok')], { history: turns(10), limits: { maxTurns: 11 } });
  assert.equal((await raised.run()).ok, true);
});

test('locale, host context and view context form the context part of the user message', async () => {
  const { run, connector } = turn([textRound('ok')], { locale: 'fr-ca', context: 'Today is 2026-12-18.', viewContext: '{"board":1}' });
  const result = await run();
  assert.equal(result.ok, true);
  const user = connector.requests[0]?.messages.at(-1);
  assert.equal(user?.role, 'user');
  assert.equal(user?.parts[0]?.type === 'text' && user.parts[0].text, 'Show rainfall');
  const context = userText(user).split('|')[1] ?? '';
  assert.match(context, /^<context>\n/u);
  assert.match(context, /fr-CA/u);
  assert.ok(context.indexOf('fr-CA') < context.indexOf('Today is') && context.indexOf('Today is') < context.indexOf('{"board":1}'));
  assert.deepEqual(result.history[2], user);

  const plain = turn([textRound('ok')]);
  await plain.run();
  assert.equal(plain.connector.requests[0]?.messages.at(-1)?.parts.length, 1, 'no context part without context');
});

test('an invalid locale or oversized host context fails with request', async () => {
  for (const extra of [{ locale: 'not a locale' }, { locale: `en-${'a'.repeat(40)}` }, { context: 'x'.repeat(2049) }, { context: 'é'.repeat(1025) }]) {
    const { run, connector } = turn([textRound('never')], extra);
    assert.equal((await run()).error, 'request', JSON.stringify(extra).slice(0, 40));
    assert.equal(connector.calls, 0);
  }
  const { run } = turn([textRound('ok')], { context: 'x'.repeat(2048) });
  assert.equal((await run()).ok, true);
});

test('server-tool uses past the per-turn cap fail with search-limit', async () => {
  const search = (n: number) => [{ type: 'provider-block' as const, block: { kind: 'search', n } }, { type: 'usage' as const, usage: { input: 1, output: 1, serverTools: { web_search: n } } }, { type: 'stop' as const, reason: 'pause' as const }];
  const over = turn([search(4), [...search(3).slice(0, 2), { type: 'stop', reason: 'end' }]]);
  const failed = await over.run();
  assert.equal(failed.error, 'search-limit');
  assert.deepEqual(failed.history, prior);
  assert.equal(failed.usage.serverTools?.['web_search'], 7, 'usage still reports what was spent');
  const within = turn([search(3), [...search(3).slice(0, 2), { type: 'stop', reason: 'end' }]]);
  const ok = await within.run();
  assert.equal(ok.ok, true);
  assert.equal(within.connector.calls, 2, 'a pause continues without tool results');
  assert.equal(within.connector.requests[1]?.messages.at(-1)?.role, 'assistant');
});

test('provider refusal and context-full stops become error codes', async () => {
  for (const reason of ['refusal', 'context-full'] as const) {
    const { run } = turn([[{ type: 'text-delta', text: 'no' }, { type: 'stop', reason }]]);
    const result = await run();
    assert.equal(result.error, reason);
    assert.deepEqual(result.history, prior);
  }
});

test('the language line names the language in English with its tag', async () => {
  const { run, connector } = turn([textRound('ok')], { locale: 'fr' });
  await run();
  assert.match(userText(connector.requests[0]?.messages.at(-1)), /Language: write the reply in French \(fr\)\./u);
});

test('serverTools false reaches every model request of the turn; a refusal category reaches the result', async () => {
  const stripped = turn([toolRound([{ id: 'c1', name: 'nope', input: {} }]), textRound('ok')], { serverTools: false });
  await stripped.run();
  assert.deepEqual(stripped.connector.requests.map(r => r.serverTools), [false, false]);
  const plain = turn([textRound('ok')]);
  await plain.run();
  assert.equal('serverTools' in plain.connector.requests[0]!, false);
  const refused = turn([[{ type: 'stop', reason: 'refusal', category: 'bio' }]]);
  const result = await refused.run();
  assert.equal(result.error, 'refusal');
  assert.equal(result.refusalCategory, 'bio');
  assert.deepEqual(refused.events.at(-1), { type: 'error', code: 'refusal' });
});

test('non-JSON tool output fails that call cleanly with onToolError and duplicate tool specs are deduplicated', async () => {
  const reported: string[] = [];
  const badJson = tool('bad_json', async () => ({ count: 1n }) as unknown as string);
  const dupA = tool('dup', async () => 'first');
  const dupB = tool('dup', async () => 'second');
  const { run, connector, events } = turn(
    [toolRound([{ id: 'c1', name: 'bad_json', input: {} }]), textRound('Recovered.')],
    { tools: [badJson, dupA, dupB], onToolError: (_err, name) => void reported.push(name) },
  );
  const result = await run();
  assert.equal(result.ok, true);
  assert.deepEqual(reported, ['bad_json']);
  assert.deepEqual(connector.requests[0]!.tools.map(t => t.name), ['bad_json', 'dup']);
  const closed = events.find(e => e.type === 'tool' && e.id === 'c1' && e.state === 'error');
  assert.ok(closed && closed.type === 'tool' && closed.summary === 'tool failed');
});

test('requiresApproval pauses for approval, executes when approved, denies cleanly, and fails closed without approveTool', async () => {
  let runs = 0;
  const guarded = defineTool({
    name: 'delete_record',
    description: 'Delete a record.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    requiresApproval: true,
    run: async (input) => {
      runs += 1;
      return `deleted:${String((input as Record<string, unknown>)['id'])}`;
    },
  });

  // 1. Omitting approveTool fails closed without running the tool.
  const noHandler = turn([toolRound([{ id: 'c1', name: 'delete_record', input: { id: '42' } }]), textRound('Cancelled.')], { tools: [guarded] });
  const r1 = await noHandler.run();
  assert.equal(r1.ok, true);
  assert.equal(runs, 0);
  assert.ok(noHandler.events.some(e => e.type === 'approval-request' && e.callId === 'c1' && e.name === 'delete_record'));
  assert.ok(noHandler.events.some(e => e.type === 'approval-decision' && e.callId === 'c1' && e.approved === false));
  const deniedPart = noHandler.connector.requests[1]!.messages.at(-1)!.parts[0];
  assert.deepEqual(deniedPart, { type: 'tool-result', id: 'c1', name: 'delete_record', output: 'tool call denied by user', isError: true });

  // 2. Approving runs the tool and returns its output.
  const approved = turn([toolRound([{ id: 'c2', name: 'delete_record', input: { id: '99' } }]), textRound('Deleted.')], {
    tools: [guarded],
    approveTool: async (req) => {
      assert.equal(req.callId, 'c2');
      assert.equal(req.name, 'delete_record');
      assert.deepEqual(req.args, { id: '99' });
      return true;
    },
  });
  const r2 = await approved.run();
  assert.equal(r2.ok, true);
  assert.equal(runs, 1);
  assert.ok(approved.events.some(e => e.type === 'approval-decision' && e.callId === 'c2' && e.approved === true));
  const okPart = approved.connector.requests[1]!.messages.at(-1)!.parts[0];
  assert.deepEqual(okPart, { type: 'tool-result', id: 'c2', name: 'delete_record', output: 'deleted:99' });

  // 3. Invalid input fails schema validation before asking for approval.
  let askedInvalid = false;
  const invalid = turn([toolRound([{ id: 'c3', name: 'delete_record', input: {} }]), textRound('Fixed.')], {
    tools: [guarded],
    approveTool: async () => { askedInvalid = true; return true; },
  });
  await invalid.run();
  assert.equal(askedInvalid, false);
  assert.equal(runs, 1);

  // 4. Predicate requiresApproval skips safe args and fails closed on throw; abort unblocks pending approval.
  let predicateRuns = 0;
  const conditional = defineTool({
    name: 'transfer',
    description: 'Transfer funds.',
    inputSchema: { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'], additionalProperties: false },
    requiresApproval: (args) => {
      const { amount } = args as { amount: number };
      if (amount === -1) throw new Error('predicate bug');
      return amount >= 100;
    },
    run: async () => { predicateRuns += 1; return 'ok'; },
  });
  const asked: number[] = [];
  const mixed = turn([
    toolRound([
      { id: 's1', name: 'transfer', input: { amount: 10 } },
      { id: 's2', name: 'transfer', input: { amount: -1 } },
    ]),
    textRound('Done.'),
  ], {
    tools: [conditional],
    approveTool: async (req) => { asked.push((req.args as { amount: number }).amount); return false; },
  });
  await mixed.run();
  assert.deepEqual(asked, [-1]);
  assert.equal(predicateRuns, 1);

  const ac = new AbortController();
  const pendingAbort = turn([toolRound([{ id: 'a1', name: 'delete_record', input: { id: '7' } }]), textRound('Never.')], {
    tools: [guarded],
    signal: ac.signal,
    approveTool: () => new Promise<boolean>(() => { ac.abort(); }),
  });
  const rAbort = await pendingAbort.run();
  assert.equal(rAbort.error, 'aborted');
  assert.equal(runs, 1);
});

test('a stopped caller, a broken connector and a non-text locale end the turn before or at the first call', async () => {
  const stopped = turn([textRound('never')], { signal: AbortSignal.abort() });
  assert.equal((await stopped.run()).error, 'aborted');
  assert.equal(stopped.connector.calls, 0);
  assert.equal((await turn([]).run()).error, 'failed');
  assert.equal((await turn([textRound('x')], { locale: 7 as unknown as string }).run()).error, 'request');
});

test('a language without an English name is given by its tag alone', async () => {
  for (const [locale, line] of [['qaa', /reply in qaa\./u], ['en-u-ca-gregory', /reply in en-u-ca-gregory\./u]] as const) {
    const t = turn([textRound('x')], { locale });
    await t.run();
    assert.match(userText(t.connector.requests[0]!.messages.at(-1)), line);
  }
});

test('empty text is not streamed and odd server-tool counts are not counted', async () => {
  const t = turn([[{ type: 'text-delta', text: '' }, ...textRound('Hi', { input: 1, output: 1, serverTools: { search: -4, fetch: Number.NaN } })]], { limits: { maxServerToolUses: 1 } });
  assert.equal((await t.run()).ok, true);
  assert.deepEqual(types(t.events), ['text', 'done']);
});

test('an approval hook that throws denies the call', async () => {
  let ran = false;
  const guarded: LiveTool = { ...tool('wipe', async () => { ran = true; return 'x'; }), requiresApproval: true };
  const t = turn([toolRound([{ id: 'c', name: 'wipe', input: {} }]), textRound('ok')], { tools: [guarded], approveTool: async () => { throw new Error('dialog closed'); } });
  assert.equal((await t.run()).ok, true);
  assert.equal(ran, false);
  assert.equal(results(t.connector.requests[1]!.messages.at(-1))[0]!.output, 'tool call denied by user');
});

test('arguments that cannot be copied are refused without a question, and the running event leaves them out', async () => {
  let ran = false;
  let asked = false;
  const guarded: LiveTool = { ...tool('wipe', async () => { ran = true; return 'x'; }), requiresApproval: true };
  const input = { q: () => 'all' } as unknown as JsonValue;
  const t = turn([toolRound([{ id: 'c', name: 'wipe', input }]), textRound('ok')], { tools: [guarded], approveTool: async () => { asked = true; return true; } });
  await t.run();
  assert.deepEqual([ran, asked], [false, false]);
  const steps = t.events.flatMap(event => (event.type === 'tool' ? [event] : []));
  assert.deepEqual(steps.map(step => step.state), ['running', 'error']);
  assert.equal(steps[0]!.input, undefined);
  assert.equal(types(t.events).includes('approval-request'), false);
});

test('a connector that ends normally after a stop does not finish the turn', async () => {
  const controller = new AbortController();
  const connector: AgentTurnOptions['connector'] = { provider: 'fake', async *stream() { yield { type: 'text-delta', text: 'late' }; controller.abort(); yield { type: 'stop', reason: 'end' }; } };
  const { events, run } = turn([], { connector, signal: controller.signal });
  const result = await run();
  assert.deepEqual([result.ok, result.error, result.history.length], [false, 'aborted', prior.length]);
  assert.equal(types(events).includes('done'), false);
});

test('a turn stopped while its last stream closes ends as aborted, not as an answer', async () => {
  const controller = new AbortController();
  const connector = { ...fakeConnector([]), async *stream(): AsyncGenerator<LiveStreamEvent> { yield* textRound('Late'); controller.abort(); } };
  const { run, events } = turn([], { connector, signal: controller.signal });
  const result = await run();
  assert.deepEqual([result.ok, result.error], [false, 'aborted']);
  assert.equal(types(events).includes('done'), false);
});

test('streamRound retries once on a network error before any event and error returns include costUsd when priced', async () => {
  let attempts = 0;
  const flaky = {
    provider: 'fake',
    async *stream(): AsyncGenerator<LiveStreamEvent> {
      attempts += 1;
      if (attempts === 1) throw new LiveProviderError('network');
      yield { type: 'text-delta', text: 'Recovered' };
      yield { type: 'usage', usage: { input: 2, output: 3 } };
      yield { type: 'stop', reason: 'max-tokens' };
    },
  };
  const ok = await turn([], { connector: flaky, price: () => 0.05 }).run();
  assert.equal(attempts, 2);
  assert.equal(ok.ok, true);
  assert.equal(ok.stopReason, 'max-tokens');
  assert.equal(ok.costUsd, 0.05);

  // Error return includes costUsd when usage was recorded before failing.
  const failed = await turn([[{ type: 'usage', usage: { input: 4, output: 1 } }, { type: 'stop', reason: 'refusal', category: 'policy' }]], {
    price: () => 0.01,
  }).run();
  assert.equal(failed.ok, false);
  assert.equal(failed.costUsd, 0.01);
  assert.equal(failed.refusalCategory, 'policy');

  // Aborting synchronously when the closing iterator result's done flag is inspected ends as aborted (loop.ts:213).
  const ac = new AbortController();
  let step = 0;
  const closingAbort: AgentTurnOptions['connector'] = {
    provider: 'fake',
    stream() {
      return {
        [Symbol.asyncIterator]() {
          return {
            async next() {
              if (step++ === 0) return { done: false, value: { type: 'stop', reason: 'end' } as LiveStreamEvent };
              return {
                get done() { ac.abort(); return true as const; },
                value: undefined,
              };
            },
          };
        },
      };
    },
  };
  const lateAbort = await turn([], { connector: closingAbort, signal: ac.signal }).run();
  assert.equal(lateAbort.ok, false);
  assert.equal(lateAbort.error, 'aborted');
});

test('an approved call runs with the arguments that were approved, checked once', async () => {
  let checks = 0;
  const ran: unknown[] = [];
  const guarded: LiveTool = {
    ...tool('report', async input => { ran.push(input); return 'ok'; }),
    requiresApproval: true,
    validate: input => ({ ok: true, value: { ...(input as Record<string, string>), revision: ++checks } }),
  };
  let shown: unknown;
  const t = turn([toolRound([{ id: 'c', name: 'report', input: { month: 'Jan' } }]), textRound('ok')], {
    tools: [guarded],
    approveTool: async ({ args }) => { shown = structuredClone(args); (args as Record<string, unknown>)['month'] = 'Feb'; return true; },
  });
  assert.equal((await t.run()).ok, true);
  assert.deepEqual([shown, ran, checks], [{ month: 'Jan', revision: 1 }, [{ month: 'Jan', revision: 1 }], 1]);
});

test('listeners and the approval predicate cannot edit the arguments seen by later observers', async () => {
  const seen: string[] = [];
  const inspect = (args: unknown, change: string): true => {
    const { period } = args as { period: { month: string } };
    seen.push(period.month);
    period.month = change;
    return true;
  };
  const guarded: LiveTool = {
    ...tool('report', async input => { inspect(input, 'Jun'); return 'ok'; }),
    validate: input => ({ ok: true, value: input as JsonValue }),
    requiresApproval: args => inspect(args, 'Mar'),
  };
  const input = { period: { month: 'Jan' } };
  const t = turn([toolRound([{ id: 'c', name: 'report', input }]), textRound('ok')], {
    tools: [guarded],
    onEvent(event) {
      if (event.type === 'tool' && event.state === 'running') inspect(event.input, 'Feb');
      if (event.type === 'approval-request') inspect(event.args, 'Apr');
    },
    approveTool: ({ args }) => inspect(args, 'May'),
  });
  assert.equal((await t.run()).ok, true);
  assert.deepEqual(seen, ['Jan', 'Jan', 'Jan', 'Jan', 'Jan']);
  assert.equal(input.period.month, 'Jan');
});

test('the predicate, the event, the approver and the tool all get the value that the check admitted', async () => {
  for (const value of ['plain', ['one'], null, 0, false, { label: 'one' }] as JsonValue[]) {
    const seen: unknown[] = [];
    const see = (args: unknown): true => { seen.push(args); return true; };
    const guarded: LiveTool = { ...tool('wipe', async input => { see(input); return 'x'; }), requiresApproval: see, validate: () => ({ ok: true, value }) };
    const t = turn([toolRound([{ id: 'c', name: 'wipe', input: {} }]), textRound('ok')], { tools: [guarded], approveTool: ({ args }) => see(args) });
    assert.equal((await t.run()).ok, true);
    const asked = t.events.find(event => event.type === 'approval-request');
    assert.deepEqual([...seen, asked?.type === 'approval-request' && asked.args], [value, value, value, value]);
  }
});

test('an event callback that fails never adds a second last event or rejects the turn', async () => {
  const types: string[] = [];
  const failing = (on: string, fail: () => unknown) => (event: LiveWireEvent): void => { types.push(event.type); if (event.type === on) return fail() as void; };
  const boom = (): never => { throw new Error('observer'); };
  const cases: [Partial<AgentTurnOptions>, string | undefined, string[]][] = [
    [{ onEvent: failing('done', boom) }, undefined, ['text', 'done']],
    [{ onEvent: failing('done', async () => boom()) }, undefined, ['text', 'done']],
    [{ onEvent: failing('text', async () => boom()) }, undefined, ['text', 'done']],
    [{ onEvent: failing('text', boom) }, 'failed', ['text', 'error']],
    [{ onEvent: failing('error', boom), prompt: '' }, 'request', ['error']],
  ];
  for (const [extra, error, expected] of cases) {
    types.length = 0;
    const result = await turn([textRound('Hi')], extra).run();
    assert.deepEqual([result.ok, result.error, types], [error === undefined, error, expected]);
  }
  // A rejection nobody handles would fail this file.
  await new Promise(resolve => setImmediate(resolve));
});

test('a tool stop without a call or text ends the turn as a broken stream', async () => {
  const t = turn([[{ type: 'stop', reason: 'tool-use' }]]);
  assert.equal((await t.run()).error, 'provider-stream');
});

test('a throwing text listener closes the provider stream', async () => {
  let closed = false;
  const connector: AgentTurnOptions['connector'] = {
    provider: 'fake',
    async *stream() {
      try {
        yield* textRound('Hello');
      } finally {
        closed = true;
      }
    },
  };
  const result = await turn([], {
    connector,
    onEvent(event) { if (event.type === 'text') throw new Error('observer'); },
  }).run();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([result.error, closed], ['failed', true]);
});

test('a throwing tool listener cancels pending siblings and leaves error last', async () => {
  const events: LiveWireEvent[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let signal: AbortSignal | undefined;
  let approvalSignal: AbortSignal | undefined;
  const slow = tool('slow', async (_, ctx) => {
    signal = ctx.signal;
    await pending;
    return 'late';
  });
  const result = await turn([toolRound([
    { id: 'a', name: 'slow', input: {} },
    { id: 'b', name: 'fast', input: {} },
    { id: 'c', name: 'guarded', input: {} },
  ])], {
    tools: [slow, tool('fast', async () => 'ok'), { ...tool('guarded', async () => 'approved'), requiresApproval: true }],
    async approveTool(_, requestSignal) {
      approvalSignal = requestSignal;
      await pending;
      return true;
    },
    onEvent(event) {
      events.push(event);
      if (event.type === 'tool' && event.id === 'b' && event.state === 'done') throw new Error('observer');
    },
  }).run();
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.error, 'failed');
  assert.deepEqual(events.at(-1), { type: 'error', code: 'failed' });
  assert.equal(signal?.aborted, true);
  assert.equal(approvalSignal?.aborted, true);
});

test('a listener that stops the turn does not pull another provider event', async () => {
  const controller = new AbortController();
  let resumed = false;
  const result = await turn([{ events: textRound('Hello'), onEvent: () => { resumed = true; } }], {
    signal: controller.signal,
    onEvent(event) { if (event.type === 'text') controller.abort(); },
  }).run();
  assert.deepEqual([result.error, resumed], ['aborted', false]);
});

test('a throwing running listener stops queued tools and skips later calls', async () => {
  const started: string[] = [];
  let runs = 0;
  const result = await turn([toolRound(['a', 'b', 'c'].map(id => ({ id, name: 'work', input: {} })))], {
    tools: [tool('work', async () => ++runs)],
    onEvent(event) {
      if (event.type !== 'tool' || event.state !== 'running') return;
      started.push(event.id);
      if (event.id === 'b') throw new Error('observer');
    },
  }).run();
  assert.deepEqual([result.error, started, runs], ['failed', ['a', 'b'], 0]);
});
