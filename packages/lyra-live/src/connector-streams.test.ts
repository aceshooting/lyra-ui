import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, failure, fakeFetch, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import { createAnthropicConnector } from './anthropic.js';
import { LiveProviderError, type LiveConnector, type LiveModelRequest, type LiveStreamEvent, type LiveToolSpec } from './connector.js';
import { createGeminiConnector } from './gemini.js';
import { createOpenAiCompatibleConnector } from './openai-compatible.js';
import { MAX_ARGUMENT_CHARS } from './provider-http.js';

type Make = (fetch?: typeof globalThis.fetch) => LiveConnector;
const connectors: Record<'anthropic' | 'gemini' | 'openai', Make> = {
  anthropic: fetch => createAnthropicConnector({ apiKey: 'key', version: 'v', ...(fetch ? { fetch } : {}) }),
  gemini: fetch => createGeminiConnector({ apiKey: 'key', ...(fetch ? { fetch } : {}) }),
  openai: fetch => createOpenAiCompatibleConnector({ provider: 'openai', apiKey: 'key', baseUrl: 'https://llm.example/v1', ...(fetch ? { fetch } : {}) }),
};
const all = Object.entries(connectors);
const signal = (): AbortSignal => new AbortController().signal;
const sse = (...events: unknown[]): string => events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join('');
const reply = (make: Make, ...events: unknown[]): Promise<LiveStreamEvent[]> => collect(make(fakeFetch(() => sseResponse(sse(...events)))).stream(request(), signal()));
const code = async (make: Make, ...events: unknown[]): Promise<string> => (await failure(() => reply(make, ...events))).code;

test('every connector uses the page fetch by default, looked up when it sends', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  for (const [name, make] of all) {
    const connector = make();
    const captured: Captured[] = [];
    globalThis.fetch = fakeFetch(() => jsonResponse({}), captured);
    assert.deepEqual(await connector.listModels!(signal()), [], `${name}: a list without entries is empty`);
    assert.equal(captured.length, 1, name);
  }
});

test('tools are sent sorted by name, whatever order the host lists them in', async () => {
  const tools = ['b', 'c', 'a', 'a'].map((name): LiveToolSpec => ({ name, description: name, inputSchema: { type: 'object' } }));
  for (const [name, make] of all) {
    const captured: Captured[] = [];
    await failure(() => collect(make(fakeFetch(() => sseResponse(''), captured)).stream(request({ tools }), signal())));
    assert.deepEqual(JSON.stringify(sentBody(captured)['tools']).match(/"name":"\w"/gu), ['"name":"a"', '"name":"a"', '"name":"b"', '"name":"c"'], name);
  }
});

test('messages without anything a provider accepts are left out of the request', async () => {
  const messages = [
    { role: 'assistant' as const, parts: [{ type: 'text' as const, text: '' }, { type: 'provider' as const, provider: 'other', block: {} }] },
    { role: 'user' as const, parts: [{ type: 'text' as const, text: 'Hi' }] },
  ];
  for (const [name, make] of all) {
    const captured: Captured[] = [];
    await failure(() => collect(make(fakeFetch(() => sseResponse(''), captured)).stream(request({ messages, system: '' }), signal())));
    const body = sentBody(captured);
    assert.equal(((body['contents'] ?? body['messages']) as unknown[]).length, 1, name);
  }
});

test('a reply without a body, with a broken body or with anything but JSON objects is a stream failure', async () => {
  const broken = () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('reset')); } }));
  for (const [name, make] of all) {
    for (const respond of [() => new Response(null), broken, () => sseResponse(sse('{')), () => sseResponse(sse('[]'))]) {
      assert.equal((await failure(() => collect(make(fakeFetch(respond)).stream(request(), signal())))).code, 'provider-stream', name);
    }
  }
});

