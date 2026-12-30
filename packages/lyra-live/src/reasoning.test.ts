/** The `reasoning` setting from the provider request to the wire: off by default, shown while it streams, kept nowhere. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, textRound, toolRound } from '../test/fake-connector.js';
import { collect, failure, fakeFetch, fixture, header, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import { createAnthropicConnector, type AnthropicConnectorOptions } from './anthropic.js';
import { browserTransport } from './browser-transport.js';
import type { LiveModelRequest, LiveStreamEvent } from './connector.js';
import { createGeminiConnector } from './gemini.js';
import type { HistoryRecord } from './history.js';
import { runAgentTurn, type AgentTurnOptions } from './loop.js';
import { createOpenAiCompatibleConnector } from './openai-compatible.js';
import { createLiveChatHandler, type LiveHandlerOptions } from './server.js';
import { serverTransport } from './server-transport.js';
import { defineTool } from './tools.js';
import type { LiveReasoning, LiveWireEvent } from './types.js';

const TITLES_BETA = 'thinking-display-titles-2026-12-01';
const live = (): AbortSignal => new AbortController().signal;
const sse = (events: object[]): string => events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('');

/** An Anthropic reply with one thinking block per entry of `blocks`, each sent in the given pieces, then a text. */
const thoughtReply = (...blocks: string[][]): string => sse([
  { type: 'message_start', message: { usage: { input_tokens: 5, output_tokens: 0 } } },
  ...blocks.flatMap((pieces, index) => [
    { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '' } },
    ...pieces.map(thinking => ({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking } })),
    { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: `sig-${index}` } },
    { type: 'content_block_stop', index },
  ]),
  { type: 'content_block_start', index: blocks.length, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: blocks.length, delta: { type: 'text_delta', text: 'Paris.' } },
  { type: 'content_block_stop', index: blocks.length },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } },
  { type: 'message_stop' },
]);

const anthropic = (respond: (call: number) => Response | Promise<Response>, captured: Captured[] = [], opts: Partial<AnthropicConnectorOptions> = {}) =>
  createAnthropicConnector({ apiKey: 'sk-test', version: '2023-06-01', fetch: fakeFetch(respond, captured), ...opts });
const shown = (events: (LiveStreamEvent | LiveWireEvent)[]): string[] =>
  events.flatMap(event => (event.type === 'reasoning-delta' || event.type === 'reasoning' ? [event.text] : []));

test('Anthropic asks for the display the setting names and sends the beta flag with titles only', async () => {
  const rows: [Partial<LiveModelRequest>, unknown, string | undefined][] = [
    [{}, undefined, undefined],
    [{ effort: 'high' }, { type: 'adaptive', display: 'omitted' }, undefined],
    [{ effort: 'high', reasoning: 'summary' }, { type: 'adaptive', display: 'summarized' }, undefined],
    [{ reasoning: 'summary' }, { type: 'adaptive', display: 'summarized' }, undefined],
    [{ effort: 'high', reasoning: 'titles' }, { type: 'adaptive', display: 'titles' }, TITLES_BETA],
    [{ reasoning: 'titles' }, { type: 'adaptive', display: 'titles' }, TITLES_BETA],
  ];
  for (const [extra, thinking, beta] of rows) {
    const captured: Captured[] = [];
    await collect(anthropic(() => sseResponse(fixture('anthropic-text')), captured).stream(request(extra), live()));
    assert.deepEqual(sentBody(captured)['thinking'], thinking, JSON.stringify(extra));
    assert.equal(header(captured, 'anthropic-beta'), beta, JSON.stringify(extra));
  }
  const both: Captured[] = [];
  await collect(anthropic(() => sseResponse(fixture('anthropic-text')), both, { betas: ['beta-one'] }).stream(request({ reasoning: 'titles' }), live()));
  assert.equal(header(both, 'anthropic-beta'), `beta-one,${TITLES_BETA}`);
});

