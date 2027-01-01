import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { collect, failure, fakeFetch, header, headerNames, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import { chat, harness, lines, post } from '../test/server-fixtures.js';
import type { LiveStreamEvent } from './connector.js';
import { runAgentTurn } from './loop.js';
import { createConnector, createOpenAiResponsesConnector, toOpenAiMessages, toOpenAiResponsesInput } from './providers.js';
import type { LiveMessage, LivePart } from './types.js';

const key = 'fixture-responses';
const signal = new AbortController().signal;
const frame = (type: string, fields: object) => 'event: ' + type + '\ndata: ' + JSON.stringify({ type, ...fields }) + '\n\n';
const message = { type: 'message', content: [{ type: 'output_text', text: 'Ready.' }] };
const done = (output: unknown[] = [message]) => frame('response.completed', { response: { status: 'completed', output, usage: { input_tokens: 4, output_tokens: 3 } } });

test('a hosted turn discovers the preset models, accepts max and continues a prior Chat transcript through Responses', async () => {
  const calls: Captured[] = [];
  const model = 'gpt-6.3-astra';
  const connector = createConnector('openai', {
    apiKey: key, fetch: fakeFetch(i => i === 0 ? jsonResponse({ data: [{ id: model }] }) : sseResponse(done()), calls),
  });
  const { handler } = harness([], { providers: { openai: { connector, preset: 'openai', models: 'list' } } });
  const history: LiveMessage[] = [
    { role: 'user', parts: [{ type: 'text', text: 'Draw it' }] },
    { role: 'assistant', parts: [{ type: 'tool-call', name: 'plot', id: 'previous', input: {} }] },
    { role: 'tool', parts: [{ type: 'tool-result', name: 'plot', id: 'previous', output: 'ok' }] },
    { role: 'assistant', parts: [{ type: 'text', text: 'Done' }] },
  ];
  const response = await handler(post('/chat', chat({ model, provider: 'openai', effort: 'max', history })));
  assert.equal(response.status, 200);
  const events = await lines(response);
  assert.equal(events.at(-1)?.['type'], 'done');
  assert.deepEqual(calls.map(c => c.url), ['https://api.openai.com/v1/models', 'https://api.openai.com/v1/responses']);
  const body = sentBody(calls, 1);
  assert.deepEqual(body['reasoning'], { effort: 'max' });
  assert.ok(Array.isArray(body['tools']) && body['tools'].length > 0);
  assert.ok(Array.isArray(body['input']));
  assert.deepEqual(body['input'].slice(1, -1), toOpenAiResponsesInput('', history));
});

test('an unfinished reasoning item is removed before the next user message, preserving both assistant phases', () => {
  const replay = { type: 'reasoning', id: 'rs_ok', summary: [], encrypted_content: 'ok' };
  const orphan = { ...replay, id: 'rs_orphan' };
  assert.deepEqual(toOpenAiResponsesInput('', [
    { role: 'assistant', parts: [
      { type: 'provider', provider: 'openai', block: replay },
      { type: 'provider', provider: 'openai', block: { type: 'message-phase', phase: 'commentary' } },
      { type: 'text', text: 'Checking' },
      { type: 'provider', provider: 'openai', block: { type: 'message-phase', phase: 'final_answer' } },
      { type: 'text', text: 'Ready' },
      { type: 'provider', provider: 'openai', block: orphan },
      { type: 'provider', provider: 'openai', block: { type: 'message-phase', phase: 'commentary' } },
    ] },
    { role: 'user', parts: [{ type: 'text', text: 'Next' }] },
  ]), [
    replay, { role: 'assistant', content: 'Checking', phase: 'commentary' },
    { role: 'assistant', content: 'Ready', phase: 'final_answer' }, { role: 'user', content: 'Next' },
  ]);
});

test('the official OpenAI preset uses Responses for tool turns at the requested effort', async () => {
  const calls: Captured[] = [];
  const item = { type: 'function_call', id: 'fc_7', call_id: 'call_7', name: 'chart', arguments: '{"id":3}' };
  const stream = frame('response.output_item.done', { output_index: 0, item }) + done([item]);
  const provider = createConnector('openai', { apiKey: key, fetch: fakeFetch(() => sseResponse(stream), calls) });
  const result = await collect(provider.stream(request({
    model: 'gpt-6.3-astra', effort: 'max',
    tools: [{ name: 'chart', description: 'Render', inputSchema: { type: 'object', properties: {} } }],
  }), signal));
  assert.equal(calls[0]?.url, 'https://api.openai.com/v1/responses');
  assert.equal(sentBody(calls)['store'], false);
  assert.deepEqual(sentBody(calls)['reasoning'], { effort: 'max' });
  assert.deepEqual(sentBody(calls)['tools'], [{ type: 'function', name: 'chart', description: 'Render', parameters: { type: 'object', properties: {} }, strict: false }]);
  assert.deepEqual(result, [
    { type: 'tool-call', id: 'call_7', name: 'chart', input: { id: 3 } },
    { type: 'usage', usage: { input: 4, output: 3 } },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('gateways keep Chat Completions unless explicitly opted in, independently of other compatible presets', async () => {
  const cases = [
    ['https://API.OpenAI.com/v1/', undefined, 'responses'],
    ['https://api.openai.com:443/custom', 'chat-completions', 'chat/completions'],
    ['https://api.openai.com.proxy.example/v1', undefined, 'chat/completions'],
    ['https://gateway.example/openai', 'responses', 'responses'],
  ] as const;
  const chat = 'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  for (const [baseUrl, api, path] of cases) {
    const calls: Captured[] = [];
    const transport = createConnector('openai', { apiKey: key, baseUrl, openai: { api }, fetch: fakeFetch(() => sseResponse(path === 'responses' ? done() : chat), calls) });
    await collect(transport.stream(request({ model: 'gpt-6.2-sol' }), signal));
    assert.equal(calls[0]?.url, baseUrl.replace(/\/$/u, '') + '/' + path);
    if (path === 'responses') assert.equal(JSON.stringify(sentBody(calls)).includes('prompt_cache_breakpoint'), baseUrl.includes('OpenAI.com'));
  }
  for (const preset of ['custom', 'ollama', 'gemini-openai', 'mistral', 'deepseek', 'kimi', 'ovh', 'vllm'] as const) {
    const calls: Captured[] = [];
    const transport = createConnector(preset, { apiKey: key, baseUrl: 'https://proxy.example/v1', openai: { api: 'responses' }, fetch: fakeFetch(() => sseResponse(chat), calls) });
    await collect(transport.stream(request(), signal));
    assert.equal(calls[0]?.url, 'https://proxy.example/v1/chat/completions');
  }
  assert.throws(() => createConnector('openai', { apiKey: key, openai: { api: 'invalid' as never } }), TypeError);
});

test('Responses accepts only provider-owned private replay items and carries tool result IDs across wire formats', () => {
  const privateItem = { type: 'reasoning', id: 'rs_123', encrypted_content: 'opaque', summary: [{ type: 'summary_text', text: 'Brief' }] };
  const history: LiveMessage[] = [
    { role: 'user', parts: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B' }] },
    { role: 'assistant', parts: [
      { type: 'provider', provider: 'openai', block: { ...privateItem, injected: 'drop' } },
      { type: 'provider', provider: 'openai', block: { type: 'message-phase', phase: 'commentary' } },
      { type: 'text', text: 'One ' }, { type: 'text', text: 'moment.' },
      { type: 'tool-call', id: 'earlier id', name: 'plot', input: { n: 1 } },
      { type: 'tool-call', id: 'call_2', name: 'table', input: 'bad input' },
    ] },
    { role: 'tool', parts: [
      { type: 'tool-result', id: 'earlier id', name: 'plot', output: { ok: true } },
      { type: 'tool-result', id: 'call_2', name: 'table', output: 'invalid', isError: true },
    ] },
    { role: 'assistant', parts: [
      { type: 'provider', provider: 'other', block: privateItem },
      { type: 'provider', provider: 'openai', block: { type: 'image', url: 'ignored' } },
      { type: 'provider', provider: 'openai', block: { type: 'reasoning', id: 'rs_empty' } },
      { type: 'provider', provider: 'openai', block: { type: 'message-phase', phase: 'bogus' } },
      { type: 'provider', provider: 'openai', block: null },
      { type: 'text', text: 'Result' },
    ] },
  ];
  assert.deepEqual(toOpenAiResponsesInput('Be clear.', history), [
    { role: 'developer', content: [{ type: 'input_text', text: 'Be clear.' }] },
    { role: 'user', content: 'AB' }, privateItem,
    { role: 'assistant', content: 'One moment.', phase: 'commentary' },
    { type: 'function_call', call_id: 'c00000001', name: 'plot', arguments: '{"n":1}' },
    { type: 'function_call', call_id: 'call_2', name: 'table', arguments: '{}' },
    { type: 'function_call_output', call_id: 'c00000001', output: '{"ok":true}' },
    { type: 'function_call_output', call_id: 'call_2', output: 'Error: invalid' },
    { role: 'assistant', content: 'Result' },
  ]);
  assert.deepEqual(toOpenAiResponsesInput('', []), []);
  assert.doesNotMatch(JSON.stringify(toOpenAiMessages('', history, { provider: 'openai' })), /opaque|Brief|message-phase/u);
});

test('native model discovery retains future model IDs, respects capability flags and filters unrelated endpoints', async () => {
  const captured: Captured[] = [];
  const data = [
    { id: 'gpt-6.3-astra', display_name: 'Astra' }, { id: 'gpt-5.5-pro-2026-06-01', name: 'Pro' },
    { id: 'gpt-5.4-mini' }, { id: 'gpt-5.1' }, { id: 'next-language', capabilities: { completion_chat: false } },
    { id: 'no-functions', capabilities: { function_calling: false } }, null, {}, { id: '' },
    ...['text-embedding-3-small', 'gpt-image-1', 'gpt-4o-realtime-preview', 'gpt-audio', 'gpt-4o-transcribe', 'whisper-1', 'tts-1', 'sora-2'].map(id => ({ id })),
  ];
  const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => jsonResponse({ data }), captured) });
  const models = await connector.listModels!(signal);
  assert.equal(captured[0]?.url, 'https://api.openai.com/v1/models');
  assert.equal(header(captured, 'authorization'), 'Bearer ' + key);
  assert.deepEqual(headerNames(captured), ['authorization', 'content-type']);
  assert.deepEqual(models, [
    { id: 'gpt-6.3-astra', label: 'Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { id: 'gpt-5.5-pro-2026-06-01', label: 'Pro', efforts: ['medium', 'high', 'xhigh'] },
    { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gpt-5.1', label: 'gpt-5.1', efforts: ['low', 'medium', 'high'] },
    { id: 'next-language', label: 'next-language' },
  ]);
  const gateway = createOpenAiResponsesConnector({ apiKey: key, baseUrl: 'https://llm.example/v1', fetch: fakeFetch(() => jsonResponse({ data: [{ id: 'image-analysis' }] })) });
  assert.deepEqual(await gateway.listModels!(signal), [{ id: 'image-analysis', label: 'image-analysis' }]);
});

function read(stream: string, extra: Parameters<typeof request>[0] = {}, abort = signal) {
  const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => sseResponse(stream)) });
  return collect(connector.stream(request(extra), abort));
}

test('a stream must finish and cannot succeed with empty output', async () => {
  for (const stream of ['', 'data: [DONE]\n\n', frame('response.output_text.delta', { delta: 'unfinished' }), done([])]) {
    const error = await failure(() => read(stream));
    assert.equal(error.code, 'provider-stream');
  }
});

test('native requests send only the versioned endpoint, safe headers, flat sorted tools and stateless input', async () => {
  const calls: Captured[] = [];
  const connector = createConnector('openai', {
    apiKey: key, openai: { reasoningEffort: 'high' }, fetch: fakeFetch(() => sseResponse(done()), calls),
  });
  const inputSchema = { type: 'object', properties: {} } as const;
  const tools = ['z', 'a', 'm'].map(name => ({ name, description: name, inputSchema }));
  await collect(connector.stream(request({ model: 'gpt-6.2-sol-2026-07-20', reasoning: 'titles', tools }), signal));
  assert.equal(connector.provider, 'openai');
  assert.equal(calls[0]?.init.signal, signal);
  assert.equal(calls[0]?.init.redirect, 'manual');
  assert.equal(calls[0]?.init.credentials, 'omit');
  assert.equal(calls[0]?.init.method, 'POST');
  assert.deepEqual(headerNames(calls), ['authorization', 'content-type']);
  assert.equal(header(calls, 'authorization'), 'Bearer ' + key);
  assert.deepEqual(sentBody(calls), {
    model: 'gpt-6.2-sol-2026-07-20', store: false, stream: true, max_output_tokens: 1000,
    include: ['reasoning.encrypted_content'], reasoning: { effort: 'high', summary: 'auto' },
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: 'You build dashboards.', prompt_cache_breakpoint: { mode: 'explicit' } }] },
      { role: 'user', content: 'Hi' },
    ],
    tools: ['a', 'm', 'z'].map(name => ({ type: 'function', name, description: name, parameters: inputSchema, strict: false })),
  });
  assert.deepEqual(tools.map(tool => tool.name), ['z', 'a', 'm']);
  await collect(connector.stream(request({ model: 'gpt-5.4-mini', effort: 'low', system: '' }), signal));
  assert.deepEqual(sentBody(calls, 1)['reasoning'], { effort: 'low' });
  assert.deepEqual(sentBody(calls, 1)['input'], [{ role: 'user', content: 'Hi' }]);
  assert.equal(sentBody(calls, 1)['tools'], undefined);
});