test('a stop while a reply streams is reported as aborted', async () => {
  for (const [name, make] of all) {
    const controller = new AbortController();
    const body = new ReadableStream({ pull(stream) { controller.abort(); stream.error(new Error('stopped')); } }, { highWaterMark: 0 });
    assert.equal((await failure(() => collect(make(fakeFetch(() => new Response(body))).stream(request(), controller.signal)))).code, 'aborted', name);
  }
});

test('a model list that cannot be read is a rejection, or aborted after a stop', async () => {
  for (const [name, make] of all) {
    const respond = () => new Response('x', { headers: { 'content-length': '99999999' } });
    assert.equal((await failure(() => make(fakeFetch(respond)).listModels!(signal()))).code, 'provider-rejected', name);
    const controller = new AbortController();
    const stopped = () => { controller.abort(); return new Response('{'); };
    assert.equal((await failure(() => make(fakeFetch(stopped)).listModels!(controller.signal))).code, 'aborted', name);
  }
});

test('Anthropic: malformed blocks, unknown indexes and floods end the reply', async () => {
  const { anthropic } = connectors;
  const start = (content_block: unknown, index = 0) => ({ type: 'content_block_start', index, content_block });
  const delta = (value: unknown, index = 0) => ({ type: 'content_block_delta', index, delta: value });
  const stop = (index = 0) => ({ type: 'content_block_stop', index });
  const long = 'x'.repeat(700_000);
  const cases: Record<string, unknown[]> = {
    'a start without a block': [start('text')],
    'a delta for no block': [delta({ type: 'text_delta', text: 'a' })],
    'a delta without content': [start({ type: 'text' }), delta(null)],
    'a stop for no block': [stop()],
    'more blocks than a reply may hold': Array.from({ length: 257 }, (_, index) => start({ type: 'text' }, index)),
    'a tool call without a name': [start({ type: 'tool_use', id: 'a' })],
    'too much argument text': [start({ type: 'tool_use', id: 'a', name: 'n' }), ...Array.from({ length: 7 }, () => delta({ type: 'input_json_delta', partial_json: long }))],
    'too much reasoning in the blocks themselves': Array.from({ length: 7 }, (_, index) => start({ type: 'thinking', thinking: long }, index)),
    'a server-tool call that cannot be replayed': [start({ type: 'server_tool_use', id: 's', name: 'web_search' }), delta({ type: 'input_json_delta', partial_json: '{' }), stop()],
  };
  for (const [name, events] of Object.entries(cases)) assert.equal(await code(anthropic, ...events), 'provider-stream', name);
  assert.equal(await code(anthropic, { type: 'error', error: 'text' }), 'provider-unavailable');
});

test('Anthropic: text in a block start, reasoning text and odd deltas are read; missing counts are zero', async () => {
  const events = await reply(connectors.anthropic,
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Hel' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'lo' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 7 } },
    { type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation: {} } },
    { type: 'content_block_start', index: 1, content_block: { type: 'thinking' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'thinking_delta', thinking: 'why' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'never shown' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'a', name: 'n', input: 'text' } },
    { type: 'content_block_stop', index: 2 },
    { type: 'message_stop' });
  assert.deepEqual(events, [
    { type: 'text-delta', text: 'Hel' },
    { type: 'text-delta', text: 'lo' },
    { type: 'provider-block', block: { type: 'thinking', thinking: 'why' } },
    { type: 'tool-call', id: 'a', name: 'n', input: {} },
    { type: 'usage', usage: { input: 0, output: 0 } },
    { type: 'stop', reason: 'other' },
  ]);
});

test('Anthropic: a list of betas also goes with the model list', async () => {
  const captured: Captured[] = [];
  const connector = createAnthropicConnector({ apiKey: 'key', version: 'v', betas: ['one'], fetch: fakeFetch(() => jsonResponse({ data: [] }), captured) });
  await connector.listModels!(signal());
  assert.equal((captured[0]!.init.headers as Record<string, string>)['anthropic-beta'], 'one');
});

