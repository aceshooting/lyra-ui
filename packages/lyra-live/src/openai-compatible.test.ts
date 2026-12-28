import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, failure, fakeFetch, fixture, header, headerNames, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import type { LiveStreamEvent, LiveToolSpec } from './connector.js';
import { createOpenAiCompatibleConnector, type OpenAiCompatibleOptions } from './openai-compatible.js';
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

test('Mistral: a complete call in one chunk is one call, thinking content is never shown as text', async () => {
  assert.deepEqual(await events('mistral-tool', { provider: 'mistral' }), [
    { type: 'text-delta', text: 'Looking it up.' },
    { type: 'usage', usage: { input: 80, output: 21 } },
    { type: 'tool-call', id: 'D681PevKs', name: 'get_weather', input: { city: 'Paris' } },
    { type: 'stop', reason: 'tool-use' },
  ]);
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
