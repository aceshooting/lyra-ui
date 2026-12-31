import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAnthropicConnector, toAnthropicMessages, type AnthropicConnectorOptions } from './anthropic.js';
import { LiveProviderError, type LiveModelRequest, type LiveStreamEvent, type LiveToolSpec } from './connector.js';
import type { JsonValue } from './types.js';

const KEY = 'sk-fixture-key-0001';
const VERSION = 'version-fixture';
const encoder = new TextEncoder();

function fixture(name: string): string {
  return readFileSync(new URL(`../../test/fixtures/sse/${name}.txt`, import.meta.url), 'utf8');
}

/** Serve `body` in small chunks so events split across reads. */
function sseResponse(body: string, status = 200): Response {
  const bytes = encoder.encode(body);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) controller.close();
      else {
        controller.enqueue(bytes.slice(offset, offset + 37));
        offset += 37;
      }
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
}

interface Captured { url: string; init: RequestInit }

function fakeFetch(respond: () => Response | Promise<Response>, captured: Captured[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init ?? {} });
    return respond();
  }) as typeof fetch;
}

function connector(respond: () => Response | Promise<Response>, captured: Captured[] = [], extra: Partial<AnthropicConnectorOptions> = {}) {
  return createAnthropicConnector({ apiKey: KEY, version: VERSION, fetch: fakeFetch(respond, captured), ...extra });
}

function request(extra: Partial<LiveModelRequest> = {}): LiveModelRequest {
  return { model: 'model-a', system: 'You build dashboards.', messages: [{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }], tools: [], maxTokens: 1000, ...extra };
}

async function collect(iterable: AsyncIterable<LiveStreamEvent>): Promise<LiveStreamEvent[]> {
  const events: LiveStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

async function failure(run: () => Promise<unknown>): Promise<LiveProviderError> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof LiveProviderError, 'expected a LiveProviderError');
    return error;
  }
  assert.fail('expected a failure');
}

function sentBody(captured: Captured[]): Record<string, JsonValue> {
  return JSON.parse(String(captured[0]?.init.body)) as Record<string, JsonValue>;
}

function headerNames(captured: Captured[]): string[] {
  return Object.keys(captured[0]?.init.headers as Record<string, string>).map(name => name.toLowerCase()).sort();
}

test('text deltas stream, usage follows the start and the end of the message, end_turn stops with end', async () => {
  const events = await collect(connector(() => sseResponse(fixture('anthropic-text'))).stream(request(), new AbortController().signal));
  assert.deepEqual(events, [
    { type: 'usage', usage: { input: 12, output: 1, cacheRead: 50, cacheWrite: 100 } },
    { type: 'text-delta', text: 'Hello' },
    { type: 'text-delta', text: ', world.' },
    { type: 'usage', usage: { input: 12, output: 9, cacheRead: 50, cacheWrite: 100 } },
    { type: 'stop', reason: 'end' },
  ]);
});