test('Gemini: malformed parts are skipped, nameless calls fail and unknown usage is an estimate', async () => {
  const chunk = (parts: unknown, extra: object = {}) => ({ candidates: [{ content: { parts }, finishReason: 'STOP' }], ...extra });
  assert.deepEqual(await reply(connectors.gemini, chunk('none'), chunk(['text', { functionCall: { name: 'n' } }], { usageMetadata: { cachedContentTokenCount: 4 } })), [
    { type: 'tool-call', id: 'call_0', name: 'n', input: {} },
    { type: 'usage', usage: { input: 0, output: 0, cacheRead: 4, estimated: true } },
    { type: 'stop', reason: 'tool-use' },
  ]);
  assert.deepEqual((await reply(connectors.gemini, chunk([{ text: 'a' }]))).at(-2), { type: 'usage', usage: { input: 0, output: 0, estimated: true } });
  assert.equal(await code(connectors.gemini, chunk([{ functionCall: {} }])), 'provider-stream');
});

test('Gemini: only a body that names a bad key turns a 400 into an authentication failure', async () => {
  const cases: [unknown, string][] = [
    [{ error: { status: 'UNAUTHENTICATED' } }, 'provider-auth'],
    [{ error: { details: ['text', { reason: 'API_KEY_INVALID' }] } }, 'provider-auth'],
    [{ error: { details: [{ reason: 'OTHER' }] } }, 'provider-rejected'],
    [{ error: 'text' }, 'provider-rejected'],
    ['text', 'provider-rejected'],
    ['x'.repeat(200_000), 'provider-rejected'],
  ];
  for (const [body, expected] of cases) {
    assert.equal((await failure(() => collect(connectors.gemini(fakeFetch(() => jsonResponse(body, 400))).stream(request(), signal())))).code, expected);
  }
});

test('token counts are reported when they arrive, so a reply that breaks off still counts them', async () => {
  const seen = async (make: Make, ...events: unknown[]): Promise<unknown[]> => {
    const usage: unknown[] = [];
    assert.equal((await failure(async () => {
      for await (const event of make(fakeFetch(() => sseResponse(sse(...events)))).stream(request(), signal())) if (event.type === 'usage') usage.push(event.usage);
    })).code, 'provider-stream');
    return usage;
  };
  const text = { choices: [{ delta: { content: 'Hi' } }] };
  const spent = { prompt_tokens: 12, completion_tokens: 5 };
  assert.deepEqual(await seen(connectors.openai, text, { choices: [], usage: spent }, { choices: [], usage: spent }), [{ input: 12, output: 5 }]);
  const start = { type: 'message_start', message: { usage: { input_tokens: 12, output_tokens: 1 } } };
  assert.deepEqual(await seen(connectors.anthropic, start, { type: 'message_delta', delta: {}, usage: { output_tokens: 9 } }), [{ input: 12, output: 1 }, { input: 12, output: 9 }]);
  const complete = await reply(connectors.anthropic, start, { type: 'message_delta', delta: {}, usage: { output_tokens: 9 } }, { type: 'message_stop' });
  assert.deepEqual(complete.map(event => event.type), ['usage', 'usage', 'stop'], 'an unchanged final count is not repeated');
});

test('Chat Completions: malformed fragments, nameless calls and floods end the reply', async () => {
  const calls = (...tool_calls: unknown[]) => ({ choices: [{ delta: { tool_calls }, finish_reason: 'stop' }] });
  const named = (index: number, args = '') => ({ index, function: { name: 'n', arguments: args } });
  const long = 'x'.repeat(MAX_ARGUMENT_CHARS / 8);
  const cases: Record<string, [unknown[], string]> = {
    'a fragment that is no object': [[calls('text')], 'provider-stream'],
    'a call without a name': [[calls({ index: 0 }), '[DONE]'], 'provider-stream'],
    'more calls than a reply may hold': [[calls(...Array.from({ length: 65 }, (_, index) => named(index)))], 'provider-stream'],
    'too much argument text': [Array.from({ length: 9 }, () => calls(named(0, long))), 'provider-stream'],
    'an error as finish reason': [[{ choices: [{ finish_reason: 'error' }] }], 'provider-unavailable'],
    'an error that is only text': [[{ error: 'rate limit' }], 'provider-unavailable'],
  };
  for (const [name, [events, expected]] of Object.entries(cases)) assert.equal(await code(connectors.openai, ...events), expected, name);
});