test('effort follows model capabilities, with an explicit opt-in to none and a conservative fallback for aliases', async () => {
  for (const [model, effort, expected] of [
    ['gpt-5-pro', 'low', 'high'], ['gpt-5-pro', 'xhigh', 'high'], ['gpt-5.2-pro', 'low', 'medium'],
    ['gpt-5.4-pro-2026-10-10', 'low', 'medium'], ['gpt-5.5-pro', 'max', 'xhigh'],
    ['gpt-5', 'xhigh', 'high'], ['gpt-5-mini', 'max', 'high'], ['gpt-5-nano', 'max', 'high'], ['gpt-5.1', 'max', 'high'],
    ['gpt-5.4', 'max', 'xhigh'], ['gpt-5.5', 'xhigh', 'xhigh'], ['gpt-6.1-terra', 'max', 'max'],
    ['gpt-6.3-astra-test', 'max', 'xhigh'], ['experimental', 'low', 'low'],
  ] as const) {
    const calls: Captured[] = [];
    const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => sseResponse(done()), calls) });
    await collect(connector.stream(request({ model, effort }), signal));
    assert.deepEqual(sentBody(calls)['reasoning'], { effort: expected }, model);
    assert.equal(JSON.stringify(sentBody(calls)).includes('prompt_cache_breakpoint'), expected === 'max', model);
  }
  for (const [expected, models] of [
    [true, ['gpt-5.1', 'gpt-5.2', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.5', 'gpt-5.6-terra', 'gpt-6-luna', 'gpt-6.1-terra']],
    [false, ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-5.5-pro', 'gpt-5', 'experimental']],
  ] as const) {
    for (const model of models) {
      const calls: Captured[] = [];
      const connector = createConnector('openai', { apiKey: key, openai: { reasoningEffort: 'none' }, fetch: fakeFetch(() => sseResponse(done()), calls) });
      await collect(connector.stream(request({ model }), signal));
      assert.deepEqual(sentBody(calls)['reasoning'], expected ? { effort: 'none' } : undefined, model);
    }
  }
  assert.throws(() => createOpenAiResponsesConnector({ apiKey: '' }), TypeError);
  assert.throws(() => createOpenAiResponsesConnector({ apiKey: key, reasoningEffort: 'loud' as never }), TypeError);
  assert.throws(() => createOpenAiResponsesConnector({ apiKey: key, baseUrl: 'https://other.example/?unsafe' }), TypeError);
});

test('the only reader-facing reasoning is a requested summary, while replay keeps the encrypted item and message phase in order', async () => {
  const thought = { type: 'reasoning', id: 'rs_123', encrypted_content: 'ciphertext', summary: [{ type: 'summary_text', text: 'Short' }] };
  const msg = { ...message, phase: 'commentary' };
  const stream = [
    frame('response.created', { response: { status: 'in_progress' } }),
    frame('response.output_item.added', { output_index: 0, item: { type: 'reasoning', id: thought.id } }),
    frame('response.reasoning_text.delta', { delta: 'private' }),
    frame('response.reasoning_summary_text.delta', { delta: 'Short' }),
    frame('response.output_item.done', { output_index: 0, item: { ...thought, content: 'private' } }),
    frame('response.output_item.added', { output_index: 1, item: { type: 'message', phase: msg.phase } }),
    frame('response.output_text.delta', { output_index: 1, content_index: 0, delta: 'Rea' }),
    frame('response.output_text.delta', { output_index: 1, content_index: 0, delta: 'dy.' }),
    frame('response.output_text.done', { output_index: 1, content_index: 0, text: 'Ready.' }),
    frame('response.output_item.done', { output_index: 1, item: msg }),
    frame('response.output_item.done', { output_index: 1, item: msg }),
    done([thought, msg]),
  ].join('');
  const events = await read(stream);
  assert.deepEqual(events, [
    { type: 'provider-block', block: thought },
    { type: 'provider-block', block: { type: 'message-phase', phase: 'commentary' } },
    { type: 'text-delta', text: 'Rea' }, { type: 'text-delta', text: 'dy.' },
    { type: 'usage', usage: { input: 4, output: 3 } }, { type: 'stop', reason: 'end' },
  ]);
  assert.deepEqual(await read(stream, { reasoning: 'summary' }), [{ type: 'reasoning-delta', text: 'Short' }, ...events]);
  const malformed = { ...thought, summary: [{ type: 'reasoning_text', text: 'private' }] };
  assert.deepEqual(await read(done([malformed, message])), await read(done()));
  assert.deepEqual(toOpenAiResponsesInput('', [{ role: 'user', parts: [{ type: 'provider', provider: 'openai', block: thought }] }]), []);
});

test('output with only terminal items or mixed deltas and complete content emits each part exactly once', async () => {
  const stream = 'event: response.output_text.done\ndata: {"text":"One","content_index":0}\n\n' +
    frame('response.output_text.delta', { content_index: 1, delta: 'Two' }) +
    done([{ type: 'message', content: ['One', 'Two', 'Three'].map(text => ({ type: 'output_text', text })) }, { ...message, phase: 'final_answer' }]);
  assert.deepEqual((await read(stream)).slice(0, -2), [
    { type: 'text-delta', text: 'One' }, { type: 'text-delta', text: 'Two' }, { type: 'text-delta', text: 'Three' },
    { type: 'provider-block', block: { type: 'message-phase', phase: 'final_answer' } }, { type: 'text-delta', text: 'Ready.' },
  ]);
  const repeated = frame('response.output_item.done', { item: message }) + frame('response.output_item.done', { item: message });
  assert.deepEqual(await read(repeated + done([message, message])), await read(done([message, message])));
});

test('usage counts replace earlier reports and cache writes and reads are disjoint from ordinary input', async () => {
  const usage = { input_tokens: 11, input_tokens_details: { cached_tokens: 4, cache_write_tokens: 3 }, output_tokens: 3, output_tokens_details: { reasoning_tokens: 2 } };
  const early = frame('response.in_progress', { response: { usage } });
  const stream = early + early + frame('response.completed', { response: { output: [message], usage } });
  assert.deepEqual(await read(stream), [
    { type: 'usage', usage: { input: 4, cacheRead: 4, cacheWrite: 3, output: 3 } },
    { type: 'text-delta', text: 'Ready.' }, { type: 'stop', reason: 'end' },
  ]);
  const final = (value: object) => frame('response.completed', { response: { output: [message], usage: value } });
  assert.deepEqual((await read(early + final({ ...usage, input_tokens: 2 }))).at(-2), {
    type: 'usage', usage: { input: 0, output: 3, cacheRead: 4, cacheWrite: 3 },
  });
  assert.deepEqual((await read(final({ input_tokens: 9 }))).at(-2), { type: 'usage', usage: { input: 9, output: 0, estimated: true } });
  assert.deepEqual((await read(early + frame('response.completed', { response: { output: [message] } }))).at(-2), { type: 'text-delta', text: 'Ready.' });
});

const call = { type: 'function_call', call_id: 'call_a', id: 'fc_a', name: 'plot', arguments: '{"value":1}' };

test('parallel tools use completed argument strings once and match results by call_id across rounds', async () => {
  const b = { ...call, id: 'fc_b', call_id: 'call_b', arguments: 'malformed' };
  const stream = [
    frame('response.output_item.added', { output_index: 0, item: { ...call, status: 'in_progress', arguments: '' } }),
    frame('response.output_item.added', { output_index: 1, item: { ...b, status: 'in_progress', arguments: '' } }),
    frame('response.function_call_arguments.delta', { output_index: 1, delta: 'mal' }),
    frame('response.function_call_arguments.delta', { output_index: 0, delta: '{"value":' }),
    frame('response.function_call_arguments.done', { output_index: 0, arguments: call.arguments }),
    frame('response.output_item.done', { output_index: 0, item: call }),
    frame('response.output_item.done', { output_index: 0, item: call }),
    done([call, b, { ...b, arguments: '', id: 'fc_c', call_id: 'call_c' }]),
  ].join('');
  const messages: LiveMessage[] = [{ role: 'assistant', parts: [{ type: 'tool-call', name: 'plot', id: 'call_a', input: {} }] }];
  assert.deepEqual(await read(stream, { messages }), [
    { type: 'tool-call', id: 'call_1', name: 'plot', input: { value: 1 } },
    { type: 'tool-call', id: 'call_b', name: 'plot', input: 'malformed' },
    { type: 'tool-call', id: 'call_c', name: 'plot', input: {} },
    { type: 'usage', usage: { input: 4, output: 3 } }, { type: 'stop', reason: 'tool-use' },
  ]);
  assert.deepEqual((await read(done([call])))[0], { type: 'tool-call', id: 'call_a', name: 'plot', input: { value: 1 } });
});

test('missing, malformed and partial calls cannot be run, even after text has streamed', async () => {
  const text = frame('response.output_text.delta', { output_index: 0, delta: 'One second' });
  for (const stream of [
    frame('response.output_item.added', { output_index: 1, item: call }) + done(),
    frame('response.function_call_arguments.delta', { output_index: 1, delta: '{}' }) + done(),
    frame('response.output_item.done', { item: call }),
    done([message, { ...call, status: 'incomplete' }]), done([message, { ...call, call_id: '' }]), done([message, { ...call, name: '' }]),
    done([message, { ...call, arguments: null }]), done([message, { ...call, call_id: 'a'.repeat(257) }]), done([message, { ...call, name: 'é'.repeat(33) }]),
    done([message, ...Array.from({ length: 65 }, (_, i) => ({ ...call, id: 'fc_' + i, call_id: 'call_' + i }))]),
  ]) {
    assert.equal((await failure(() => read(text + stream))).code, 'provider-stream');
  }
  const partial = frame('response.output_item.done', { item: { ...call, status: 'incomplete' } });
  const cut = partial + frame('response.incomplete', { response: { incomplete_details: { reason: 'max_output_tokens' } } });
  const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => sseResponse(cut)) });
  const received: LiveStreamEvent[] = [];
  const error = await failure(async () => {
    for await (const event of connector.stream(request(), signal)) received.push(event);
  });
  assert.equal(error.code, 'too-long');
  assert.deepEqual(received, [{ type: 'usage', usage: { input: 0, output: 0, estimated: true } }]);
});