test('thinking keeps its signature and input_json_delta fragments become one parsed tool call', async () => {
  const events = await collect(connector(() => sseResponse(fixture('anthropic-tool'))).stream(request(), new AbortController().signal));
  assert.deepEqual(events, [
    { type: 'usage', usage: { input: 40, output: 2, cacheRead: 300, cacheWrite: 0 } },
    { type: 'provider-block', block: { type: 'thinking', thinking: '', signature: 'c2lnbmF0dXJlLW9uZQ==' } },
    { type: 'text-delta', text: 'Checking the weather.' },
    { type: 'tool-call', id: 'toolu_01', name: 'get_weather', input: { city: 'Beirut', days: 3 } },
    { type: 'usage', usage: { input: 40, output: 57, cacheRead: 300, cacheWrite: 0 } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('server tool call and result travel as full provider blocks and pause_turn stops with pause', async () => {
  const events = await collect(connector(() => sseResponse(fixture('anthropic-server-tools'))).stream(request(), new AbortController().signal));
  assert.deepEqual(events, [
    { type: 'usage', usage: { input: 20, output: 1 } },
    { type: 'provider-block', block: { type: 'server_tool_use', id: 'srvtoolu_01', name: 'web_search', input: { query: 'solar output' } } },
    {
      type: 'provider-block',
      block: {
        type: 'web_search_tool_result',
        tool_use_id: 'srvtoolu_01',
        content: [{ type: 'web_search_result', title: 'Example result', url: 'https://example.com/solar', encrypted_content: 'RW5jcnlwdGVkUGFnZUNvbnRlbnQ=', page_age: '2 days ago' }],
      },
    },
    { type: 'usage', usage: { input: 20, output: 31, serverTools: { web_search: 1 } } },
    { type: 'stop', reason: 'pause' },
  ]);
});

test('unparseable tool input is passed on as the raw string', async () => {
  const body = fixture('anthropic-tool').replace('": 3}', '": 3');
  const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  const call = events.find(event => event.type === 'tool-call');
  assert.deepEqual(call, { type: 'tool-call', id: 'toolu_01', name: 'get_weather', input: '{"city": "Beirut", "days": 3' });
});

test('stop reasons map onto the neutral set', async () => {
  const cases: Array<[string, string]> = [['max_tokens', 'max-tokens'], ['refusal', 'refusal'], ['model_context_window_exceeded', 'context-full'], ['stop_sequence', 'end'], ['something_new', 'other']];
  for (const [wire, neutral] of cases) {
    const body = fixture('anthropic-text').replace('"end_turn"', `"${wire}"`);
    const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
    assert.deepEqual(events.at(-1), { type: 'stop', reason: neutral });
  }
});

test('an error event fails with a code and never leaks the provider body or the key', async () => {
  const run = connector(() => sseResponse(fixture('anthropic-error')));
  const error = await failure(() => collect(run.stream(request(), new AbortController().signal)));
  assert.equal(error.code, 'provider-unavailable');
  assert.equal(error.message.includes('fixture-provider-body-detail'), false);
  assert.equal(error.message.includes(KEY), false);
  const overloaded = fixture('anthropic-error').replace('"api_error"', '"overloaded_error"');
  assert.equal((await failure(() => collect(connector(() => sseResponse(overloaded)).stream(request(), new AbortController().signal)))).code, 'provider-rate-limit');
});

test('a stream cut inside a tool call fails with provider-stream after its first usage and emits no tool call', async () => {
  const events: LiveStreamEvent[] = [];
  const error = await failure(async () => {
    for await (const event of connector(() => sseResponse(fixture('anthropic-cut'))).stream(request(), new AbortController().signal)) events.push(event);
  });
  assert.equal(error.code, 'provider-stream');
  assert.deepEqual(events, [{ type: 'usage', usage: { input: 5, output: 1 } }]);
});

test('HTTP failures map to codes without reading the body into the error', async () => {
  const cases: Array<[number, string]> = [[401, 'provider-auth'], [403, 'provider-auth'], [429, 'provider-rate-limit'], [529, 'provider-rate-limit'], [400, 'provider-rejected'], [413, 'provider-rejected'], [422, 'provider-rejected'], [500, 'provider-unavailable'], [503, 'provider-unavailable']];
  for (const [status, code] of cases) {
    const error = await failure(() => collect(connector(() => new Response('{"error":{"message":"fixture-provider-body-detail"}}', { status })).stream(request(), new AbortController().signal)));
    assert.equal(error.code, code);
    assert.equal(error.status, status);
    assert.equal(error.message.includes('fixture-provider-body-detail'), false);
  }
});

test('a rejected fetch is a network failure and an aborted signal is aborted', async () => {
  const offline = connector(() => Promise.reject(new TypeError(`fetch failed ${KEY}`)));
  const error = await failure(() => collect(offline.stream(request(), new AbortController().signal)));
  assert.equal(error.code, 'network');
  assert.equal(error.message.includes(KEY), false);
  const controller = new AbortController();
  controller.abort();
  const aborted = connector(() => Promise.reject(new DOMException('aborted', 'AbortError')));
  assert.equal((await failure(() => collect(aborted.stream(request(), controller.signal)))).code, 'aborted');
});

test('server mode sends exactly three headers and browser mode adds the direct-access header', async () => {
  const captured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured).stream(request(), new AbortController().signal));
  assert.equal(captured[0]?.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(captured[0]?.init.method, 'POST');
  assert.deepEqual(headerNames(captured), ['anthropic-version', 'content-type', 'x-api-key']);
  const headers = captured[0]?.init.headers as Record<string, string>;
  assert.equal(headers['x-api-key'], KEY);
  assert.equal(headers['anthropic-version'], VERSION);
  const browser: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), browser, { browser: true, baseUrl: 'https://proxy.example/' }).stream(request(), new AbortController().signal));
  assert.equal(browser[0]?.url, 'https://proxy.example/v1/messages');
  assert.deepEqual(headerNames(browser), ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'content-type', 'x-api-key']);
  assert.equal((browser[0]?.init.headers as Record<string, string>)['anthropic-dangerous-direct-browser-access'], 'true');
});

