import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, failure, fakeFetch, fixture, header, headerNames, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import type { LiveStreamEvent, LiveToolSpec } from './connector.js';
import { createGeminiConnector, type GeminiConnectorOptions } from './gemini.js';

const KEY = 'gm-fixture-key-0003';
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

function connector(respond: (call: number) => Response | Promise<Response>, captured: Captured[] = [], extra: Partial<GeminiConnectorOptions> = {}) {
  return createGeminiConnector({ apiKey: KEY, fetch: fakeFetch(respond, captured), ...extra });
}

function stream(body: string, captured: Captured[] = [], extra = request()): Promise<LiveStreamEvent[]> {
  return collect(connector(() => sseResponse(body), captured).stream(extra, new AbortController().signal));
}

const sigText = { type: 'text-signature', thoughtSignature: 'dGV4dC1zaWc=' };
const sigCall = { type: 'function-call', callId: 'call_0', thoughtSignature: 'Y2FsbC1zaWc=' };
const idCall = { type: 'function-call', callId: 'fc-2', providerId: true };

test('text streams and usageMetadata emits as counts arrive with the last one final', async () => {
  assert.deepEqual(await stream(fixture('gemini-native-text')), [
    { type: 'text-delta', text: 'Hello' },
    { type: 'usage', usage: { input: 12, output: 0 } },
    { type: 'text-delta', text: ', world.' },
    { type: 'usage', usage: { input: 12, output: 5 } },
    { type: 'stop', reason: 'end' },
  ]);
});

test('function calls keep their ids and thought signatures as provider blocks; thoughts never become text', async () => {
  assert.deepEqual(await stream(fixture('gemini-native-tool')), [
    { type: 'text-delta', text: 'Checking ' },
    { type: 'usage', usage: { input: 200, output: 0 } },
    { type: 'text-delta', text: 'both cities.' },
    { type: 'provider-block', block: sigCall },
    { type: 'tool-call', id: 'call_0', name: 'get_weather', input: { city: 'Beirut' } },
    { type: 'provider-block', block: idCall },
    { type: 'tool-call', id: 'fc-2', name: 'get_weather', input: { city: 'Tripoli', days: 2 } },
    { type: 'usage', usage: { input: 50, output: 55, cacheRead: 150 } },
    { type: 'provider-block', block: sigText },
    { type: 'stop', reason: 'tool-use' },
  ]);
});

test('a call without an id is numbered on from the calls of earlier rounds', async () => {
  const earlier = request({ messages: [
    { role: 'user', parts: [{ type: 'text', text: 'Weather?' }] },
    { role: 'assistant', parts: [{ type: 'tool-call', id: 'call_0', name: 'get_weather', input: {} }] },
    { role: 'tool', parts: [{ type: 'tool-result', id: 'call_0', name: 'get_weather', output: 'ok' }] },
  ] });
  const ids = (await stream(fixture('gemini-native-tool'), [], earlier)).flatMap(event => (event.type === 'tool-call' ? [event.id] : []));
  assert.deepEqual(ids, ['call_1', 'fc-2']);
});

test('providerIds pass through newCallIds to avoid same-round and cross-round collisions and cut streams keep early usage', async () => {
  const sameRound = 'data: {"candidates":[{"content":{"parts":[{"functionCall":{"id":"call_0","name":"a","args":{}}},{"functionCall":{"name":"b","args":{}}},{"functionCall":{"id":"call_0","name":"c","args":{}}}],"role":"model"},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":50,"candidatesTokenCount":10}}\n\n';
  const out = await stream(sameRound);
  const calls = out.filter(e => e.type === 'tool-call');
  assert.deepEqual(calls.map(c => c.id), ['call_0', 'call_1', 'call_2']);
  // Only the kept original providerId marks providerId: true; renamed collision call_2 does not.
  const blocks = out.filter(e => e.type === 'provider-block').map(e => e.block);
  assert.deepEqual(blocks, [{ type: 'function-call', callId: 'call_0', providerId: true }]);

  // A stream cut after chunk 1 already emitted promptTokenCount usage.
  const cutBody = fixture('gemini-native-tool').split('\n\n')[0]! + '\n\n';
  const seen: LiveStreamEvent[] = [];
  const err = await failure(async () => {
    for await (const ev of connector(() => sseResponse(cutBody)).stream(request(), new AbortController().signal)) seen.push(ev);
  });
  assert.equal(err.code, 'provider-stream');
  assert.deepEqual(seen.filter(e => e.type === 'usage'), [{ type: 'usage', usage: { input: 200, output: 0 } }]);
});