test('a provider refusal carries no explanatory text, including from terminal content', async () => {
  for (const stream of [
    frame('response.refusal.delta', { delta: 'sensitive' }) + frame('response.refusal.done', { refusal: 'sensitive' }) + done([]),
    done([{ type: 'message', content: [{ type: 'refusal', refusal: 'sensitive' }] }]),
  ]) {
    assert.deepEqual(await read(stream), [{ type: 'usage', usage: { input: 4, output: 3 } }, { type: 'stop', reason: 'refusal' }]);
  }
});

test('incomplete and failed responses preserve usage and distinguish output limits, refusals and context length', async () => {
  const incomplete = (reason: string) => frame('response.incomplete', { response: { incomplete_details: { reason }, usage: { input_tokens: 91, output_tokens: 1 } } });
  for (const [wire, reason] of [
    ['max_output_tokens', 'max-tokens'], ['content_filter', 'refusal'], ['context_length_exceeded', 'context-full'], ['unknown', 'other'],
  ]) {
    assert.deepEqual(await read(incomplete(wire!)), [{ type: 'usage', usage: { input: 91, output: 1 } }, { type: 'stop', reason }]);
  }
  assert.equal((await failure(() => read(frame('response.output_item.done', { item: call }) + incomplete('unknown')))).code, 'provider-stream');
  const failed = frame('response.failed', { response: { error: { code: 'context_length_exceeded' } } });
  assert.deepEqual((await read(failed)).at(-1), { type: 'stop', reason: 'context-full' });
});