test('the request caches the system prompt, sorts tools, appends server tools and maps effort without budget_tokens', async () => {
  const captured: Captured[] = [];
  const run = connector(() => sseResponse(fixture('anthropic-text')), captured, {
    serverTools: { webSearch: { type: 'web_search_v-fixture', maxUses: 3 }, webFetch: { type: 'web_fetch_v-fixture' } },
  });
  const tools: LiveToolSpec[] = [
    { name: 'zeta', description: 'Z', inputSchema: { type: 'object', properties: {} } },
    { name: 'alpha', description: 'A', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
  ];
  await collect(run.stream(request({ tools, effort: 'high' }), new AbortController().signal));
  const body = sentBody(captured);
  assert.equal(body['stream'], true);
  assert.equal(body['model'], 'model-a');
  assert.equal(body['max_tokens'], 1000);
  assert.deepEqual(body['system'], [{ type: 'text', text: 'You build dashboards.', cache_control: { type: 'ephemeral', ttl: '1h' } }]);
  assert.deepEqual(body['cache_control'], { type: 'ephemeral' });
  assert.deepEqual(body['thinking'], { type: 'adaptive', display: 'omitted' });
  assert.deepEqual(body['output_config'], { effort: 'high' });
  assert.deepEqual(body['tools'], [
    { name: 'alpha', description: 'A', input_schema: { type: 'object', properties: { q: { type: 'string' } } } },
    { name: 'zeta', description: 'Z', input_schema: { type: 'object', properties: {} } },
    { type: 'web_search_v-fixture', name: 'web_search', max_uses: 3, allowed_callers: ['direct'] },
    { type: 'web_fetch_v-fixture', name: 'web_fetch', allowed_callers: ['direct'] },
  ]);
  assert.equal(String(captured[0]?.init.body).includes('budget_tokens'), false);
  const plain: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), plain).stream(request(), new AbortController().signal));
  const plainBody = sentBody(plain);
  assert.equal('thinking' in plainBody || 'output_config' in plainBody || 'tools' in plainBody, false);
});

test('betas become one anthropic-beta header only when configured', async () => {
  const captured: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured, { betas: ['beta-one', 'beta-two'] }).stream(request(), new AbortController().signal));
  assert.deepEqual(headerNames(captured), ['anthropic-beta', 'anthropic-version', 'content-type', 'x-api-key']);
  assert.equal((captured[0]?.init.headers as Record<string, string>)['anthropic-beta'], 'beta-one,beta-two');
  const empty: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), empty, { betas: [] }).stream(request(), new AbortController().signal));
  assert.deepEqual(headerNames(empty), ['anthropic-version', 'content-type', 'x-api-key']);
});

test('extraBody adds per-model fields but never replaces the core request fields', async () => {
  const captured: Captured[] = [];
  const seen: string[] = [];
  const extraBody = (model: string) => {
    seen.push(model);
    return { fallbacks: 'default', model: 'model-b', messages: [], system: 'x', tools: [], stream: false };
  };
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured, { extraBody }).stream(request(), new AbortController().signal));
  const body = sentBody(captured);
  assert.deepEqual(seen, ['model-a']);
  assert.equal(body['fallbacks'], 'default');
  assert.equal(body['model'], 'model-a');
  assert.equal(body['stream'], true);
  assert.equal(Array.isArray(body['system']), true);
  assert.equal((body['messages'] as JsonValue[]).length, 1);
  assert.equal('tools' in body, false);
  const none: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), none, { extraBody: () => undefined }).stream(request(), new AbortController().signal));
  assert.equal('fallbacks' in sentBody(none), false);
});

test('neutral history maps to Anthropic messages and replays only Anthropic provider blocks', async () => {
  const captured: Captured[] = [];
  const thinking = { type: 'thinking', thinking: '', signature: 'c2ln' };
  const search = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_01', content: [{ type: 'web_search_result', encrypted_content: 'RW5j' }] };
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured).stream(request({
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Weather?' }] },
      { role: 'assistant', parts: [
        { type: 'provider', provider: 'anthropic', block: thinking },
        { type: 'provider', provider: 'openai', block: { secret: 'other' } },
        { type: 'text', text: 'Checking.' },
        { type: 'provider', provider: 'anthropic', block: search },
        { type: 'tool-call', id: 'toolu_01', name: 'get_weather', input: { city: 'Beirut' } },
        { type: 'tool-call', id: 'toolu_02', name: 'get_weather', input: '{"city": "Tri' },
      ] },
      { role: 'tool', parts: [
        { type: 'tool-result', id: 'toolu_01', name: 'get_weather', output: { temp: 21 } },
        { type: 'tool-result', id: 'toolu_02', name: 'get_weather', output: 'bad input', isError: true },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'Thanks' }, { type: 'text', text: '' }] },
    ],
  }), new AbortController().signal));
  assert.deepEqual(sentBody(captured)['messages'], [
    { role: 'user', content: [{ type: 'text', text: 'Weather?' }] },
    { role: 'assistant', content: [
      thinking,
      { type: 'text', text: 'Checking.' },
      search,
      { type: 'tool_use', id: 'toolu_01', name: 'get_weather', input: { city: 'Beirut' } },
      { type: 'tool_use', id: 'toolu_02', name: 'get_weather', input: {} },
    ] },
    { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'toolu_01', content: '{"temp":21}' },
      { type: 'tool_result', tool_use_id: 'toolu_02', content: 'bad input', is_error: true },
      { type: 'text', text: 'Thanks' },
    ] },
  ]);
});