test('Chat Completions: fragments join by id, a late id is kept and chunks without choices are skipped', async () => {
  const calls = (...tool_calls: unknown[]) => ({ choices: [{ delta: { tool_calls } }] });
  assert.deepEqual(await reply(connectors.openai,
    { choices: 'none' },
    { choices: [{ delta: 'none' }] },
    calls({ id: 'a', function: { name: 'one', arguments: '{"x"' } }),
    calls({ id: 'a', function: { arguments: ':1}' } }),
    calls({ index: 3, function: { name: 'two' } }),
    calls({ index: 3, id: 'late' }),
    { choices: [{ finish_reason: 'tool_calls' }], usage: { completion_tokens: 3, prompt_tokens_details: { cached_tokens: 2 } } },
    '[DONE]'), [
    { type: 'usage', usage: { input: 0, output: 3, cacheRead: 2, estimated: true } },
    { type: 'tool-call', id: 'a', name: 'one', input: { x: 1 } },
    { type: 'tool-call', id: 'late', name: 'two', input: {} },
    { type: 'stop', reason: 'tool-use' },
  ]);
  assert.throws(() => createOpenAiCompatibleConnector({ provider: 'p', apiKey: undefined as unknown as string, baseUrl: 'https://llm.example' }), /apiKey string/u);
  assert.throws(() => createOpenAiCompatibleConnector({ provider: 'p', apiKey: '', baseUrl: 'no url' }), /http or https baseUrl/u);
});

test('usage without a completion count is estimated, unknown stream fields are skipped and a tool call without a name fails', async () => {
  assert.deepEqual((await reply(connectors.openai, { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3 } }, '[DONE]')).find(event => event.type === 'usage'),
    { type: 'usage', usage: { input: 3, output: 0, estimated: true } });
  const body = `x-trace: 1\nretry: 5\n${sse({ choices: [{ delta: { content: 'Hi' }, finish_reason: 'stop' }] }, '[DONE]')}`;
  const events = await collect(connectors.openai(fakeFetch(() => sseResponse(body))).stream(request(), signal()));
  assert.deepEqual(events[0], { type: 'text-delta', text: 'Hi' });
  assert.equal(await code(connectors.anthropic, { type: 'message_start', message: { usage: { input_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'a' } }, { type: 'content_block_stop', index: 0 }), 'provider-stream');
});

test('a request that cannot be built fails with a code, not with the error of the host', async () => {
  let sent = 0;
  const send = fakeFetch(() => { sent += 1; return sseResponse(''); });
  const throwing = (extraBody: () => never) => createAnthropicConnector({ apiKey: 'k', version: 'v', fetch: send, extraBody });
  const cases: [LiveConnector, Partial<LiveModelRequest>, string][] = [
    [throwing(() => { throw new Error('host secret'); }), {}, 'failed'],
    [throwing(() => { throw new LiveProviderError('provider-auth'); }), {}, 'provider-auth'],
    [connectors.gemini(send), { model: '\ud800' }, 'failed'],
  ];
  for (const [connector, patch, expected] of cases) {
    const error = await failure(() => collect(connector.stream({ ...request(), ...patch }, signal())));
    assert.deepEqual([error instanceof LiveProviderError, error.code, error.message.includes('secret')], [true, expected, false]);
  }
  assert.equal(sent, 0);
});