test('errors discard provider messages, invalid data and unfinished streams, and honor cancellation', async () => {
  const secret = 'private-provider-details';
  for (const [code, expected] of [
    ['rate_limit_exceeded', 'provider-rate-limit'], ['insufficient_quota', 'provider-rate-limit'],
    ['server_error', 'provider-unavailable'], ['server_overloaded', 'provider-unavailable'],
    ['invalid_api_key', 'provider-auth'], ['authentication_error', 'provider-auth'],
    ['invalid_request_error', 'provider-rejected'], ['context_length_exceeded', 'context-full'], ['unknown', 'provider-stream'],
  ] as const) {
    const error = { code, message: secret };
    for (const stream of [frame('error', error), frame('error', { error }), ...(code === 'context_length_exceeded' ? [] : [frame('response.failed', { response: { error } })])]) {
      const bad = await failure(() => read(stream));
      assert.equal(bad.code, expected);
      assert.equal(String(bad).includes(secret), false);
    }
  }
  for (const stream of [
    'data: {private\n\n', 'data: 23\n\n', 'data: {}\n\n', frame('response.output_item.done', { item: null }),
    frame('response.completed', {}), frame('response.completed', { response: { output: 4 } }),
    frame('response.completed', { response: { status: 'failed' } }), frame('response.completed', { response: { error: {} } }),
    frame('response.output_text.delta', { delta: 'a', output_index: -2 }), frame('response.output_text.delta', { delta: {} }),
  ]) assert.equal((await failure(() => read(stream + done()))).code, 'provider-stream');
  assert.equal((await failure(() => read(done(), {}, AbortSignal.abort()))).code, 'aborted');
});