test('ids of other providers are sent in a form the API accepts, each call with its own', async () => {
  const captured: Captured[] = [];
  const round = (id: string): LiveModelRequest['messages'] => [
    { role: 'assistant', parts: [{ type: 'tool-call', id, name: 'get_weather', input: {} }] },
    { role: 'tool', parts: [{ type: 'tool-result', id, name: 'get_weather', output: 'ok' }] },
  ];
  const ids = ['call_0', 'call_0', 'functions.get_weather:0', 'x'.repeat(65), 'toolu_01'];
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured).stream(request({ messages: ids.flatMap(round) }), new AbortController().signal));
  const sent = (sentBody(captured)['messages'] as { content: { id?: string; tool_use_id?: string }[] }[]).map(message => message.content[0]!.id ?? message.content[0]!.tool_use_id!);
  assert.deepEqual(sent.filter((_id, index) => index % 2 === 0), ['call_0', 'c00000001', 'c00000002', 'c00000003', 'toolu_01']);
  assert.deepEqual(sent.filter((_id, index) => index % 2 === 1), ['call_0', 'c00000001', 'c00000002', 'c00000003', 'toolu_01'], 'results follow their call');
});

test('replay keeps the block types a response carries and drops every other one', async () => {
  const captured: Captured[] = [];
  const replayed = ['thinking', 'redacted_thinking', 'server_tool_use', 'mcp_tool_use', 'fallback', 'compaction', 'web_search_tool_result', 'web_fetch_tool_result', 'bash_code_execution_tool_result', 'mcp_tool_result'];
  const dropped = ['document', 'image', 'text', 'tool_use', 'tool_result', 'search_result', 'container_upload', '', 'x'.repeat(300)];
  const block = (type: JsonValue) => ({ type: 'provider' as const, provider: 'anthropic', block: { type, source: { type: 'url', url: 'https://example.com/a.pdf' } } });
  await collect(connector(() => sseResponse(fixture('anthropic-text')), captured).stream(request({
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
      { role: 'assistant', parts: [...[...replayed, ...dropped, 7, null].map(block), { type: 'text', text: 'Done.' }] },
      { role: 'user', parts: [block('thinking'), { type: 'text', text: 'Thanks' }] },
    ],
  }), new AbortController().signal));
  const messages = sentBody(captured)['messages'] as { role: string; content: { type: string }[] }[];
  assert.deepEqual(messages[1]!.content.map(entry => entry.type), [...replayed, 'text']);
  assert.deepEqual(messages[2]!.content.map(entry => entry.type), ['text'], 'a user message carries no provider block');
});

test('listModels reads the models endpoint and keeps supported efforts in order', async () => {
  const captured: Captured[] = [];
  const supported = { supported: true };
  const body = {
    data: [
      { id: 'model-a', display_name: 'Model A', capabilities: { effort: { supported: true, low: supported, medium: { supported: false }, high: supported, xhigh: null, max: supported } } },
      { id: 'model-b', display_name: 'Model B', capabilities: { effort: { supported: false } } },
      { id: 'model-c', capabilities: null },
      { display_name: 'no id' },
    ],
    has_more: false,
  };
  const run = connector(() => new Response(JSON.stringify(body), { status: 200 }), captured, { browser: true });
  const models = await run.listModels?.(new AbortController().signal);
  assert.equal(captured[0]?.url, 'https://api.anthropic.com/v1/models?limit=1000');
  assert.equal(captured[0]?.init.method, 'GET');
  assert.deepEqual(headerNames(captured), ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'content-type', 'x-api-key']);
  assert.deepEqual(models, [
    { id: 'model-a', label: 'Model A', efforts: ['low', 'high', 'max'] },
    { id: 'model-b', label: 'Model B' },
    { id: 'model-c', label: 'model-c' },
  ]);
  const denied = connector(() => new Response('fixture-provider-body-detail', { status: 401 }));
  const error = await failure(async () => denied.listModels?.(new AbortController().signal));
  assert.equal(error.code, 'provider-auth');
});