test('finish reasons and prompt blocks map onto the neutral set', async () => {
  const cases: Array<[string, string]> = [['MAX_TOKENS', 'max-tokens'], ['SAFETY', 'refusal'], ['PROHIBITED_CONTENT', 'refusal'], ['RECITATION', 'refusal'], ['MALFORMED_FUNCTION_CALL', 'other']];
  for (const [wire, neutral] of cases) {
    const out = await stream(fixture('gemini-native-text').replace('"STOP"', `"${wire}"`));
    assert.deepEqual(out.at(-1), { type: 'stop', reason: neutral });
  }
  const blocked = await stream('data: {"promptFeedback":{"blockReason":"SAFETY"},"usageMetadata":{"promptTokenCount":7,"totalTokenCount":7}}\n\n');
  assert.deepEqual(blocked, [{ type: 'usage', usage: { input: 7, output: 0 } }, { type: 'stop', reason: 'refusal' }]);
});

test('a stream that ends without a finish reason fails with provider-stream before any call is complete', async () => {
  const body = fixture('gemini-native-tool');
  const seen: LiveStreamEvent[] = [];
  const error = await failure(async () => {
    for await (const event of connector(() => sseResponse(body.slice(0, body.indexOf('"functionCall"')))).stream(request(), new AbortController().signal)) seen.push(event);
  });
  assert.equal(error.code, 'provider-stream');
  assert.equal(seen.some(event => event.type === 'tool-call' || event.type === 'stop'), false);
  const missing = await stream(fixture('gemini-native-text').replace('"finishReason":"STOP",', '')).catch((e: unknown) => e);
  assert.equal((missing as { code?: string }).code, 'provider-stream');
});