test('Responses reduces HTTP errors to safe statuses, including bounded context errors, with no silent retry', async () => {
  for (const [status, wire, expected] of [
    [400, JSON.stringify({ error: { code: 'context_length_exceeded' } }), 'context-full'],
    [400, '{}', 'provider-rejected'], [400, 'bad', 'provider-rejected'], [400, 'x'.repeat(16_385), 'provider-rejected'],
    [401, 'private', 'provider-auth'], [429, 'private', 'provider-rate-limit'], [503, 'private', 'provider-unavailable'],
  ] as const) {
    const calls: Captured[] = [];
    const connector = createConnector('openai', { apiKey: key, fetch: fakeFetch(() => new Response(wire, { status }), calls) });
    const error = await failure(() => collect(connector.stream(request(), signal)));
    assert.equal(error.code, expected);
    assert.equal(error.status, status);
    assert.doesNotMatch(error.message, /fixture-responses|private/u);
    assert.equal(calls.length, 1);
  }
});

test('native fetch is resolved when a request starts and tool order is stable for equal names', async t => {
  const prior = globalThis.fetch;
  t.after(() => { globalThis.fetch = prior; });
  const calls: Captured[] = [];
  const connector = createOpenAiResponsesConnector({ apiKey: key });
  globalThis.fetch = fakeFetch(() => sseResponse(done()), calls);
  const tool = { name: 'plot', description: 'First', inputSchema: { type: 'object', properties: {} } } as const;
  await collect(connector.stream(request({ tools: [tool, { ...tool, description: 'Second' }] }), signal));
  const tools = sentBody(calls)['tools'];
  assert.ok(Array.isArray(tools));
  assert.deepEqual(tools.map(item => (item as { description: string }).description), ['First', 'Second']);
});