test('the connector requires a key and a version', () => {
  assert.equal(connector(() => sseResponse('')).provider, 'anthropic');
  assert.throws(() => createAnthropicConnector({ apiKey: '', version: VERSION }), TypeError);
  assert.throws(() => createAnthropicConnector({ apiKey: undefined as unknown as string, version: VERSION }), TypeError);
  assert.throws(() => createAnthropicConnector({ apiKey: KEY, version: '' }), TypeError);
});

test('server-tool options merge into the tool entry without replacing its type or name', async () => {
  const captured: Captured[] = [];
  const run = connector(() => sseResponse(fixture('anthropic-text')), captured, {
    serverTools: { webFetch: { type: 'web_fetch_v-fixture', maxUses: 2, options: { max_content_tokens: 5000, citations: { enabled: true }, type: 'other', name: 'other' } } },
  });
  await collect(run.stream(request(), new AbortController().signal));
  assert.deepEqual(sentBody(captured)['tools'], [
    { max_content_tokens: 5000, citations: { enabled: true }, type: 'web_fetch_v-fixture', name: 'web_fetch', max_uses: 2, allowed_callers: ['direct'] },
  ]);
});

test('a request with serverTools false omits the server tools for that call only', async () => {
  const captured: Captured[] = [];
  const run = connector(() => sseResponse(fixture('anthropic-text')), captured, { serverTools: { webSearch: { type: 'web_search_v-fixture' } } });
  await collect(run.stream(request({ serverTools: false }), new AbortController().signal));
  await collect(run.stream(request(), new AbortController().signal));
  assert.equal('tools' in (JSON.parse(String(captured[0]?.init.body)) as object), false);
  assert.equal((JSON.parse(String(captured[1]?.init.body)) as { tools: unknown[] }).tools.length, 1);
});

test('betas may be chosen per model', async () => {
  const captured: Captured[] = [];
  const betas = (model: string) => (model === 'model-a' ? ['beta-a'] : []);
  const run = connector(() => sseResponse(fixture('anthropic-text')), captured, { betas });
  await collect(run.stream(request(), new AbortController().signal));
  await collect(run.stream(request({ model: 'model-b' }), new AbortController().signal));
  assert.equal((captured[0]?.init.headers as Record<string, string>)['anthropic-beta'], 'beta-a');
  assert.equal('anthropic-beta' in (captured[1]?.init.headers as Record<string, string>), false);
});

test('one-hour cache writes are reported as cacheWrite1h', async () => {
  const body = fixture('anthropic-text').replace('"cache_read_input_tokens":50,', '"cache_read_input_tokens":50,"cache_creation":{"ephemeral_5m_input_tokens":40,"ephemeral_1h_input_tokens":60},');
  const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  assert.deepEqual(events.filter(event => event.type === 'usage').at(-1), { type: 'usage', usage: { input: 12, output: 9, cacheRead: 50, cacheWrite: 100, cacheWrite1h: 60 } });
});

test('a refusal stop carries its policy category, never the explanation', async () => {
  const body = fixture('anthropic-text').replace('"stop_reason":"end_turn"', '"stop_reason":"refusal","stop_details":{"type":"refusal","category":"cyber","explanation":"declined text"}');
  const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  assert.deepEqual(events.at(-1), { type: 'stop', reason: 'refusal', category: 'cyber' });
  const nullCategory = fixture('anthropic-text').replace('"stop_reason":"end_turn"', '"stop_reason":"refusal","stop_details":{"type":"refusal","category":null}');
  assert.deepEqual((await collect(connector(() => sseResponse(nullCategory)).stream(request(), new AbortController().signal))).at(-1), { type: 'stop', reason: 'refusal' });
});

