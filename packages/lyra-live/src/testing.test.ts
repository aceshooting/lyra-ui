import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveStreamEvent } from './connector.js';
import { createConnector, type LivePresetId } from './providers.js';
import { readNdjson } from './ndjson.js';
import {
  anthropicTextStream, anthropicToolStream, fakeProviderFetch, geminiTextStream, geminiToolStream,
  ndjsonBody, openAiResponsesTextStream, openAiResponsesToolStream, openAiTextStream, openAiToolStream,
} from './testing.js';
import type { LiveWireEvent } from './types.js';

const request = { model: 'model-a', system: 'S', messages: [{ role: 'user' as const, parts: [{ type: 'text' as const, text: 'Hi' }] }], tools: [], maxTokens: 100 };

async function run(preset: LivePresetId, body: string, api?: 'chat-completions'): Promise<LiveStreamEvent[]> {
  const fetchFake = fakeProviderFetch({ '': body });
  const connector = createConnector(preset, { apiKey: 'test-key-not-real', anthropicVersion: 'version-fixture', fetch: fetchFake, openai: { api } });
  const events: LiveStreamEvent[] = [];
  for await (const event of connector.stream(request, new AbortController().signal)) events.push(event);
  assert.equal(fetchFake.requests.length, 1);
  return events;
}

const text = (events: LiveStreamEvent[]) => events.filter(e => e.type === 'text-delta').map(e => e.text).join('');
const calls = (events: LiveStreamEvent[]) => events.filter(e => e.type === 'tool-call').map(e => ({ name: e.name, input: e.input }));
const stop = (events: LiveStreamEvent[]) => events.find(e => e.type === 'stop');
const ARGS = { city: 'Beirut', days: 3 };

const cases: [LivePresetId, (t: string) => string, (n: string, a: unknown) => string, 'chat-completions'?][] = [
  ['openai', openAiTextStream, openAiToolStream, 'chat-completions'],
  ['openai', openAiResponsesTextStream, openAiResponsesToolStream],
  ['anthropic', anthropicTextStream, anthropicToolStream],
  ['gemini', geminiTextStream, geminiToolStream],
];

for (const [preset, textStream, toolStream, api] of cases) {
  test(`${api ?? preset} builders parse through the real connector`, async () => {
    const said = await run(preset, textStream('Hello, world.'), api);
    assert.equal(text(said), 'Hello, world.');
    assert.deepEqual(stop(said), { type: 'stop', reason: 'end' });
    const called = await run(preset, toolStream('get_weather', ARGS), api);
    assert.deepEqual(calls(called), [{ name: 'get_weather', input: ARGS }]);
    assert.deepEqual(stop(called), { type: 'stop', reason: 'tool-use' });
  });
}

test('fakeProviderFetch routes by longest prefix, records requests and 404s the rest', async () => {
  const fetchFake = fakeProviderFetch({ 'https://a.test/': 'data: short\n\n', 'https://a.test/v1/': (r) => `data: ${r.init.method}\n\n` });
  assert.equal(await (await fetchFake('https://a.test/v1/x', { method: 'POST' })).text(), 'data: POST\n\n');
  assert.equal(await (await fetchFake('https://a.test/other')).text(), 'data: short\n\n');
  assert.equal((await fetchFake('https://b.test/')).status, 404);
  assert.deepEqual(fetchFake.requests.map(r => r.url), ['https://a.test/v1/x', 'https://a.test/other', 'https://b.test/']);
});

test('ndjsonBody round-trips through readNdjson', async () => {
  const events: LiveWireEvent[] = [{ type: 'start', conversationId: 'c1' }, { type: 'text', text: 'line\nbreak' }];
  const body = ndjsonBody(events);
  assert.equal(body.split('\n').length, events.length + 1);
  const seen: unknown[] = [];
  for await (const event of readNdjson(new Response(body).body as ReadableStream<Uint8Array>)) seen.push(event);
  assert.deepEqual(seen, events);
});