test('missing error details stay generic and unrelated output cannot become assistant content', async () => {
  for (const stream of [frame('error', {}), frame('response.failed', { response: {} })]) {
    assert.equal((await failure(() => read(stream))).code, 'provider-stream');
  }
  assert.deepEqual((await read(frame('response.incomplete', { response: {} }))).at(-1), { type: 'stop', reason: 'other' });
  assert.deepEqual(await read(done([{ type: 'message', content: [null, { type: 'image' }, ...message.content] }])), await read(done()));
});

test('per-reply item, message-part and tool argument limits also apply to individually small events', async () => {
  const fragment = 'x'.repeat(2_097_153);
  for (const stream of [
    done(Array.from({ length: 1025 }, () => ({ type: 'unknown' }))),
    done([{ type: 'message', content: Array.from({ length: 4097 }, () => ({ type: 'output_text', text: 'a' })) }]),
    frame('response.function_call_arguments.delta', { delta: fragment }).repeat(2) + done([call]),
    ['first', 'second'].map(id => frame('response.output_item.done', { item: { ...call, id, call_id: 'call_' + id, arguments: fragment } })).join('') + done([]),
  ]) {
    const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => new Response(stream)) });
    assert.equal((await failure(() => collect(connector.stream(request(), signal)))).code, 'provider-stream');
  }
});