test('validates baseUrl, deduplicates call ids, rejects nameless/excess calls, appends split signatures and guards stop_reason prototype keys', async () => {
  assert.throws(() => createAnthropicConnector({ apiKey: KEY, version: VERSION, baseUrl: 'javascript:alert(1)' }), TypeError);
  assert.throws(() => createAnthropicConnector({ apiKey: KEY, version: VERSION, baseUrl: 'ftp://api.example' }), TypeError);

  // Missing/duplicate tool_use ids get unique ids via newCallIds; split signature_delta appends; prototype stop_reason maps to 'other'.
  const body = [
    'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":5,"output_tokens":0}}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"part1"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"part2"}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_01","name":"a","input":{}}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":1}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":2,"content_block":{"type":"tool_use","name":"b","input":{}}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":2}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"constructor"},"usage":{"output_tokens":2}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ].join('');
  const prior = request({ messages: [
    { role: 'assistant', parts: [{ type: 'tool-call', id: 'toolu_01', name: 'a', input: {} }] },
    { role: 'tool', parts: [{ type: 'tool-result', id: 'toolu_01', name: 'a', output: 'ok' }] },
  ] });
  const events = await collect(connector(() => sseResponse(body)).stream(prior, new AbortController().signal));
  const thinking = events.find(e => e.type === 'provider-block');
  assert.equal(thinking?.type === 'provider-block' && (thinking.block as Record<string, unknown>)['signature'], 'part1part2');
  const ids = events.filter(e => e.type === 'tool-call').map(e => e.id);
  assert.equal(ids.length, 2);
  assert.equal(new Set(['toolu_01', ...ids]).size, 3);
  assert.deepEqual(events.at(-1), { type: 'stop', reason: 'other' });

  // Missing or empty tool name fails with provider-stream.
  const nameless = 'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"t1","input":{}}}\n\n';
  assert.equal((await failure(() => collect(connector(() => sseResponse(nameless)).stream(request(), new AbortController().signal)))).code, 'provider-stream');
  const emptyName = 'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"t1","name":"","input":{}}}\n\n';
  assert.equal((await failure(() => collect(connector(() => sseResponse(emptyName)).stream(request(), new AbortController().signal)))).code, 'provider-stream');

  // More than 64 tool calls fails with provider-stream.
  const tooMany = Array.from({ length: 65 }, (_, i) => `event: content_block_start\ndata: {"type":"content_block_start","index":${i},"content_block":{"type":"tool_use","id":"t${i}","name":"a","input":{}}}\n\n`).join('');
  assert.equal((await failure(() => collect(connector(() => sseResponse(tooMany)).stream(request(), new AbortController().signal)))).code, 'provider-stream');
});

test('a null count in message_delta keeps the count from message_start', async () => {
  const body = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":1200,"cache_read_input_tokens":800,"cache_creation_input_tokens":300,"output_tokens":1}}}\n\n',
    'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":null,"cache_read_input_tokens":null,"cache_creation_input_tokens":null,"output_tokens":42}}\n\n',
    'data: {"type":"message_stop"}\n\n',
  ].join('');
  const events = await collect(connector(() => sseResponse(body)).stream(request(), new AbortController().signal));
  const usage = events.filter(e => e.type === 'usage').at(-1);
  assert.deepEqual(usage?.type === 'usage' && usage.usage, { input: 1200, output: 42, cacheRead: 800, cacheWrite: 300 });
});

const streamed = async (...events: unknown[]) => collect(connector(() => sseResponse(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''))).stream(request(), new AbortController().signal));

test('a partial group of counts keeps the earlier counts of the group', async () => {
  const start = { type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1, cache_creation: { ephemeral_1h_input_tokens: 60 }, server_tool_use: { web_search_requests: 2 } } } };
  const cases: [Record<string, unknown>, Record<string, unknown>][] = [
    [{ cache_creation: { ephemeral_1h_input_tokens: null }, server_tool_use: { web_search_requests: null } }, { cacheWrite1h: 60, serverTools: { web_search: 2 } }],
    [{ cache_creation: { ephemeral_5m_input_tokens: 5 }, server_tool_use: { web_fetch_requests: 3 } }, { cacheWrite1h: 60, serverTools: { web_search: 2, web_fetch: 3 } }],
    [{ cache_creation: { ephemeral_1h_input_tokens: 0 }, server_tool_use: { web_search_requests: 0 } }, { cacheWrite1h: 0 }],
  ];
  for (const [newer, expected] of cases) {
    const events = await streamed(start, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7, ...newer } }, { type: 'message_stop' });
    const usage = events.filter(event => event.type === 'usage').at(-1);
    assert.deepEqual(usage?.type === 'usage' && usage.usage, { input: 10, output: 7, ...expected });
  }
});