test('Anthropic thinking text streams in pieces, ends with a newline, and stays whole in the block that is sent back', async () => {
  const events = await collect(anthropic(() => sseResponse(thoughtReply(['Reading the question\n', '', 'Checking the map\n'], ['It asks ', 'for a city.'], ['']))).stream(request({ reasoning: 'titles' }), live()));
  assert.deepEqual(shown(events), ['Reading the question\n', 'Checking the map\n', 'It asks ', 'for a city.', '\n']);
  assert.deepEqual(events.filter(event => event.type === 'provider-block').map(event => event.block), [
    { type: 'thinking', thinking: 'Reading the question\nChecking the map\n', signature: 'sig-0' },
    { type: 'thinking', thinking: 'It asks for a city.', signature: 'sig-1' },
    { type: 'thinking', thinking: '', signature: 'sig-2' },
  ]);
});

test('a model that refuses titles is asked once more without them, and never again', async () => {
  const captured: Captured[] = [];
  const connector = anthropic(call => (call === 0 ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'))), captured);
  const first = await collect(connector.stream(request({ reasoning: 'titles' }), live()));
  assert.equal(first.at(-1)?.type, 'stop');
  await collect(connector.stream(request({ reasoning: 'titles' }), live()));
  assert.equal(captured.length, 3);
  // Another model of the same connector keeps its titles.
  await collect(connector.stream(request({ model: 'model-b', reasoning: 'titles' }), live()));
  assert.equal(header(captured, 'anthropic-beta', 3), TITLES_BETA);
  const plain: Captured[] = [];
  await collect(anthropic(() => sseResponse(fixture('anthropic-text')), plain).stream(request(), live()));
  for (const call of [1, 2]) {
    assert.deepEqual(sentBody(captured, call), sentBody(plain));
    assert.equal(header(captured, 'anthropic-beta', call), undefined);
  }
});

test('nothing but a refused titles request is repeated', async () => {
  const rows: [Partial<LiveModelRequest>, number, number][] = [
    [{ reasoning: 'summary' }, 400, 1],
    [{ effort: 'high' }, 400, 1],
    [{ reasoning: 'titles' }, 401, 1],
    [{ reasoning: 'titles' }, 429, 1],
    [{ reasoning: 'titles' }, 500, 1],
    // Refused for another reason: the repeat fails too, and the next turn asks for titles again.
    [{ reasoning: 'titles' }, 400, 2],
  ];
  for (const [extra, status, calls] of rows) {
    const captured: Captured[] = [];
    const connector = anthropic(() => jsonResponse({}, status), captured);
    assert.equal((await failure(() => collect(connector.stream(request(extra), live())))).status, status);
    assert.equal(captured.length, calls, `${JSON.stringify(extra)} ${status}`);
    await failure(() => collect(connector.stream(request(extra), live())));
    assert.equal(captured.length, calls * 2);
  }
});

test('a turn asks for refused titles once, even if the repeat loses its connection', async () => {
  const captured: Captured[] = [];
  const connector = anthropic(call => {
    if (call === 1) throw new TypeError('connection lost');
    return call === 0 ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'));
  }, captured);
  const { events, result } = await turn({ connector, reasoning: 'titles' }, []);
  assert.deepEqual(captured.map((_, call) => header(captured, 'anthropic-beta', call)), [TITLES_BETA, undefined, undefined]);
  assert.equal(result.ok, true);
  assert.equal(events.at(-1)?.type, 'done');
  assert.ok(events.some(event => event.type === 'text'));
  assert.deepEqual(shown(events), []);
});

test('Gemini sends its thoughts with summary only, and they are never reply text', async () => {
  const rows: [Partial<LiveModelRequest>, unknown][] = [
    [{}, undefined],
    [{ reasoning: 'titles' }, undefined],
    [{ reasoning: 'summary' }, { includeThoughts: true }],
    [{ effort: 'low', reasoning: 'summary' }, { thinkingLevel: 'low', includeThoughts: true }],
    [{ effort: 'low', reasoning: 'titles' }, { thinkingLevel: 'low' }],
  ];
  const reply = sse([
    { candidates: [{ content: { parts: [{ text: '**Finding the city**\n', thought: true }, { text: '', thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text: 'Paris.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } },
  ]);
  for (const [extra, thinkingConfig] of rows) {
    const captured: Captured[] = [];
    const connector = createGeminiConnector({ apiKey: 'k', fetch: fakeFetch(() => sseResponse(reply), captured) });
    const events = await collect(connector.stream(request(extra), live()));
    assert.deepEqual((sentBody(captured)['generationConfig'] as Record<string, unknown>)['thinkingConfig'], thinkingConfig, JSON.stringify(extra));
    assert.deepEqual(shown(events), extra.reasoning ? ['**Finding the city**\n'] : []);
    assert.deepEqual(events.filter(event => event.type === 'text-delta').map(event => event.text), ['Paris.']);
  }
});

test('an OpenAI-compatible provider is asked the same with every setting', async () => {
  const bodies = await Promise.all([undefined, 'titles', 'summary'].map(async reasoning => {
    const captured: Captured[] = [];
    const connector = createOpenAiCompatibleConnector({ provider: 'openai', apiKey: 'k', baseUrl: 'https://api.example/v1', fetch: fakeFetch(() => sseResponse(fixture('mistral-tool')), captured) });
    await collect(connector.stream(request(reasoning ? { reasoning: reasoning as 'titles' } : {}), live()));
    return sentBody(captured);
  }));
  assert.deepEqual(bodies[1], bodies[0]);
  assert.deepEqual(bodies[2], bodies[0]);
});

const thinking = (text: string): LiveStreamEvent => ({ type: 'reasoning-delta', text });

async function turn(extra: Partial<AgentTurnOptions>, rounds: LiveStreamEvent[][]) {
  const events: LiveWireEvent[] = [];
  const connector = fakeConnector(rounds);
  const result = await runAgentTurn({
    connector, model: 'model-a', system: 'S', history: [], prompt: 'Hi', signal: live(), onEvent: event => events.push(event),
    tools: [defineTool({ name: 'echo', description: 'Echo.', inputSchema: { type: 'object', properties: {} }, run: async () => 'ok' })], ...extra,
  });
  return { events, result, requests: connector.requests };
}

test('the loop passes reasoning on only when asked, and keeps none of it', async () => {
  const rounds = (): LiveStreamEvent[][] => [
    [thinking('Look it up\n'), thinking(''), ...toolRound([{ id: 'c1', name: 'echo', input: {} }])],
    [thinking('Write it down\n'), ...textRound('Done.')],
  ];
  const plain = await turn({}, rounds().map(round => round.filter(event => event.type !== 'reasoning-delta')));
  const timeless = (events: LiveWireEvent[]) => events.map(event => (event.type === 'tool' ? { ...event, ms: 0 } : event));
  for (const reasoning of [undefined, 'off', 'everything'] as (LiveReasoning | undefined)[]) {
    const quiet = await turn(reasoning ? { reasoning } : {}, rounds());
    assert.deepEqual(timeless(quiet.events), timeless(plain.events), String(reasoning));
    assert.deepEqual(quiet.requests, plain.requests, String(reasoning));
  }
  for (const reasoning of ['titles', 'summary'] as const) {
    const told = await turn({ reasoning }, rounds());
    assert.deepEqual(shown(told.events), ['Look it up\n', 'Write it down\n']);
    assert.deepEqual(told.events.map(event => event.type), ['reasoning', 'tool', 'status', 'tool', 'reasoning', 'text', 'done']);
    assert.deepEqual(told.requests.map(sent => sent.reasoning), [reasoning, reasoning]);
    assert.deepEqual(told.result.history, plain.result.history);
  }
});

test('a turn passes on at most 32,768 characters of reasoning', async () => {
  const { events, result } = await turn({ reasoning: 'summary' }, [
    [thinking('a'.repeat(32_760)), ...toolRound([{ id: 'c1', name: 'echo', input: {} }])],
    [thinking('b'.repeat(7) + '\u{1F600}'), thinking('c'), thinking('d'), ...textRound('Done.')],
  ]);
  assert.equal(result.ok, true);
  assert.deepEqual(shown(events).map(text => text.length), [32_760, 7, 1]);
});

function handler(extra: Partial<LiveHandlerOptions>, records: HistoryRecord[] = []) {
  return createLiveChatHandler({
    providers: { fake: { connector: fakeConnector([[thinking('Look it up\n'), ...textRound('Done.')]]), models: ['model-a'] } },
    catalog: liveDashboardCatalog, authorize: async () => true, sharedHistory: true,
    store: { append: async record => void records.push(record), list: async () => [], read: async () => records, export: async () => '', delete: async () => undefined },
    ...extra,
  });
}

test('the server sends reasoning to a transport that knows it, and stores none', async () => {
  for (const [reasoning, expected] of [[undefined, []], ['off', []], ['titles', ['Look it up\n']], ['summary', ['Look it up\n']]] as const) {
    const records: HistoryRecord[] = [];
    const handle = handler(reasoning ? { reasoning } : {}, records);
    const transport = serverTransport({ url: 'https://live.example', fetch: async (url, init) => handle(new Request(url as string, init)) });
    const events: LiveWireEvent[] = [];
    for await (const event of transport.send({ provider: 'fake', model: 'model-a', prompt: 'Hi', history: [], conversationId: 'conversation-1' }, live())) events.push(event);
    assert.deepEqual(shown(events), expected);
    assert.equal(events.at(-1)?.type, 'done');
    assert.equal(records.length, 1);
    assert.equal(JSON.stringify([records, events.at(-1)]).includes('Look it up'), false);
  }
});

test('the browser transport asks the provider and stores none', async () => {
  for (const [reasoning, display] of [[undefined, undefined], ['titles', 'titles'], ['summary', 'summarized']] as const) {
    const records: HistoryRecord[] = [];
    const captured: Captured[] = [];
    const keys = { get: () => 'sk-test', set: () => undefined, remembered: () => false, forget: () => undefined };
    const transport = browserTransport({
      presets: ['anthropic'], anthropicVersion: '2023-06-01', keys, catalog: liveDashboardCatalog, ...(reasoning ? { reasoning } : {}),
      fetch: fakeFetch(() => sseResponse(thoughtReply(['Look it up\n'])), captured),
      history: { append: async record => void records.push(record), list: async () => [], read: async () => [], export: async () => '', delete: async () => undefined },
    });
    const events: LiveWireEvent[] = [];
    for await (const event of transport.send({ provider: 'anthropic', model: 'model-a', prompt: 'Hi', history: [] }, live())) events.push(event);
    assert.equal((sentBody(captured)['thinking'] as { display?: string } | undefined)?.display, display);
    assert.deepEqual(shown(events), reasoning ? ['Look it up\n'] : []);
    assert.equal(records.length, 1);
    assert.equal(JSON.stringify(records).includes('Look it up'), false);
  }
});

test('the browser transport remembers a model that refused titles across turns until config reloads', async () => {
  let currentKey = 'sk-org-a';
  const captured: Captured[] = [];
  const keys = { get: () => currentKey, set: () => undefined, remembered: () => false, forget: () => undefined };
  const transport = browserTransport({
    presets: ['anthropic'], anthropicVersion: '2023-06-01', keys, catalog: liveDashboardCatalog, reasoning: 'titles',
    fetch: fakeFetch(call => {
      const url = captured[call]?.url ?? '';
      if (url.includes('/v1/models')) return jsonResponse({ data: [{ id: 'model-a', display_name: 'Model A' }] });
      const hasTitles = header(captured, 'anthropic-beta', call)?.includes(TITLES_BETA) ?? false;
      return hasTitles && currentKey === 'sk-org-a' ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'));
    }, captured),
  });
  const sendTurn = async () => {
    const events: LiveWireEvent[] = [];
    for await (const event of transport.send({ provider: 'anthropic', model: 'model-a', prompt: 'Hi', history: [] }, live())) events.push(event);
    assert.equal(events.at(-1)?.type, 'done');
  };
  await sendTurn();
  await sendTurn();
  assert.deepEqual(captured.map((_, call) => header(captured, 'anthropic-beta', call)), [TITLES_BETA, undefined, undefined]);
  // Switching to another org's key and reloading config tries titles again.
  currentKey = 'sk-org-b';
  await transport.config?.(live(), 'anthropic');
  captured.length = 0;
  await sendTurn();
  assert.equal(header(captured, 'anthropic-beta', 0), TITLES_BETA);
});

test('Anthropic remembers a 65th model that refuses titles by evicting the oldest', async () => {
  const captured: Captured[] = [];
  const connector = anthropic(call => {
    const hasTitles = header(captured, 'anthropic-beta', call)?.includes(TITLES_BETA) ?? false;
    return hasTitles ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'));
  }, captured);
  for (let i = 0; i < 64; i += 1) {
    await collect(connector.stream(request({ model: `model-${i}`, reasoning: 'titles' }), live()));
  }
  captured.length = 0;
  await collect(connector.stream(request({ model: 'model-64', reasoning: 'titles' }), live()));
  await collect(connector.stream(request({ model: 'model-64', reasoning: 'titles' }), live()));
  assert.deepEqual(captured.map((_, call) => header(captured, 'anthropic-beta', call)), [TITLES_BETA, undefined, undefined]);
});

test('Anthropic does not evict confirmed refusals or suppress parallel turns on an unrelated 400, and still remembers on plain transport failure', async () => {
  const captured: Captured[] = [];
  let releaseRetry!: () => void;
  let retryPaused!: () => void;
  const paused = new Promise<void>(resolve => { retryPaused = resolve; });
  const resumeRetry = new Promise<void>(resolve => { releaseRetry = resolve; });
  const connector = anthropic(async call => {
    const body = sentBody(captured, call);
    const model = String(body['model']);
    const hasTitles = header(captured, 'anthropic-beta', call)?.includes(TITLES_BETA) ?? false;
    if (model === 'unrelated-400') return jsonResponse({}, 400);
    if (model === 'parallel-ok') {
      if (hasTitles && call === 0) return jsonResponse({}, 400);
      if (!hasTitles) {
        retryPaused();
        await resumeRetry;
        return jsonResponse({}, 400);
      }
      return sseResponse(fixture('anthropic-text'));
    }
    if (model === 'shaky') {
      if (hasTitles) return jsonResponse({}, 400);
      if (call === 1) throw new TypeError('offline');
      return sseResponse(fixture('anthropic-text'));
    }
    return hasTitles ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'));
  }, captured);

  // Parallel call during an unrelated 400 retry still asks for titles.
  const firstTurn = collect(connector.stream(request({ model: 'parallel-ok', reasoning: 'titles' }), live())).catch(error => error);
  await paused;
  await collect(connector.stream(request({ model: 'parallel-ok', reasoning: 'titles' }), live()));
  releaseRetry();
  const failed = await firstTurn;
  assert.equal((failed as { status?: number })?.status, 400);
  assert.equal(header(captured, 'anthropic-beta', 2), TITLES_BETA);

  // Plain transport failure after a 400 still remembers so the next retry skips titles.
  captured.length = 0;
  await assert.rejects(() => collect(connector.stream(request({ model: 'shaky', reasoning: 'titles' }), live())));
  await collect(connector.stream(request({ model: 'shaky', reasoning: 'titles' }), live()));
  assert.deepEqual(captured.map((_, call) => header(captured, 'anthropic-beta', call)), [TITLES_BETA, undefined, undefined]);

  // Filling the cache to 64 and hitting an unrelated 400 on a new model must not evict model-0.
  const fullCaptured: Captured[] = [];
  const full = anthropic(call => {
    const model = String(sentBody(fullCaptured, call)['model']);
    const hasTitles = header(fullCaptured, 'anthropic-beta', call)?.includes(TITLES_BETA) ?? false;
    if (model === 'unrelated-65') return jsonResponse({}, 400);
    return hasTitles ? jsonResponse({}, 400) : sseResponse(fixture('anthropic-text'));
  }, fullCaptured);
  for (let i = 0; i < 64; i += 1) {
    await collect(full.stream(request({ model: `model-${i}`, reasoning: 'titles' }), live()));
  }
  fullCaptured.length = 0;
  await assert.rejects(() => collect(full.stream(request({ model: 'unrelated-65', reasoning: 'titles' }), live())));
  fullCaptured.length = 0;
  await collect(full.stream(request({ model: 'model-0', reasoning: 'titles' }), live()));
  assert.deepEqual(fullCaptured.map((_, call) => header(fullCaptured, 'anthropic-beta', call)), [undefined]);
});

test('two turns refused titles at the same time both answer, and the next one asks without titles', async () => {
  const captured: Captured[] = [];
  let bothAsked!: () => void;
  const asked = new Promise<void>(resolve => { bothAsked = resolve; });
  const connector = anthropic(async call => {
    if (!header(captured, 'anthropic-beta', call)) return sseResponse(fixture('anthropic-text'));
    if (call === 1) bothAsked();
    await asked;
    return jsonResponse({}, 400);
  }, captured);
  const turn = () => collect(connector.stream(request({ reasoning: 'titles' }), live()));
  const replies = await Promise.all([turn(), turn()]);
  for (const events of replies) assert.deepEqual(events.at(-1), { type: 'stop', reason: 'end' });
  assert.deepEqual(await turn(), replies[0]);
  assert.deepEqual(captured.map((_, call) => header(captured, 'anthropic-beta', call)), [TITLES_BETA, TITLES_BETA, undefined, undefined, undefined]);
});

test('Anthropic reasoning over the size limit ends the reply as a failure', async () => {
  const connector = anthropic(() => sseResponse(thoughtReply(Array.from({ length: 5 }, () => 'a'.repeat(900_000)))));
  const shownFirst: string[] = [];
  const error = await failure(async () => {
    for await (const event of connector.stream(request({ reasoning: 'summary' }), live())) if (event.type === 'reasoning-delta') shownFirst.push(event.text);
  });
  assert.equal(error.code, 'provider-stream');
  assert.deepEqual(shownFirst.map(text => text.length), [900_000, 900_000, 900_000, 900_000]);
});

test('browser transport captures the refused-title slot alongside the key before async config reset', async () => {
  let currentKey = 'sk-org-a';
  const captured: Captured[] = [];
  const keys = { get: () => currentKey, set: () => undefined, remembered: () => false, forget: () => undefined };
  let releaseFirstFetch!: () => void;
  let firstFetchStarted!: () => void;
  const started = new Promise<void>(resolve => { firstFetchStarted = resolve; });
  const resumeFirst = new Promise<void>(resolve => { releaseFirstFetch = resolve; });
  const transport = browserTransport({
    presets: ['anthropic'], anthropicVersion: '2023-06-01', keys, catalog: liveDashboardCatalog, reasoning: 'titles',
    fetch: fakeFetch(async call => {
      const url = captured[call]?.url ?? '';
      if (url.includes('/v1/models')) return jsonResponse({ data: [{ id: 'model-a', display_name: 'Model A' }] });
      const key = header(captured, 'x-api-key', call);
      const hasTitles = header(captured, 'anthropic-beta', call)?.includes(TITLES_BETA) ?? false;
      if (key === 'sk-org-a') {
        if (hasTitles) {
          firstFetchStarted();
          await resumeFirst;
          return jsonResponse({}, 400);
        }
        return sseResponse(fixture('anthropic-text'));
      }
      return sseResponse(fixture('anthropic-text'));
    }, captured),
  });
  const sendTurn = async () => {
    const events: LiveWireEvent[] = [];
    for await (const event of transport.send({ provider: 'anthropic', model: 'model-a', prompt: 'Hi', history: [] }, live())) events.push(event);
    return events;
  };
  const turnA = sendTurn();
  await started;
  // Switching keys and calling config() while turn A is in flight must not let turn A suppress titles for turn B.
  currentKey = 'sk-org-b';
  await transport.config?.(live(), 'anthropic');
  releaseFirstFetch();
  await turnA;
  captured.length = 0;
  await sendTurn();
  assert.equal(header(captured, 'anthropic-beta', 0), TITLES_BETA);
});

test('the server transport drops a reasoning event without text', async () => {
  const lines = [{ type: 'reasoning' }, { type: 'reasoning', text: 4 }, { type: 'reasoning', text: 'Look it up\n' }, { type: 'error', code: 'failed' }];
  const transport = serverTransport({ url: 'https://live.example', fetch: async url => (String(url).endsWith('/chat') ? new Response(lines.map(line => `${JSON.stringify(line)}\n`).join('')) : new Response(null, { status: 500 })) });
  const events: LiveWireEvent[] = [];
  for await (const event of transport.send({ provider: 'fake', model: 'model-a', prompt: 'Hi', history: [] }, live())) events.push(event);
  assert.deepEqual(events, [{ type: 'reasoning', text: 'Look it up\n' }, { type: 'error', code: 'failed' }]);
});