function runTurn(stream: string) {
  const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => sseResponse(stream)) });
  return runAgentTurn({ connector, model: 'gpt-6.2-sol', history: [], prompt: 'Hello', tools: [], system: 'Be clear.', signal, onEvent() {} });
}

test('an output limit keeps text from the final snapshot without repeating a streamed prefix', async () => {
  const end = frame('response.incomplete', {
    response: { incomplete_details: { reason: 'max_output_tokens' }, output: [{ ...message, status: 'incomplete' }] },
  });
  for (const prefix of ['', frame('response.output_text.delta', { output_index: 0, delta: 'Re' })]) {
    const result = await runTurn(prefix + end);
    assert.equal(result.stopReason, 'max-tokens');
    assert.deepEqual(result.history.at(-1), { role: 'assistant', parts: [{ type: 'text', text: 'Ready.' }] });
  }
});

test('a provider failure preserves known usage while a cut tool after visible commentary cannot succeed', async () => {
  const usage = { input_tokens: 19, output_tokens: 4, input_tokens_details: { cached_tokens: 8, cache_write_tokens: 1 } };
  const error = await runTurn(frame('response.failed', { response: { error: { code: 'server_error' }, usage } }));
  assert.equal(error.error, 'provider-unavailable');
  assert.deepEqual(error.usage, { input: 10, output: 4, cacheRead: 8, cacheWrite: 1, estimated: true });
  const result = await runTurn(frame('response.output_text.delta', { delta: 'Checking' }) +
    frame('response.output_item.added', { output_index: 1, item: call }) +
    frame('response.incomplete', { response: { usage, incomplete_details: { reason: 'max_output_tokens' } } }));
  assert.equal(result.error, 'too-long');
  assert.deepEqual(result.history, []);
  assert.equal(result.usage.input, 10);
  const paused = await runTurn(frame('response.output_text.delta', { delta: 'Checking' }) +
    frame('response.function_call_arguments.delta', { output_index: 1, delta: '{' }) +
    frame('response.incomplete', { response: { usage, incomplete_details: { reason: 'turn_detected' } } }));
  assert.equal(paused.error, 'provider-stream');
  assert.deepEqual(paused.history, []);
});

test('a gateway may omit indexes without causing a function call to run twice', async () => {
  const stream = frame('response.output_text.delta', { delta: 'Ready.' }) +
    frame('response.output_item.done', { item: call }) + done([message, call]);
  const events = await read(stream);
  assert.deepEqual(events.filter(e => e.type === 'tool-call'), [{ type: 'tool-call', id: 'call_a', name: 'plot', input: { value: 1 } }]);
  assert.deepEqual(events.filter(e => e.type === 'text-delta'), [{ type: 'text-delta', text: 'Ready.' }]);
});

test('a partial text prefix is completed and a late message phase is applied to that text on replay', async () => {
  const msg = { ...message, phase: 'final_answer' };
  const result = await runTurn(frame('response.output_text.delta', { delta: 'Re' }) +
    frame('response.output_item.done', { item: msg }) + done([msg]));
  assert.equal(result.ok, true);
  assert.deepEqual(toOpenAiResponsesInput('', result.history).at(-1), { role: 'assistant', phase: 'final_answer', content: 'Ready.' });
  const bad = await failure(() => read(frame('response.output_text.delta', { delta: 'Wrong' }) + done()));
  assert.equal(bad.code, 'provider-stream');
});