test('a reply that ends inside a tool call, or announces a tool and sends none, is a broken stream', async () => {
  const block = (content_block: unknown) => ({ type: 'content_block_start', index: 0, content_block });
  const end = [{ type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' }];
  const code = async (...events: unknown[]) => (await failure(() => streamed(...events))).code;
  assert.equal(await code(block({ type: 'tool_use', id: 't', name: 'a', input: {} }), { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"a":' } }, ...end), 'provider-stream');
  assert.equal(await code(...end), 'provider-stream');
  const text = await streamed(block({ type: 'text', text: 'Hi' }), { type: 'message_delta', delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' });
  assert.deepEqual(text.map(event => event.type), ['text-delta', 'usage', 'stop'], 'open text is complete');
});

test('retryPolicy retries transient HTTP and pre-content overload errors, respects Retry-After and abort, and never retries after visible output or 401', async () => {
  const fast = { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 40 };
  const preContentOverload = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":0}}}\n\n',
    'data: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
  ].join('');
  let calls = 0;
  const captured: Captured[] = [];
  const started = Date.now();
  const run = connector(() => {
    const n = calls++;
    if (n === 0) return new Response('busy', { status: 529, headers: { 'retry-after': '999' } });
    if (n === 1) return sseResponse(preContentOverload);
    return sseResponse(fixture('anthropic-text'));
  }, captured, { retryPolicy: fast });
  const events = await collect(run.stream(request(), new AbortController().signal));
  assert.ok(Date.now() - started < 2000);
  assert.equal(captured.length, 3);
  assert.deepEqual(events.at(-1), { type: 'stop', reason: 'end' });
  // Combined usage includes the dropped attempt's message_start input (10) plus anthropic-text (12 input, 9 output).
  assert.deepEqual(events.filter(e => e.type === 'usage').at(-1), {
    type: 'usage',
    usage: { input: 22, output: 9, cacheRead: 50, cacheWrite: 100 },
  });

  // Dropped attempt with usage + failing final attempt with usage emits combined usage before terminal error.
  const overloadA = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":100,"output_tokens":2,"cache_read_input_tokens":40,"cache_creation_input_tokens":10}}}\n\n',
    'data: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
  ].join('');
  const overloadB = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":50,"output_tokens":3,"cache_read_input_tokens":20,"cache_creation_input_tokens":5}}}\n\n',
    'data: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
  ].join('');
  let failCalls = 0;
  const failSeen: LiveStreamEvent[] = [];
  const failErr = await failure(async () => {
    for await (const event of connector(() => sseResponse(failCalls++ === 0 ? overloadA : overloadB), [], {
      retryPolicy: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 40 },
    }).stream(request(), new AbortController().signal)) failSeen.push(event);
  });
  assert.equal(failErr.code, 'provider-rate-limit');
  assert.deepEqual(failSeen.filter(e => e.type === 'usage').at(-1), {
    type: 'usage',
    usage: { input: 150, output: 5, cacheRead: 60, cacheWrite: 15 },
  });

  // Mid-stream overload after text-delta must NEVER retry.
  const midOverload = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":0}}}\n\n',
    'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":"Shown"}}\n\n',
    'data: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
  ].join('');
  const midCaptured: Captured[] = [];
  const midSeen: LiveStreamEvent[] = [];
  const midErr = await failure(async () => {
    for await (const event of connector(() => sseResponse(midOverload), midCaptured, { retryPolicy: fast }).stream(request(), new AbortController().signal)) midSeen.push(event);
  });
  assert.equal(midCaptured.length, 1);
  assert.equal(midErr.code, 'provider-rate-limit');
  assert.ok(midSeen.some(e => e.type === 'text-delta' && e.text === 'Shown'));

  // 401 is never retried.
  const authCaptured: Captured[] = [];
  const authErr = await failure(() => collect(connector(() => new Response('denied', { status: 401 }), authCaptured, { retryPolicy: fast }).stream(request(), new AbortController().signal)));
  assert.equal(authCaptured.length, 1);
  assert.equal(authErr.code, 'provider-auth');

  // Abort during backoff stops immediately.
  const abortCaptured: Captured[] = [];
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 30);
  try {
    const err = await failure(() => collect(connector(() => new Response('busy', { status: 429, headers: { 'retry-after': '10' } }), abortCaptured, {
      retryPolicy: { maxRetries: 2, baseDelayMs: 5000, maxDelayMs: 10_000 },
    }).stream(request(), controller.signal)));
    assert.equal(err.code, 'aborted');
  } finally {
    clearTimeout(abortTimer);
  }
  assert.equal(abortCaptured.length, 1);

  // Request-build failure on an already-aborted signal reports 'aborted' without sending.
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  const buildAbortErr = await failure(() => collect(connector(() => sseResponse(fixture('anthropic-text')), [], {
    extraBody: () => { throw new Error('host callback'); },
  }).stream(request(), alreadyAborted.signal)));
  assert.equal(buildAbortErr.code, 'aborted');
});

test('buffered Anthropic thinking blocks allow pre-text overload retry, preserve tool-use signatures and keep interleaved order', async () => {
  const fast = { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 40 };

  // 1. Closed thinking block with signature + redacted_thinking + overloaded_error with reasoning off retries and drops attempt 1 blocks.
  const thinkingOverload = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":0}}}\n\n',
    'data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"hidden"}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig-drop"}}\n\n',
    'data: {"type":"content_block_stop","index":0}\n\n',
    'data: {"type":"content_block_start","index":1,"content_block":{"type":"redacted_thinking","data":"opaque"}}\n\n',
    'data: {"type":"content_block_stop","index":1}\n\n',
    'data: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
  ].join('');
  let calls = 0;
  const retryCaptured: Captured[] = [];
  const retried = await collect(connector(() => sseResponse(calls++ === 0 ? thinkingOverload : fixture('anthropic-text')), retryCaptured, { retryPolicy: fast }).stream(request(), new AbortController().signal));
  assert.equal(retryCaptured.length, 2);
  assert.equal(retried.some(e => e.type === 'provider-block'), false);
  assert.deepEqual(retried.at(-1), { type: 'stop', reason: 'end' });

  // 2. Closed thinking block with signature followed by tool_use emits thinking before tool-call and replays unchanged on turn 2.
  const thinkingTool = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":0}}}\n\n',
    'data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"plan"}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig-keep"}}\n\n',
    'data: {"type":"content_block_stop","index":0}\n\n',
    'data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"lookup","input":{}}}\n\n',
    'data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"q\\":\\"a\\"}"}}\n\n',
    'data: {"type":"content_block_stop","index":1}\n\n',
    'data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":12}}\n\n',
    'data: {"type":"message_stop"}\n\n',
  ].join('');
  const toolEvents = await collect(connector(() => sseResponse(thinkingTool), [], { retryPolicy: fast }).stream(request(), new AbortController().signal));
  const expectedThinking = { type: 'thinking', thinking: 'plan', signature: 'sig-keep' };
  assert.deepEqual(
    toolEvents.filter(e => e.type !== 'usage' && e.type !== 'stop'),
    [
      { type: 'provider-block', block: expectedThinking },
      { type: 'tool-call', id: 'toolu_1', name: 'lookup', input: { q: 'a' } },
    ],
  );
  const replayed = toAnthropicMessages([
    { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
    { role: 'assistant', parts: [{ type: 'provider', provider: 'anthropic', block: expectedThinking }, { type: 'tool-call', id: 'toolu_1', name: 'lookup', input: { q: 'a' } }] },
    { role: 'tool', parts: [{ type: 'tool-result', id: 'toolu_1', name: 'lookup', output: 'done' }] },
  ]);
  assert.deepEqual((replayed[1]!['content'] as JsonValue[])[0], expectedThinking);

  // 3. Interleaved [thinking1, text1, thinking2, text2] preserves exact relative order.
  const interleaved = [
    'data: {"type":"message_start","message":{"usage":{"input_tokens":5,"output_tokens":0}}}\n\n',
    'data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"t1"}}\n\n',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"s1"}}\n\n',
    'data: {"type":"content_block_stop","index":0}\n\n',
    'data: {"type":"content_block_start","index":1,"content_block":{"type":"text","text":"first"}}\n\n',
    'data: {"type":"content_block_stop","index":1}\n\n',
    'data: {"type":"content_block_start","index":2,"content_block":{"type":"thinking","thinking":""}}\n\n',
    'data: {"type":"content_block_delta","index":2,"delta":{"type":"thinking_delta","thinking":"t2"}}\n\n',
    'data: {"type":"content_block_delta","index":2,"delta":{"type":"signature_delta","signature":"s2"}}\n\n',
    'data: {"type":"content_block_stop","index":2}\n\n',
    'data: {"type":"content_block_start","index":3,"content_block":{"type":"text","text":"second"}}\n\n',
    'data: {"type":"content_block_stop","index":3}\n\n',
    'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":8}}\n\n',
    'data: {"type":"message_stop"}\n\n',
  ].join('');
  const ordered = await collect(connector(() => sseResponse(interleaved)).stream(request(), new AbortController().signal));
  assert.deepEqual(
    ordered.filter(e => e.type !== 'usage' && e.type !== 'stop'),
    [
      { type: 'provider-block', block: { type: 'thinking', thinking: 't1', signature: 's1' } },
      { type: 'text-delta', text: 'first' },
      { type: 'provider-block', block: { type: 'thinking', thinking: 't2', signature: 's2' } },
      { type: 'text-delta', text: 'second' },
    ],
  );
});