test('error chunks and HTTP failures map to codes without leaking the body or the key', async () => {
  const limited = await failure(() => stream('data: {"error":{"code":429,"message":"fixture-provider-body-detail","status":"RESOURCE_EXHAUSTED"}}\n\n'));
  assert.equal(limited.code, 'provider-rate-limit');
  assert.equal(limited.message.includes('fixture-provider-body-detail') || limited.message.includes(KEY), false);
  assert.equal((await failure(() => stream('data: {"error":{"code":500,"status":"INTERNAL"}}\n\n'))).code, 'provider-unavailable');
  const invalidKey = { error: { code: 400, message: 'fixture-provider-body-detail', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
  const auth = await failure(() => collect(connector(() => jsonResponse(invalidKey, 400)).stream(request(), new AbortController().signal)));
  assert.equal(auth.code, 'provider-auth');
  assert.equal(auth.status, 400);
  assert.equal(auth.message.includes('fixture-provider-body-detail'), false);
  const cases: Array<[number, string]> = [[400, 'provider-rejected'], [403, 'provider-auth'], [429, 'provider-rate-limit'], [503, 'provider-unavailable']];
  for (const [status, code] of cases) {
    const error = await failure(() => collect(connector(() => new Response('fixture-provider-body-detail', { status })).stream(request(), new AbortController().signal)));
    assert.equal(error.code, code);
  }
  const offline = await failure(() => collect(connector(() => Promise.reject(new TypeError(`fetch failed ${KEY}`))).stream(request(), new AbortController().signal)));
  assert.equal(offline.code, 'network');
  const controller = new AbortController();
  controller.abort();
  assert.equal((await failure(() => collect(connector(() => Promise.reject(new DOMException('aborted', 'AbortError'))).stream(request(), controller.signal)))).code, 'aborted');
});

test('the key travels only in x-goog-api-key, never in the URL; the body declares tools and thinking level', async () => {
  const captured: Captured[] = [];
  const tools: LiveToolSpec[] = [
    { name: 'zeta', description: 'Z', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'alpha', description: 'A', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
  ];
  await stream(fixture('gemini-native-text'), captured, request({ model: 'models/model-a', tools, effort: 'medium' }));
  assert.equal(captured[0]?.url, `${BASE}/models/model-a:streamGenerateContent?alt=sse`);
  assert.equal(captured[0]?.url.includes(KEY), false);
  assert.equal(captured[0]?.init.method, 'POST');
  assert.deepEqual(headerNames(captured), ['content-type', 'x-goog-api-key']);
  assert.equal(header(captured, 'x-goog-api-key'), KEY);
  const body = sentBody(captured);
  assert.deepEqual(body['systemInstruction'], { parts: [{ text: 'You build dashboards.' }] });
  assert.deepEqual(body['tools'], [{ functionDeclarations: [
    { name: 'alpha', description: 'A', parametersJsonSchema: { type: 'object', properties: { q: { type: 'string' } } } },
    { name: 'zeta', description: 'Z', parametersJsonSchema: { type: 'object', properties: {}, additionalProperties: false } },
  ] }]);
  assert.deepEqual(body['generationConfig'], { maxOutputTokens: 1000, thinkingConfig: { thinkingLevel: 'high' } });
  const low: Captured[] = [];
  await stream(fixture('gemini-native-text'), low, request({ effort: 'low', system: '' }));
  assert.deepEqual(sentBody(low)['generationConfig'], { maxOutputTokens: 1000, thinkingConfig: { thinkingLevel: 'low' } });
  assert.equal('systemInstruction' in sentBody(low) || 'tools' in sentBody(low), false);
  const custom: Captured[] = [];
  await collect(connector(() => sseResponse(fixture('gemini-native-text')), custom, { baseUrl: 'https://proxy.example/v1beta/' }).stream(request(), new AbortController().signal));
  assert.equal(custom[0]?.url, 'https://proxy.example/v1beta/models/model-a:streamGenerateContent?alt=sse');
  assert.deepEqual(sentBody(custom)['generationConfig'], { maxOutputTokens: 1000 });
});

test('neutral history maps to contents with signatures restored, function responses first, foreign blocks dropped', async () => {
  const captured: Captured[] = [];
  await stream(fixture('gemini-native-text'), captured, request({
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Weather?' }] },
      { role: 'assistant', parts: [
        { type: 'provider', provider: 'anthropic', block: { type: 'thinking', signature: 'c2ln' } },
        { type: 'text', text: 'Checking both cities.' },
        { type: 'provider', provider: 'gemini', block: sigCall },
        { type: 'tool-call', id: 'call_0', name: 'get_weather', input: { city: 'Beirut' } },
        { type: 'provider', provider: 'gemini', block: idCall },
        { type: 'tool-call', id: 'fc-2', name: 'get_weather', input: '{"city": "Tri' },
        { type: 'provider', provider: 'gemini', block: sigText },
      ] },
      { role: 'tool', parts: [
        { type: 'tool-result', id: 'call_0', name: 'get_weather', output: { temp: 21 } },
        { type: 'tool-result', id: 'fc-2', name: 'get_weather', output: 'bad input', isError: true },
      ] },
      { role: 'user', parts: [{ type: 'text', text: 'Thanks' }, { type: 'text', text: '' }] },
    ],
  }));
  assert.deepEqual(sentBody(captured)['contents'], [
    { role: 'user', parts: [{ text: 'Weather?' }] },
    { role: 'model', parts: [
      { text: 'Checking both cities.', thoughtSignature: 'dGV4dC1zaWc=' },
      { functionCall: { name: 'get_weather', args: { city: 'Beirut' } }, thoughtSignature: 'Y2FsbC1zaWc=' },
      { functionCall: { id: 'fc-2', name: 'get_weather', args: {} } },
    ] },
    { role: 'user', parts: [
      { functionResponse: { name: 'get_weather', response: { output: { temp: 21 } } } },
      { functionResponse: { id: 'fc-2', name: 'get_weather', response: { error: 'bad input' } } },
      { text: 'Thanks' },
    ] },
  ]);
});

test('listModels follows pages, keeps generateContent models and reports thinking efforts', async () => {
  const captured: Captured[] = [];
  const pages = [
    { models: [
      { name: 'models/model-a', displayName: 'Model A', supportedGenerationMethods: ['generateContent', 'countTokens'], thinking: true },
      { name: 'models/embed-a', displayName: 'Embed', supportedGenerationMethods: ['embedContent'] },
    ], nextPageToken: 'page two' },
    { models: [{ name: 'models/model-b', supportedGenerationMethods: ['generateContent'] }, { displayName: 'no name' }] },
  ];
  const models = await connector(call => jsonResponse(pages[call]), captured).listModels?.(new AbortController().signal);
  assert.equal(captured[0]?.url, `${BASE}/models?pageSize=1000`);
  assert.equal(captured[1]?.url, `${BASE}/models?pageSize=1000&pageToken=page%20two`);
  assert.equal(captured[0]?.init.method, 'GET');
  assert.deepEqual(headerNames(captured), ['content-type', 'x-goog-api-key']);
  assert.deepEqual(models, [{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }, { id: 'model-b', label: 'model-b' }]);
  const badKey = { error: { code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
  assert.equal((await failure(async () => connector(() => new Response(JSON.stringify(badKey), { status: 400 })).listModels?.(new AbortController().signal))).code, 'provider-auth');
  assert.equal((await failure(async () => connector(() => new Response('x', { status: 403 })).listModels?.(new AbortController().signal))).code, 'provider-auth');
});

test('the connector requires a key and names its provider', () => {
  assert.equal(connector(() => sseResponse('')).provider, 'gemini');
  assert.throws(() => createGeminiConnector({ apiKey: '' }), TypeError);
  assert.throws(() => createGeminiConnector({ apiKey: KEY, baseUrl: 'javascript:alert(1)' }), TypeError);
});