test('a terminal reasoning envelope missing from an earlier item stays before its assistant message', async () => {
  const item = { type: 'reasoning', id: 'rs_late', summary: [] };
  const full = { ...item, encrypted_content: 'late' };
  const result = await runTurn(frame('response.output_item.done', { item, output_index: 0 }) +
    frame('response.output_text.delta', { output_index: 1, delta: 'Ready.' }) + done([full, message]));
  assert.deepEqual(toOpenAiResponsesInput('', result.history).slice(1), [full, { role: 'assistant', content: 'Ready.' }]);
});

test('repeated unindexed function items are emitted once per output id', async () => {
  const second = { ...call, id: 'fc_second', call_id: 'call_b' };
  const events = await read(frame('response.output_item.done', { item: call }).repeat(2) +
    frame('response.output_item.done', { item: second }) + done([call, second]));
  assert.deepEqual(events.filter(e => e.type === 'tool-call').map(event => event.id), ['call_a', 'call_b']);
  assert.equal((await failure(() => read(done([{ ...call, id: 'x'.repeat(257) }])))).code, 'provider-stream');
});

test('limits also hold for a long series of small parts, pending calls and a terminal-only interrupted tool', async () => {
  const opening = frame('response.output_text.delta', { delta: 'Checking' });
  const result = await runTurn(opening + frame('response.incomplete', {
    response: { incomplete_details: { reason: 'max_output_tokens' }, output: [message, { ...call, status: 'incomplete' }] },
  }));
  assert.equal(result.error, 'too-long');
  const pending = Array.from({ length: 65 }, (_, output_index) =>
    frame('response.output_item.added', { output_index, item: { ...call, id: 'fc_' + output_index, call_id: 'call_' + output_index } })).join('');
  const repeated = frame('response.output_text.delta', { delta: 'x'.repeat(2_097_153) }).repeat(2);
  const terminal = frame('response.completed', { response: { status: 'completed' } });
  for (const stream of [pending + done(), repeated + terminal]) {
    const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => new Response(stream)) });
    assert.equal((await failure(() => collect(connector.stream(request(), signal)))).code, 'provider-stream');
  }
  assert.equal((await failure(() => read(opening + frame('response.function_call_arguments.delta', { output_index: 1, delta: '{' }) + terminal))).code, 'provider-stream');
  const thought = { type: 'reasoning', id: 'rs_terminal', summary: [], encrypted_content: 'opaque' };
  const events = await read(done([thought, message]));
  assert.deepEqual(events[0], { type: 'provider-block', block: thought });
});

interface ResponseCase {
  name: string;
  stream?: { $event?: string; $repeat?: number; $bytes?: number; [key: string]: unknown }[];
  history?: LivePart[];
  error?: string;
  stop?: string;
  text?: string;
  calls?: string[];
  usage?: { input: number; output: number };
  replay?: object[];
}

const parity = new URL('../../test/fixtures/openai-responses-parity.json', import.meta.url);
for (const example of JSON.parse(readFileSync(parity, 'utf8')) as ResponseCase[]) {
  test('Responses parity: ' + example.name, async () => {
    const parts: LivePart[] = [];
    if (example.history) {
      parts.push(...example.history);
    } else {
      assert.ok(example.stream);
      const body = example.stream.map(({ $event, $repeat = 1, $bytes, ...data }) => {
        if ($bytes !== undefined) data['delta'] = 'x'.repeat($bytes);
        const header = $event ? 'event: ' + $event + '\n' : '';
        return (header + 'data: ' + JSON.stringify(data) + '\n\n').repeat($repeat);
      }).join('');
      const connector = createOpenAiResponsesConnector({ apiKey: key, fetch: fakeFetch(() => new Response(body)) });
      const events: LiveStreamEvent[] = [];
      const receive = async () => {
        for await (const event of connector.stream(request(), signal)) events.push(event);
      };
      if (example.error) assert.equal((await failure(receive)).code, example.error);
      else await receive();
      if (example.stop !== undefined) assert.deepEqual(events.at(-1), { type: 'stop', reason: example.stop });
      if (example.text !== undefined) assert.equal(events.filter(e => e.type === 'text-delta').map(e => e.text).join(''), example.text);
      if (example.calls) assert.deepEqual(events.filter(e => e.type === 'tool-call').map(e => e.id), example.calls);
      if (example.usage) assert.deepEqual(events.filter(e => e.type === 'usage').at(-1)?.usage, example.usage);
      for (const event of events) {
        if (event.type === 'text-delta') parts.push({ type: 'text', text: event.text });
        if (event.type === 'provider-block') parts.push({ type: 'provider', provider: 'openai', block: event.block });
        if (event.type === 'tool-call') parts.push(event);
      }
    }
    if (example.replay) assert.deepEqual(toOpenAiResponsesInput('', [{ role: 'assistant', parts }]), example.replay);
  });
}
