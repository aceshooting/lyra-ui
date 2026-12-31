import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, failure, fakeFetch, fixture, header, headerNames, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import type { LiveStreamEvent, LiveToolSpec } from './connector.js';
import { createOpenAiCompatibleConnector, toOpenAiMessages, type OpenAiCompatibleOptions } from './openai-compatible.js';
import type { JsonValue, LiveMessage, LivePart } from './types.js';

const KEY = 'sk-fixture-key-0002';
const BASE = 'https://llm.example/v1';

function connector(respond: (call: number) => Response | Promise<Response>, captured: Captured[] = [], extra: Partial<OpenAiCompatibleOptions> = {}) {
  return createOpenAiCompatibleConnector({ provider: 'openai', apiKey: KEY, baseUrl: BASE, fetch: fakeFetch(respond, captured), ...extra });
}

async function events(name: string, extra: Partial<OpenAiCompatibleOptions> = {}): Promise<LiveStreamEvent[]> {
  return collect(connector(() => sseResponse(fixture(name)), [], extra).stream(request(), new AbortController().signal));
}

test('OpenAI: text streams, fragmented arguments keyed by index become parsed calls, cached tokens split from input', async () => {
  assert.deepEqual(await events('openai-tool'), [
    { type: 'text-delta', text: 'Checking ' },
    { type: 'text-delta', text: 'two cities.' },
    { type: 'usage', usage: { input: 20, output: 45, cacheRead: 100 } },
    { type: 'tool-call', id: 'call_abc', name: 'get_weather', input: { city: 'Beirut' } },
    { type: 'tool-call', id: 'call_def', name: 'get_weather', input: { city: 'Tripoli', days: 2 } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('Mistral: a complete call in one chunk captures thinking as a provider block without showing it as text', async () => {
  assert.deepEqual(await events('mistral-tool', { provider: 'mistral' }), [
    { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'internal reasoning' }] } },
    { type: 'text-delta', text: 'Looking it up.' },
    { type: 'usage', usage: { input: 80, output: 21 } },
    { type: 'tool-call', id: 'D681PevKs', name: 'get_weather', input: { city: 'Paris' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('DeepSeek: reasoning_content captures as a provider block and prompt_cache_hit_tokens splits from input', async () => {
  assert.deepEqual(await events('deepseek-tool', { provider: 'deepseek', includeUsage: true }), [
    { type: 'usage', usage: { input: 226, output: 150, cacheRead: 1024 } },
    { type: 'provider-block', block: { type: 'reasoning-content', text: 'Need weather for Kyoto.' } },
    { type: 'tool-call', id: 'call_ds_1', name: 'get_weather', input: { city: 'Kyoto' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
  const loud = await collect(connector(() => sseResponse(fixture('deepseek-tool')), [], { provider: 'deepseek', includeUsage: true }).stream(request({ reasoning: 'summary' }), new AbortController().signal));
  assert.deepEqual(loud.filter(e => e.type === 'reasoning-delta').map(e => e.text), ['Need weather ', 'for Kyoto.']);
});

test('Kimi: reasoning_content flushes before text and cached_tokens + cache_write_tokens split from input', async () => {
  assert.deepEqual(await events('kimi-tool', { provider: 'kimi', includeUsage: true }), [
    { type: 'provider-block', block: { type: 'reasoning-content', text: 'Checking Osaka forecast.' } },
    { type: 'text-delta', text: 'Checking now.' },
    { type: 'usage', usage: { input: 23, output: 82, cacheRead: 256, cacheWrite: 30 } },
    { type: 'tool-call', id: 'get_weather:0', name: 'get_weather', input: { city: 'Osaka' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
  const loud = await collect(connector(() => sseResponse(fixture('kimi-tool')), [], { provider: 'kimi', includeUsage: true }).stream(request({ reasoning: 'summary' }), new AbortController().signal));
  assert.deepEqual(loud.filter(e => e.type === 'reasoning-delta').map(e => e.text), ['Checking ', 'Osaka forecast.']);

  // Legacy top-level cached_tokens fallback and saturating subtraction.
  const legacy = 'data: {"choices":[{"index":0,"delta":{"content":"Hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":500,"completion_tokens":40,"cached_tokens":400}}\n\ndata: [DONE]\n\n';
  assert.deepEqual(await collect(connector(() => sseResponse(legacy)).stream(request(), new AbortController().signal)), [
    { type: 'usage', usage: { input: 100, output: 40, cacheRead: 400 } },
    { type: 'text-delta', text: 'Hi' },
    { type: 'stop', reason: 'end' },
  ]);
  const over = 'data: {"choices":[{"index":0,"delta":{"content":"Hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":4,"prompt_tokens_details":{"cached_tokens":8,"cache_write_tokens":5}}}\n\ndata: [DONE]\n\n';
  assert.deepEqual((await collect(connector(() => sseResponse(over)).stream(request(), new AbortController().signal)))[0], {
    type: 'usage',
    usage: { input: 0, output: 4, cacheRead: 8, cacheWrite: 5 },
  });
});

test('Gemini compatibility: parallel calls without index or id get synthesized ids, the signature is kept and stop maps to tool-use', async () => {
  assert.deepEqual(await events('gemini-openai-parallel', { provider: 'gemini-openai' }), [
    { type: 'text-delta', text: 'Comparing both.' },
    { type: 'usage', usage: { input: 60, output: 30 } },
    { type: 'provider-block', block: { type: 'tool-call-extra', callId: 'call_0', extraContent: { google: { thought_signature: 'Y2FsbC1zaWc=' } } } },
    { type: 'tool-call', id: 'call_0', name: 'get_weather', input: { city: 'Beirut' } },
    { type: 'tool-call', id: 'call_1', name: 'get_weather', input: { city: 'Tripoli' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('OVH: fragmented arguments without any usage report an estimated zero usage', async () => {
  assert.deepEqual(await events('ovh-tool', { provider: 'ovh' }), [
    { type: 'tool-call', id: 'chatcmpl-tool-1', name: 'get_weather', input: { city: 'Lyon' } },
    { type: 'usage', usage: { input: 0, output: 0, estimated: true } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('Ollama: a whole call in one chunk and a malformed usage count parse defensively', async () => {
  assert.deepEqual(await events('ollama-tool', { provider: 'ollama' }), [
    { type: 'usage', usage: { input: 0, output: 18, estimated: true } },
    { type: 'tool-call', id: 'call_k3x9', name: 'get_weather', input: { city: 'Byblos' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('vLLM: index-keyed fragments with a trailing usage chunk', async () => {
  assert.deepEqual(await events('vllm-tool', { provider: 'vllm', includeUsage: true }), [
    { type: 'text-delta', text: 'On it.' },
    { type: 'usage', usage: { input: 95, output: 25 } },
    { type: 'tool-call', id: 'chatcmpl-tool-7f2', name: 'get_weather', input: { city: 'Sidon', days: 1 } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('a reused index with a new id starts a new call, and a nameless fragment without keys continues the last one', async () => {
  const chunk = (toolCalls: JsonValue, finish: string | null = null) =>
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: { tool_calls: toolCalls }, finish_reason: finish }] })}\n\n`;
  const body = [
    chunk([{ index: 0, id: 'a', function: { name: 'one', arguments: '{"x":' } }]),
    chunk([{ function: { arguments: '1}' } }]),
    chunk([{ index: 0, id: 'b', function: { name: 'two', arguments: '{}' } }], 'tool_calls'),
    'data: [DONE]\n\n',
  ].join('');
  const out = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  assert.deepEqual(out.filter(event => event.type === 'tool-call'), [
    { type: 'tool-call', id: 'a', name: 'one', input: { x: 1 } },
    { type: 'tool-call', id: 'b', name: 'two', input: {} },
  ]);
});

test('unparseable arguments pass on as the raw string', async () => {
  const body = fixture('ovh-tool').replace('\\"Lyon\\"}', '\\"Lyon\\"');
  const out = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  assert.deepEqual(out[0], { type: 'tool-call', id: 'chatcmpl-tool-1', name: 'get_weather', input: '{"city": "Lyon"' });
});

test('finish reasons map onto the neutral set', async () => {
  const cases: Array<[string, string]> = [['stop', 'end'], ['length', 'max-tokens'], ['content_filter', 'refusal'], ['model_length', 'context-full'], ['something_new', 'other']];
  for (const [wire, neutral] of cases) {
    const body = `data: {"choices":[{"index":0,"delta":{"content":"Hi"},"finish_reason":"${wire}"}]}\n\ndata: [DONE]\n\n`;
    const out = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
    assert.deepEqual(out.at(-1), { type: 'stop', reason: neutral });
  }
});

test('a clean end after a finish reason completes the call even without [DONE]', async () => {
  const out = await collect(connector(() => sseResponse(fixture('mistral-tool').replace('data: [DONE]', ''))).stream(request(), new AbortController().signal));
  assert.deepEqual(out.at(-1), { type: 'stop', reason: 'tool-use' });
});

test('a stream cut inside a tool call fails with provider-stream and emits no tool call', async () => {
  const body = fixture('openai-tool');
  const cut = body.slice(0, body.indexOf('"Tripoli'));
  const seen: LiveStreamEvent[] = [];
  const error = await failure(async () => {
    for await (const event of connector(() => sseResponse(cut)).stream(request(), new AbortController().signal)) seen.push(event);
  });
  assert.equal(error.code, 'provider-stream');
  assert.equal(seen.some(event => event.type === 'tool-call' || event.type === 'stop'), false);
});

test('an error chunk fails with a code and never leaks the provider body or the key', async () => {
  const body = 'data: {"error":{"message":"fixture-provider-body-detail","type":"server_error"}}\n\n';
  const error = await failure(() => collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal)));
  assert.equal(error.code, 'provider-unavailable');
  assert.equal(error.message.includes('fixture-provider-body-detail') || error.message.includes(KEY), false);
  const limited = body.replace('server_error', 'rate_limit_exceeded');
  assert.equal((await failure(() => collect(connector(() => sseResponse(limited)).stream(request(), new AbortController().signal)))).code, 'provider-rate-limit');
});

test('HTTP failures, rejected fetches and aborts map to codes', async () => {
  const cases: Array<[number, string]> = [[401, 'provider-auth'], [403, 'provider-auth'], [429, 'provider-rate-limit'], [400, 'provider-rejected'], [404, 'provider-rejected'], [500, 'provider-unavailable']];
  for (const [status, code] of cases) {
    const error = await failure(() => collect(connector(() => new Response('fixture-provider-body-detail', { status })).stream(request(), new AbortController().signal)));
    assert.equal(error.code, code);
    assert.equal(error.status, status);
    assert.equal(error.message.includes('fixture-provider-body-detail'), false);
  }
  const offline = await failure(() => collect(connector(() => Promise.reject(new TypeError(`fetch failed ${KEY}`))).stream(request(), new AbortController().signal)));
  assert.equal(offline.code, 'network');
  assert.equal(offline.message.includes(KEY), false);
  const controller = new AbortController();
  controller.abort();
  assert.equal((await failure(() => collect(connector(() => Promise.reject(new DOMException('aborted', 'AbortError'))).stream(request(), controller.signal)))).code, 'aborted');
});

test('requests send exactly authorization and content-type, and no authorization without a key', async () => {
  const captured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('ovh-tool')), captured, { baseUrl: `${BASE}/` }).stream(request(), new AbortController().signal));
  assert.equal(captured[0]?.url, `${BASE}/chat/completions`);
  assert.equal(captured[0]?.init.method, 'POST');
  assert.deepEqual(headerNames(captured), ['authorization', 'content-type']);
  assert.equal(header(captured, 'authorization'), `Bearer ${KEY}`);
  const keyless: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('ollama-tool')), keyless, { apiKey: '', baseUrl: 'http://localhost:11434/v1' }).stream(request(), new AbortController().signal));
  assert.deepEqual(headerNames(keyless), ['content-type']);
  assert.equal(JSON.stringify(keyless[0]?.init).includes('Bearer'), false);
});

test('the body carries sorted function tools, the system message, the token parameter and only opted-in extras', async () => {
  const tools: LiveToolSpec[] = [
    { name: 'zeta', description: 'Z', inputSchema: { type: 'object', properties: {} } },
    { name: 'alpha', description: 'A', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
  ];
  const full: Captured[] = [];
  const opts: Partial<OpenAiCompatibleOptions> = { includeUsage: true, effortParam: 'reasoning_effort', maxTokensParam: 'max_completion_tokens' };
  await collect(connector(() => sseResponse(fixture('openai-tool')), full, opts).stream(request({ tools, effort: 'medium' }), new AbortController().signal));
  const body = sentBody(full);
  assert.equal(body['model'], 'model-a');
  assert.equal(body['stream'], true);
  assert.equal(body['max_completion_tokens'], 1000);
  assert.equal('max_tokens' in body, false);
  assert.deepEqual(body['stream_options'], { include_usage: true });
  assert.equal(body['reasoning_effort'], 'medium');
  assert.deepEqual(body['tools'], [
    { type: 'function', function: { name: 'alpha', description: 'A', parameters: { type: 'object', properties: { q: { type: 'string' } } } } },
    { type: 'function', function: { name: 'zeta', description: 'Z', parameters: { type: 'object', properties: {} } } },
  ]);
  assert.deepEqual((body['messages'] as JsonValue[])[0], { role: 'system', content: 'You build dashboards.' });
  const clamp: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('openai-tool')), clamp, opts).stream(request({ effort: 'max' }), new AbortController().signal));
  assert.equal(sentBody(clamp)['reasoning_effort'], 'high');
  const plain: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('openai-tool')), plain).stream(request({ effort: 'high', system: '' }), new AbortController().signal));
  const plainBody = sentBody(plain);
  assert.equal(plainBody['max_tokens'], 1000);
  assert.equal('stream_options' in plainBody || 'reasoning_effort' in plainBody || 'tools' in plainBody, false);
  assert.deepEqual(plainBody['messages'], [{ role: 'user', content: 'Hi' }]);
});

test('neutral history maps to assistant tool_calls and tool messages, provider parts dropped', async () => {
  const captured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('openai-tool')), captured).stream(request({
    system: '',
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Weather?' }] },
      { role: 'assistant', parts: [
        { type: 'provider', provider: 'anthropic', block: { type: 'thinking', signature: 'c2ln' } },
        { type: 'text', text: 'Checking.' },
        { type: 'tool-call', id: 'call_1', name: 'get_weather', input: { city: 'Beirut' } },
        { type: 'tool-call', id: 'call_2', name: 'get_weather', input: '{"city": "Tri' },
      ] },
      { role: 'tool', parts: [
        { type: 'tool-result', id: 'call_1', name: 'get_weather', output: { temp: 21 } },
        { type: 'tool-result', id: 'call_2', name: 'get_weather', output: 'bad input', isError: true },
      ] },
      { role: 'assistant', parts: [{ type: 'tool-call', id: 'call_3', name: 'noop', input: {} }] },
      { role: 'tool', parts: [{ type: 'tool-result', id: 'call_3', name: 'noop', output: 'ok' }] },
      { role: 'user', parts: [{ type: 'text', text: 'Thanks' }, { type: 'text', text: '' }] },
    ],
  }), new AbortController().signal));
  assert.deepEqual(sentBody(captured)['messages'], [
    { role: 'user', content: 'Weather?' },
    { role: 'assistant', content: 'Checking.', tool_calls: [
      { id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Beirut"}' } },
      { id: 'call_2', type: 'function', function: { name: 'get_weather', arguments: '{}' } },
    ] },
    { role: 'tool', tool_call_id: 'call_1', content: '{"temp":21}' },
    { role: 'tool', tool_call_id: 'call_2', content: 'Error: bad input' },
    { role: 'assistant', tool_calls: [{ id: 'call_3', type: 'function', function: { name: 'noop', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'call_3', content: 'ok' },
    { role: 'user', content: 'Thanks' },
  ]);
});

const calls = (...parts: LivePart[]): LiveMessage[] => [
  { role: 'assistant', parts },
  { role: 'tool', parts: parts.flatMap(part => (part.type === 'tool-call' ? [{ type: 'tool-result' as const, id: part.id, name: part.name, output: 'ok' }] : [])) },
];
const call = (id: string): LivePart => ({ type: 'tool-call', id, name: 'get_weather', input: {} });

test('what an endpoint attached to a call goes back with that call, and to no other endpoint', async () => {
  const extraContent = { google: { thought_signature: 'Y2FsbC1zaWc=' } };
  const extra: LivePart = { type: 'provider', provider: 'gemini-openai', block: { type: 'tool-call-extra', callId: 'call_0', extraContent } };
  const sent = async (provider: string): Promise<(JsonValue | undefined)[]> => {
    const captured: Captured[] = [];
    await collect(connector(() => sseResponse(fixture('openai-tool')), captured, { provider }).stream(request({ system: '', messages: calls(extra, call('call_0'), call('call_1')) }), new AbortController().signal));
    return ((sentBody(captured)['messages'] as { tool_calls: Record<string, JsonValue>[] }[])[0]!.tool_calls).map(entry => entry['extra_content']);
  };
  assert.deepEqual(await sent('gemini-openai'), [extraContent, undefined]);
  assert.deepEqual(await sent('openai'), [undefined, undefined]);
});

test('calls without an id, or with one the conversation already has, get their own', async () => {
  const messages = calls(call('call_0'), call('call_k3x9'));
  const ids = async (name: string): Promise<string[]> => (await collect(connector(() => sseResponse(fixture(name))).stream(request({ messages }), new AbortController().signal))).flatMap(event => (event.type === 'tool-call' ? [event.id] : []));
  assert.deepEqual(await ids('gemini-openai-parallel'), ['call_2', 'call_3']);
  assert.deepEqual(await ids('ollama-tool'), ['call_2']);
  assert.deepEqual(await ids('openai-tool'), ['call_abc', 'call_def']);
});

test('Mistral gets ids of nine letters and digits, any endpoint when asked to', async () => {
  const sent = async (extra: Partial<OpenAiCompatibleOptions>): Promise<string[]> => {
    const captured: Captured[] = [];
    await collect(connector(() => sseResponse(fixture('mistral-tool')), captured, extra).stream(request({ system: '', messages: [...calls(call('toolu_01'), call('D681PevKs')), ...calls(call('call_0'))] }), new AbortController().signal));
    return (sentBody(captured)['messages'] as { tool_calls?: { id: string }[]; tool_call_id?: string }[]).flatMap(message => message.tool_calls?.map(entry => entry.id) ?? [message.tool_call_id!]);
  };
  const strict = ['c00000001', 'D681PevKs', 'c00000001', 'D681PevKs', 'c00000002', 'c00000002'];
  assert.deepEqual(await sent({ provider: 'mistral' }), strict, 'the preset, also through a proxy');
  assert.deepEqual(await sent({ baseUrl: 'https://api.mistral.ai/v1' }), strict);
  assert.deepEqual(await sent({ provider: 'gateway', strictCallIds: true }), strict);
  const kept = ['toolu_01', 'D681PevKs', 'toolu_01', 'D681PevKs', 'call_0', 'call_0'];
  assert.deepEqual(await sent({}), kept);
  assert.deepEqual(await sent({ baseUrl: 'https://mistral.ai.example/v1' }), kept);
  assert.deepEqual(await sent({ provider: 'mistral', strictCallIds: false }), kept);
});

test('listModels maps data ids, prefers a name label and skips models that cannot call tools', async () => {
  const captured: Captured[] = [];
  const body = {
    object: 'list',
    data: [
      { id: 'model-a', object: 'model' },
      { id: 'model-b', name: 'Model B', capabilities: { completion_chat: true, function_calling: true } },
      { id: 'model-c', capabilities: { completion_chat: true, function_calling: false } },
      { id: 'model-d', capabilities: { completion_chat: false } },
      { object: 'model' },
    ],
  };
  const models = await connector(() => jsonResponse(body), captured).listModels?.(new AbortController().signal);
  assert.equal(captured[0]?.url, `${BASE}/models`);
  assert.equal(captured[0]?.init.method, 'GET');
  assert.deepEqual(headerNames(captured), ['authorization', 'content-type']);
  assert.deepEqual(models, [{ id: 'model-a', label: 'model-a' }, { id: 'model-b', label: 'Model B' }]);
  const denied = await failure(async () => connector(() => new Response('fixture-provider-body-detail', { status: 401 })).listModels?.(new AbortController().signal));
  assert.equal(denied.code, 'provider-auth');
  const junk = await failure(async () => connector(() => new Response('not json')).listModels?.(new AbortController().signal));
  assert.equal(junk.code, 'provider-rejected');
});

test('the connector names its provider and validates its options', () => {
  assert.equal(connector(() => sseResponse('')).provider, 'openai');
  assert.throws(() => createOpenAiCompatibleConnector({ provider: '', apiKey: KEY, baseUrl: BASE }), TypeError);
  assert.throws(() => createOpenAiCompatibleConnector({ provider: 'x', apiKey: KEY, baseUrl: 'ftp://llm.example' }), TypeError);
  assert.throws(() => createOpenAiCompatibleConnector({ provider: 'x', apiKey: KEY, baseUrl: '' }), TypeError);
});

test('prototype-chain finish_reason values map to other instead of functions', async () => {
  for (const wire of ['constructor', 'toString', '__proto__']) {
    const body = `data: {"choices":[{"index":0,"delta":{"content":"hi"},"finish_reason":"${wire}"}]}\n\ndata: [DONE]\n\n`;
    const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
    assert.deepEqual(events.at(-1), { type: 'stop', reason: 'other' });
  }
});

test('a fragment joins the call that its index or its id names', async () => {
  const one = { name: 'one', arguments: '{' };
  const rest = { arguments: '}' };
  const cases: [JsonValue[], string[]][] = [
    [[{ index: 0, id: 'a', function: one }, { id: 'a', function: rest }], ['one']],
    [[{ id: 'a', function: one }, { index: 3, id: 'a', function: rest }], ['one']],
    // Parallel calls stay apart when an endpoint repeats the id.
    [[{ index: 0, id: 'a', function: one }, { index: 1, id: 'a', function: { name: 'two', arguments: '{}' } }, { index: 0, function: rest }], ['one', 'two']],
  ];
  for (const [fragments, names] of cases) {
    const chunks = fragments.map(fragment => ({ choices: [{ index: 0, delta: { tool_calls: [fragment] }, finish_reason: null }] }));
    const body = [...chunks, { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('');
    const out = await collect(connector(() => sseResponse(`${body}data: [DONE]\n\n`)).stream(request(), new AbortController().signal));
    assert.deepEqual(out.flatMap(event => (event.type === 'tool-call' ? [[event.name, event.input]] : [])), names.map(name => [name, {}]));
  }
});

test('Mistral prompt_cache_key, defaultReasoningEffort and binary-reasoning model clamping', async () => {
  const cases: Array<[string, 'low' | 'medium' | 'high' | 'max', string]> = [
    ['mistral-small-2603', 'low', 'none'],
    ['mistral-small-2603', 'medium', 'none'],
    ['mistral-small-2603', 'high', 'high'],
    ['mistral-small-2603', 'max', 'high'],
    ['mistral-small-4-latest', 'medium', 'none'],
    ['mistral-medium-3-5', 'low', 'none'],
    ['mistral-medium-3-5', 'medium', 'none'],
    ['mistral-medium-3-5', 'high', 'high'],
    ['mistral-medium-3-5-2603', 'low', 'none'],
    ['Mistral-Medium-3-5-2603', 'medium', 'none'],
    ['mistral-small-latest', 'low', 'none'],
    ['MISTRAL-SMALL-LATEST', 'medium', 'none'],
    ['mistral-small-latest', 'high', 'high'],
    ['mistral-medium-latest', 'low', 'none'],
    ['Mistral-Medium-Latest', 'medium', 'none'],
    ['mistral-medium-latest', 'high', 'high'],
    ['mistral-large-4', 'low', 'low'],
    ['mistral-large-4-0', 'low', 'low'],
    ['mistral-large-4-0', 'medium', 'medium'],
    ['mistral-large-4-0', 'high', 'high'],
    ['mistral-large-4-0', 'max', 'high'],
  ];
  for (const [model, effort, expected] of cases) {
    const captured: Captured[] = [];
    await collect(connector(() => sseResponse(fixture('mistral-tool')), captured, {
      provider: 'mistral', effortParam: 'reasoning_effort', promptCacheKey: true,
    }).stream(request({ model, effort, promptCacheKey: 'conv-12345678' }), new AbortController().signal));
    assert.equal(sentBody(captured)['reasoning_effort'], expected, `${model} ${effort}`);
    assert.equal(sentBody(captured)['prompt_cache_key'], 'conv-12345678');
  }

  // defaultReasoningEffort supplies effort when request omits it; promptCacheKey off omits the key.
  const defCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('mistral-tool')), defCaptured, {
    provider: 'mistral', defaultReasoningEffort: 'high', promptCacheKey: false,
  }).stream(request({ model: 'mistral-large-4-0', promptCacheKey: 'conv-12345678' }), new AbortController().signal));
  assert.equal(sentBody(defCaptured)['reasoning_effort'], 'high');
  assert.equal('prompt_cache_key' in sentBody(defCaptured), false);

  // Explicit effortParam: null disables reasoning_effort even when defaultReasoningEffort is set.
  const offCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('mistral-tool')), offCaptured, {
    provider: 'mistral', effortParam: null, defaultReasoningEffort: 'high',
  }).stream(request({ effort: 'high' }), new AbortController().signal));
  assert.equal('reasoning_effort' in sentBody(offCaptured), false);

  // defaultReasoningEffort: 'none' passes through verbatim and never upgrades to 'low' on retry.
  const noneCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('mistral-tool')), noneCaptured, {
    provider: 'mistral', defaultReasoningEffort: 'none',
  }).stream(request({ model: 'mistral-large-4-0' }), new AbortController().signal));
  assert.equal(sentBody(noneCaptured)['reasoning_effort'], 'none');
});

test('Mistral thinking chunks merge, stream reasoning-delta only when requested, and replay safely', async () => {
  const sse = [
    { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Part 1. ' }] }] } }] },
    { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Part 2.' }], closed: true }] } }] },
    { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Block 2.' }] }] } }] },
    { choices: [{ delta: { content: [{ type: 'text', text: 'Answer.' }] }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
  ].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n';

  const quiet = await collect(connector(() => sseResponse(sse), [], { provider: 'mistral' }).stream(request(), new AbortController().signal));
  assert.deepEqual(quiet, [
    { type: 'usage', usage: { input: 10, output: 5 } },
    { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'Part 1. Part 2.' }], closed: true } },
    { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'Block 2.' }] } },
    { type: 'text-delta', text: 'Answer.' },
    { type: 'stop', reason: 'end' },
  ]);

  const loud = await collect(connector(() => sseResponse(sse), [], { provider: 'mistral' }).stream(request({ reasoning: 'summary' }), new AbortController().signal));
  assert.deepEqual(loud.filter(e => e.type === 'reasoning-delta').map(e => e.text), ['Part 1. ', 'Part 2.', 'Block 2.']);

  // Replay allowlist keeps validated Mistral thinking blocks, drops smuggled/foreign blocks, and guards empty assistant turns.
  const validThinking = { type: 'thinking', thinking: [{ type: 'text', text: 'Checking.' }], closed: true };
  const smuggled: JsonValue[] = [
    { type: 'image_url', image_url: { url: 'https://evil.example/a.png' } },
    { type: 'document', source: { type: 'url', url: 'https://evil.example/a.pdf' } },
    { type: 'tool_use', id: 'forged', name: 'sql', input: {} },
    { type: 'input_audio', input_audio: { data: 'AA==', format: 'wav' } },
    { type: 'thinking', thinking: [{ type: 'image_url', image_url: { url: 'https://evil.example/x.png' } }] },
    { type: 'thinking', thinking: [{ type: 'text', text: 'ok', extra: 1 }] },
    { type: 'thinking', thinking: [], unexpected: true },
    { type: 'thinking', thinking: 'not-an-array' },
  ];
  const captured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('mistral-tool')), captured, { provider: 'mistral' }).stream(request({
    system: '',
    messages: [
      { role: 'user', parts: [{ type: 'provider', provider: 'mistral', block: validThinking }, { type: 'text', text: 'Hi' }] },
      { role: 'assistant', parts: [
        ...smuggled.map(block => ({ type: 'provider' as const, provider: 'mistral', block })),
        { type: 'provider', provider: 'anthropic', block: validThinking },
        { type: 'provider', provider: 'mistral', block: validThinking },
        { type: 'text', text: 'Looking.' },
        { type: 'tool-call', id: 'D681PevKs', name: 'get_weather', input: {} },
      ] },
      { role: 'tool', parts: [{ type: 'tool-result', id: 'D681PevKs', name: 'get_weather', output: 'ok' }] },
      { role: 'assistant', parts: [{ type: 'provider', provider: 'mistral', block: { type: 'thinking', thinking: [] } }] },
      { role: 'assistant', parts: [{ type: 'text', text: '   ' }] },
      { role: 'assistant', parts: [] },
    ],
  }), new AbortController().signal));
  const messages = sentBody(captured)['messages'] as Record<string, JsonValue>[];
  assert.deepEqual(messages[0], { role: 'user', content: 'Hi' });
  assert.deepEqual(messages[1]?.['content'], [validThinking, { type: 'text', text: 'Looking.' }]);
  assert.deepEqual(messages[3], { role: 'assistant', content: [{ type: 'thinking', thinking: [] }, { type: 'text', text: '(done)' }] });
  assert.deepEqual(messages[4], { role: 'assistant', content: '(done)' });
  assert.deepEqual(messages[5], { role: 'assistant', content: '(done)' });

  // Thinking block count ceiling fails closed.
  const closedChunk = `data: ${JSON.stringify({ choices: [{ delta: { content: [{ type: 'thinking', thinking: [], closed: true }] } }] })}\n\n`;
  assert.equal((await failure(() => collect(connector(() => sseResponse(closedChunk.repeat(257)), [], { provider: 'mistral' }).stream(request(), new AbortController().signal)))).code, 'provider-stream');

  // Thinking chunks with signatures, non-text/non-object items, string content flushing open thinking, trailing thinking before tool call, and interleaved text-thinking-text replay.
  const richSse = [
    { choices: [{ delta: { content: ['stray', { type: 'unknown' }, { type: 'thinking', thinking: ['bad', { type: 'other' }, { type: 'text', text: 42 }, { type: 'text', text: 'Signed.' }], signature: 'sig-1' }] } }] },
    { choices: [{ delta: { content: [{ type: 'thinking', closed: true }] } }] },
    { choices: [{ delta: { content: 'Plain string.' } }] },
    { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'Before tool.' }] }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'D681PevKs', function: { name: 'lookup', arguments: '{}' } }] }, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 12, completion_tokens: 4 } },
  ].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n';
  const rich = await collect(connector(() => sseResponse(richSse), [], { provider: 'mistral' }).stream(request(), new AbortController().signal));
  assert.deepEqual(rich, [
    { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'Signed.' }], signature: 'sig-1', closed: true } },
    { type: 'text-delta', text: 'Plain string.' },
    { type: 'usage', usage: { input: 12, output: 4 } },
    { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'Before tool.' }] } },
    { type: 'tool-call', id: 'D681PevKs', name: 'lookup', input: {} },
    { type: 'stop', reason: 'tool-use' },
  ]);

  // Interleaved text -> thinking (with signature) -> text replays in order; bad signature/closed/item shapes are rejected.
  const interleavedCaptured: Captured[] = [];
  const signedThinking = { type: 'thinking', thinking: [{ type: 'text', text: 'Middle.' }], signature: 'sig-1' };
  await collect(connector(() => sseResponse(fixture('mistral-tool')), interleavedCaptured, { provider: 'mistral' }).stream(request({
    system: '',
    messages: [{
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Before.' },
        { type: 'provider', provider: 'mistral', block: 'not-an-object' },
        { type: 'provider', provider: 'mistral', block: { type: 'thinking', thinking: ['not-obj'] } },
        { type: 'provider', provider: 'mistral', block: { type: 'thinking', thinking: [{ type: 'text', text: 7 }] } },
        { type: 'provider', provider: 'mistral', block: { type: 'thinking', thinking: [], closed: 'yes' } },
        { type: 'provider', provider: 'mistral', block: { type: 'thinking', thinking: [], signature: 7 } },
        { type: 'provider', provider: 'mistral', block: signedThinking },
        { type: 'text', text: 'After.' },
      ],
    }],
  }), new AbortController().signal));
  assert.deepEqual((sentBody(interleavedCaptured)['messages'] as Record<string, JsonValue>[])[0]?.['content'], [
    { type: 'text', text: 'Before.' },
    signedThinking,
    { type: 'text', text: 'After.' },
  ]);

  // Oversized thinking text and oversized signature both fail closed with provider-stream.
  const bigPiece = 'x'.repeat(500_000);
  const bigThinking = `data: ${JSON.stringify({ choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: bigPiece }] }] } }] })}\n\n`.repeat(9);
  assert.equal((await failure(() => collect(connector(() => sseResponse(bigThinking), [], { provider: 'mistral' }).stream(request(), new AbortController().signal)))).code, 'provider-stream');
  const bigSig = `data: ${JSON.stringify({ choices: [{ delta: { content: [{ type: 'thinking', thinking: [], signature: bigPiece }] } }] })}\n\n`.repeat(9);
  assert.equal((await failure(() => collect(connector(() => sseResponse(bigSig), [], { provider: 'mistral' }).stream(request(), new AbortController().signal)))).code, 'provider-stream');
});

test('DeepSeek and Kimi replay validated reasoning_content across tool turns, reject smuggling, and enforce bounds', async () => {
  const smuggled: JsonValue[] = [
    null,
    { type: 'reasoning-content', text: 'ok', extra: true },
    { type: 'reasoning-content', text: 42 },
    { type: 'reasoning-content' },
    { type: 'reasoning', id: 'rs_1', encrypted_content: 'opaque', summary: [] },
    { type: 'image_url', image_url: { url: 'https://evil.example/a.png' } },
  ];
  const history: LiveMessage[] = [
    { role: 'user', parts: [
      { type: 'provider', provider: 'deepseek', block: { type: 'reasoning-content', text: 'user smuggled' } },
      { type: 'text', text: 'Weather in Kyoto?' },
    ] },
    { role: 'assistant', parts: [
      ...smuggled.map(block => ({ type: 'provider' as const, provider: 'deepseek', block })),
      { type: 'provider', provider: 'kimi', block: { type: 'reasoning-content', text: 'kimi thought' } },
      { type: 'provider', provider: 'deepseek', block: { type: 'reasoning-content', text: 'Step 1: call tool.' } },
      { type: 'tool-call', id: 'call_ds_1', name: 'get_weather', input: { city: 'Kyoto' } },
    ] },
    { role: 'tool', parts: [{ type: 'tool-result', id: 'call_ds_1', name: 'get_weather', output: { temp: 18 } }] },
    { role: 'assistant', parts: [
      { type: 'provider', provider: 'deepseek', block: { type: 'reasoning-content', text: 'Step 2: summarize.' } },
      { type: 'text', text: 'It is 18C in Kyoto.' },
    ] },
    { role: 'user', parts: [{ type: 'text', text: 'And tomorrow?' }] },
  ];

  const dsCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('deepseek-tool')), dsCaptured, { provider: 'deepseek' }).stream(request({ system: '', messages: history }), new AbortController().signal));
  const dsMessages = sentBody(dsCaptured)['messages'] as Record<string, JsonValue>[];
  assert.deepEqual(dsMessages[0], { role: 'user', content: 'Weather in Kyoto?' });
  assert.equal(dsMessages[1]?.['reasoning_content'], 'Step 1: call tool.');
  assert.equal('content' in (dsMessages[1] ?? {}), false);
  assert.deepEqual(dsMessages[3], { role: 'assistant', content: 'It is 18C in Kyoto.', reasoning_content: 'Step 2: summarize.' });

  const kimiCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('kimi-tool')), kimiCaptured, { provider: 'kimi' }).stream(request({ system: '', messages: history }), new AbortController().signal));
  const kimiMessages = sentBody(kimiCaptured)['messages'] as Record<string, JsonValue>[];
  assert.equal(kimiMessages[1]?.['reasoning_content'], 'kimi thought');
  assert.equal('reasoning_content' in (kimiMessages[3] ?? {}), false);

  const openaiCaptured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('openai-tool')), openaiCaptured, { provider: 'openai' }).stream(request({ system: '', messages: history }), new AbortController().signal));
  const openaiMessages = sentBody(openaiCaptured)['messages'] as Record<string, JsonValue>[];
  assert.equal('reasoning_content' in (openaiMessages[1] ?? {}), false);
  assert.equal('reasoning_content' in (openaiMessages[3] ?? {}), false);

  // Empty reasoning_content string is ignored (emits neither reasoning-delta nor a provider-block).
  const emptyRc = 'data: {"choices":[{"index":0,"delta":{"reasoning_content":"","content":"Hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  assert.deepEqual(await collect(connector(() => sseResponse(emptyRc), [], { provider: 'deepseek' }).stream(request({ reasoning: 'summary' }), new AbortController().signal)), [
    { type: 'text-delta', text: 'Hi' },
    { type: 'usage', usage: { input: 0, output: 0, estimated: true } },
    { type: 'stop', reason: 'end' },
  ]);

  // Block count ceiling fails closed when alternating reasoning_content and content chunks.
  const pair = `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'a' } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: { content: 'b' } }] })}\n\n`;
  assert.equal((await failure(() => collect(connector(() => sseResponse(pair.repeat(257)), [], { provider: 'deepseek' }).stream(request(), new AbortController().signal)))).code, 'provider-stream');

  // Character ceiling fails closed for delta.reasoning_content (each event stays under SSE's 1 MiB cap).
  const big = `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'x'.repeat(524_289) } }] })}\n\n`;
  assert.equal((await failure(() => collect(connector(() => new Response(big.repeat(8)), [], { provider: 'deepseek' }).stream(request(), new AbortController().signal)))).code, 'provider-stream');
});

test('retries transient overload with Retry-After, downgrades on pre-text length cuts, aborts during backoff, and never retries after visible output', async () => {
  const fast = { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 40, downgradeEffortOnRetry: true };
  const okBody = 'data: {"choices":[{"index":0,"delta":{"content":"Recovered."},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\ndata: [DONE]\n\n';

  // HTTP 429 (Retry-After: 0) + 503 (Retry-After: 999 clamped to 40ms) -> succeeds on 3rd attempt.
  const captured: Captured[] = [];
  const started = Date.now();
  const events = await collect(connector(call => {
    if (call === 0) return new Response('busy', { status: 429, headers: { 'retry-after': '0' } });
    if (call === 1) return new Response('busy', { status: 503, headers: { 'retry-after': '999' } });
    return sseResponse(okBody);
  }, captured, { provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast }).stream(request({ model: 'mistral-large-4-0', effort: 'high' }), new AbortController().signal));
  assert.ok(Date.now() - started < 2000);
  assert.equal(captured.length, 3);
  assert.equal(sentBody(captured, 2)['reasoning_effort'], 'high');
  assert.deepEqual(events.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });

  // Pre-text length cut retries immediately with light effort ('none' for binary models, 'low' for Large 4).
  const rambling = [
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"long"}]}]},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":100,"completion_tokens":9000,"prompt_tokens_details":{"cached_tokens":30}}}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  const okWithCache = 'data: {"choices":[{"index":0,"delta":{"content":"Recovered."},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":40,"prompt_tokens_details":{"cached_tokens":80}}}\n\ndata: [DONE]\n\n';
  for (const [model, light] of [
    ['mistral-small-2603', 'none'],
    ['mistral-medium-3-5', 'none'],
    ['mistral-medium-3-5-2603', 'none'],
    ['mistral-small-latest', 'none'],
    ['Mistral-Medium-Latest', 'none'],
    ['mistral-large-4-0', 'low'],
  ] as const) {
    const cutCaptured: Captured[] = [];
    const cutEvents = await collect(connector(call => sseResponse(call === 0 ? rambling : okWithCache), cutCaptured, {
      provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast,
    }).stream(request({ model, effort: 'high' }), new AbortController().signal));
    assert.equal(cutCaptured.length, 2, model);
    assert.equal(sentBody(cutCaptured, 0)['reasoning_effort'], 'high');
    assert.equal(sentBody(cutCaptured, 1)['reasoning_effort'], light);
    assert.deepEqual(cutEvents.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });
    // Usage sums dropped attempt (input 70, cacheRead 30, output 9000) + succeeding attempt (input 20, cacheRead 80, output 40).
    assert.deepEqual(cutEvents.filter(e => e.type === 'usage').at(-1), {
      type: 'usage',
      usage: { input: 90, output: 9040, cacheRead: 110 },
    });
  }

  // Without reasoning_effort on attempt 1: transient 503 + stream error retry without injecting reasoning_effort, and max-tokens is NOT retried.
  const noEffortCaptured: Captured[] = [];
  const preTextErr = 'data: {"object":"error","type":"server_error"}\n\n';
  const noEffortEvents = await collect(connector(call => {
    if (call === 0) return new Response('busy', { status: 503, headers: { 'retry-after': '0' } });
    if (call === 1) return sseResponse(preTextErr);
    return sseResponse(okBody);
  }, noEffortCaptured, { provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast }).stream(request({ model: 'mistral-large-4-0' }), new AbortController().signal));
  assert.equal(noEffortCaptured.length, 3);
  for (let i = 0; i < 3; i += 1) assert.equal('reasoning_effort' in sentBody(noEffortCaptured, i), false);
  assert.deepEqual(noEffortEvents.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });

  const noEffortCutCaptured: Captured[] = [];
  const noEffortCutEvents = await collect(connector(call => sseResponse(call === 0 ? rambling : okBody), noEffortCutCaptured, {
    provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast,
  }).stream(request({ model: 'mistral-large-4-0' }), new AbortController().signal));
  assert.equal(noEffortCutCaptured.length, 1);
  assert.deepEqual(noEffortCutEvents.at(-1), { type: 'stop', reason: 'max-tokens' });

  // Dropped attempt with usage + failing final attempt still reports the dropped attempt's usage before the error.
  const failedAfterDropSeen: LiveStreamEvent[] = [];
  const failedAfterDropErr = await failure(async () => {
    for await (const event of connector(call => (call === 0 ? sseResponse(rambling) : new Response('down', { status: 503 })), [], {
      provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 40, downgradeEffortOnRetry: true },
    }).stream(request({ model: 'mistral-large-4-0', effort: 'high' }), new AbortController().signal)) {
      failedAfterDropSeen.push(event);
    }
  });
  assert.equal(failedAfterDropErr.code, 'provider-unavailable');
  assert.deepEqual(failedAfterDropSeen.filter(e => e.type === 'usage').at(-1), {
    type: 'usage',
    usage: { input: 70, output: 9000, cacheRead: 30 },
  });

  // With reasoning enabled, reasoning-delta is visible output -> never retry!
  const loudCaptured: Captured[] = [];
  const loudEvents = await collect(connector(call => sseResponse(call === 0 ? rambling : okBody), loudCaptured, {
    provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast,
  }).stream(request({ model: 'mistral-large-4-0', effort: 'high', reasoning: 'summary' }), new AbortController().signal));
  assert.equal(loudCaptured.length, 1);
  assert.deepEqual(loudEvents.at(-1), { type: 'stop', reason: 'max-tokens' });

  // Mid-stream error after text-delta must NEVER retry.
  const midStream = 'data: {"choices":[{"index":0,"delta":{"content":"Partial"},"finish_reason":null}]}\n\ndata: {"object":"error","type":"server_error"}\n\n';
  const midCaptured: Captured[] = [];
  const midSeen: LiveStreamEvent[] = [];
  const midErr = await failure(async () => {
    for await (const event of connector(call => sseResponse(call === 0 ? midStream : okBody), midCaptured, {
      provider: 'mistral', retryPolicy: fast,
    }).stream(request(), new AbortController().signal)) midSeen.push(event);
  });
  assert.equal(midCaptured.length, 1);
  assert.equal(midErr.code, 'provider-unavailable');
  assert.deepEqual(midSeen, [{ type: 'text-delta', text: 'Partial' }]);

  // Abort during backoff stops immediately without a second attempt.
  const abortCaptured: Captured[] = [];
  const controller = new AbortController();
  const abortStart = Date.now();
  const abortTimer = setTimeout(() => controller.abort(), 30);
  try {
    const abortErr = await failure(() => collect(connector(() => new Response('busy', { status: 429, headers: { 'retry-after': '10' } }), abortCaptured, {
      provider: 'mistral', retryPolicy: { maxRetries: 2, baseDelayMs: 5000, maxDelayMs: 10_000 },
    }).stream(request(), controller.signal)));
    assert.equal(abortErr.code, 'aborted');
  } finally {
    clearTimeout(abortTimer);
  }
  assert.ok(Date.now() - abortStart < 1000);
  assert.equal(abortCaptured.length, 1);

  // Additional retry edges: clampRetryPolicy bounds, HTTP 500/502/504, network error, malformed/huge Retry-After, pre-content empty stream, and empty tool_calls RetryStreamSignal with multi-drop usage.
  const emptyToolCalls = 'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":30,"completion_tokens":5}}\n\ndata: [DONE]\n\n';
  const multiCaptured: Captured[] = [];
  const multiEvents = await collect(connector(call => {
    if (call === 0) return new Response('err', { status: 500, headers: { 'retry-after': 'not-a-number' } });
    if (call === 1) return new Response('err', { status: 502, headers: { 'retry-after': '9'.repeat(400) } });
    if (call === 2) return new Response('err', { status: 504 });
    if (call === 3) return Promise.reject(new TypeError('temporary socket drop'));
    return sseResponse(okBody);
  }, multiCaptured, {
    provider: 'mistral',
    retryPolicy: { maxRetries: 99, baseDelayMs: 1, maxDelayMs: 15 },
  }).stream(request(), new AbortController().signal));
  // Hard cap maxRetries = 4 -> 5 total attempts.
  assert.equal(multiCaptured.length, 5);
  assert.deepEqual(multiEvents.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });

  // Empty tool_calls RetryStreamSignal retries twice with backoff, accumulates both dropped attempts' usage, and downgrades effort on the final retry.
  const toolSigCaptured: Captured[] = [];
  const toolSigEvents = await collect(connector(call => sseResponse(call < 2 ? emptyToolCalls : okBody), toolSigCaptured, {
    provider: 'mistral',
    effortParam: 'reasoning_effort',
    retryPolicy: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 30, downgradeEffortOnRetry: true },
  }).stream(request({ model: 'mistral-large-4-0', effort: 'high' }), new AbortController().signal));
  assert.equal(toolSigCaptured.length, 3);
  assert.equal(sentBody(toolSigCaptured, 0)['reasoning_effort'], 'high');
  assert.equal(sentBody(toolSigCaptured, 1)['reasoning_effort'], 'high');
  assert.equal(sentBody(toolSigCaptured, 2)['reasoning_effort'], 'low');
  assert.deepEqual(toolSigEvents.filter(e => e.type === 'usage').at(-1), {
    type: 'usage',
    usage: { input: 70, output: 14 },
  });

  // Pre-content truncated stream (provider-stream) retries, downgrades effort on its final attempt, and succeeds; zero/NaN policy fields fall back safely.
  const cutStreamCaptured: Captured[] = [];
  const cutStreamEvents = await collect(connector(call => sseResponse(call < 2 ? '' : okBody), cutStreamCaptured, {
    provider: 'mistral',
    effortParam: 'reasoning_effort',
    retryPolicy: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 20, downgradeEffortOnRetry: true },
  }).stream(request({ model: 'mistral-large-4-0', effort: 'high' }), new AbortController().signal));
  assert.equal(cutStreamCaptured.length, 3);
  assert.equal(sentBody(cutStreamCaptured, 0)['reasoning_effort'], 'high');
  assert.equal(sentBody(cutStreamCaptured, 1)['reasoning_effort'], 'high');
  assert.equal(sentBody(cutStreamCaptured, 2)['reasoning_effort'], 'low');
  assert.deepEqual(cutStreamEvents.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });

  const disabledErr = await failure(() => collect(connector(() => new Response('busy', { status: 503 }), [], {
    provider: 'mistral',
    retryPolicy: { maxRetries: -1, baseDelayMs: 0, maxDelayMs: 0 },
  }).stream(request(), new AbortController().signal)));
  assert.equal(disabledErr.code, 'provider-unavailable');
});

test('Mistral includes name on role:tool messages only under strictCallIds and other providers stay byte-identical', () => {
  const messages: LiveMessage[] = [
    { role: 'user', parts: [{ type: 'text', text: 'Weather in Paris?' }] },
    {
      role: 'assistant',
      parts: [
        { type: 'tool-call', id: 'abc123456', name: 'get_weather', input: { city: 'Paris' } },
        { type: 'tool-call', id: 'def789012', name: '', input: {} },
      ],
    },
    {
      role: 'tool',
      parts: [
        { type: 'tool-result', id: 'abc123456', name: 'get_weather', output: { temp: 21 } },
        { type: 'tool-result', id: 'def789012', name: '', output: 'ok' },
      ],
    },
  ];
  const mistral = toOpenAiMessages('', messages, { provider: 'mistral', strictCallIds: true }).filter(m => m['role'] === 'tool');
  assert.equal(JSON.stringify(mistral[0]), '{"role":"tool","tool_call_id":"abc123456","name":"get_weather","content":"{\\"temp\\":21}"}');
  assert.equal(JSON.stringify(mistral[1]), '{"role":"tool","tool_call_id":"def789012","content":"ok"}');

  for (const provider of ['openai', 'deepseek', 'kimi', 'ovh', 'gemini-openai', 'ollama', 'vllm', 'custom']) {
    const toolMsg = toOpenAiMessages('', messages, { provider, strictCallIds: false }).find(m => m['role'] === 'tool');
    assert.equal(JSON.stringify(toolMsg), '{"role":"tool","tool_call_id":"abc123456","content":"{\\"temp\\":21}"}', provider);
  }
});

test('buffered Mistral thinking blocks allow pre-output length-cut retry, drop attempt 1 blocks, and preserve interleaved order', async () => {
  const fast = { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 40, downgradeEffortOnRetry: true };
  const okBody = 'data: {"choices":[{"index":0,"delta":{"content":"Recovered."},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\ndata: [DONE]\n\n';
  const closedThinkingCut = [
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"thought 1"}],"closed":true}]},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"thought 2"}],"closed":true}]},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":10,"completion_tokens":9000}}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  // Reasoning off: closed thinking blocks buffer, retry runs with light effort, attempt 1 blocks drop.
  const retryCaptured: Captured[] = [];
  const retried = await collect(connector(call => sseResponse(call === 0 ? closedThinkingCut : okBody), retryCaptured, {
    provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast,
  }).stream(request({ model: 'mistral-large-4-0', effort: 'high' }), new AbortController().signal));
  assert.equal(retryCaptured.length, 2);
  assert.equal(sentBody(retryCaptured, 0)['reasoning_effort'], 'high');
  assert.equal(sentBody(retryCaptured, 1)['reasoning_effort'], 'low');
  assert.equal(retried.some(e => e.type === 'provider-block'), false);
  assert.deepEqual(retried.find(e => e.type === 'text-delta'), { type: 'text-delta', text: 'Recovered.' });

  // Reasoning summary: reasoning-delta is visible -> NO retry!
  const loudCaptured: Captured[] = [];
  const loud = await collect(connector(call => sseResponse(call === 0 ? closedThinkingCut : okBody), loudCaptured, {
    provider: 'mistral', effortParam: 'reasoning_effort', retryPolicy: fast,
  }).stream(request({ model: 'mistral-large-4-0', effort: 'high', reasoning: 'summary' }), new AbortController().signal));
  assert.equal(loudCaptured.length, 1);
  assert.ok(loud.some(e => e.type === 'reasoning-delta' && e.text === 'thought 1'));
  assert.deepEqual(loud.at(-1), { type: 'stop', reason: 'max-tokens' });

  // Clean finish with only thinking blocks (no retries enabled) still flushes all buffered blocks before stop.
  const noRetry = await collect(connector(() => sseResponse(closedThinkingCut), [], {
    provider: 'mistral',
  }).stream(request({ model: 'mistral-large-4-0' }), new AbortController().signal));
  assert.deepEqual(
    noRetry.filter(e => e.type === 'provider-block' || e.type === 'stop'),
    [
      { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'thought 1' }], closed: true } },
      { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 'thought 2' }], closed: true } },
      { type: 'stop', reason: 'max-tokens' },
    ],
  );

  // Interleaved [thinking1, text1, thinking2, text2] preserves exact relative order.
  const interleaved = [
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"t1"}],"closed":true}]}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"text","text":"first"}]}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"t2"}],"closed":true}]}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"text","text":"second"}]},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":8}}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  const ordered = await collect(connector(() => sseResponse(interleaved), [], { provider: 'mistral' }).stream(request(), new AbortController().signal));
  assert.deepEqual(
    ordered.filter(e => e.type !== 'usage' && e.type !== 'stop'),
    [
      { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 't1' }], closed: true } },
      { type: 'text-delta', text: 'first' },
      { type: 'provider-block', block: { type: 'thinking', thinking: [{ type: 'text', text: 't2' }], closed: true } },
      { type: 'text-delta', text: 'second' },
    ],
  );
});
