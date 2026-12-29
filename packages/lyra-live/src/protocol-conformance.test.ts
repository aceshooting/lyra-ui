/**
 * Replays every `lyra-live/1` conformance transcript in `protocol/fixtures/` against
 * `createLiveChatHandler`, the reference implementation, configured as each fixture's `server`
 * says (stateless or stateful, server- or client-side dashboard validation). Steps run in order;
 * a step with `afterEvent` is sent while the named stream is still open, once that event arrived.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, type FakeRound } from '../test/fake-connector.js';
import { LiveProviderError, type LiveModelInfo, type LiveStreamEvent } from './connector.js';
import type { ConversationStore, HistoryRecord, HistorySummary } from './history.js';
import { readNdjson } from './ndjson.js';
import { createLiveChatHandler, type LiveServerProvider, type LiveTranscript, type LiveTranscriptStore } from './server.js';
import { defineTool, LiveToolError, type JsonSchema, type LiveTool } from './tools.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveReasoning } from './types.js';

const FIXTURES = fileURLToPath(new URL('../../protocol/fixtures/', import.meta.url));
const ORIGIN = 'https://conformance.example';

interface FixtureTool { name: string; description: string; inputSchema: JsonSchema; output?: JsonValue; error?: string }
interface FixtureRequest {
  method: string; path: string; headers?: Record<string, string>; body?: JsonValue; rawBody?: string;
  generate?: { pointer: string; repeat: JsonValue; count: number };
}
interface FixtureStep {
  id: string; anonymous?: boolean; request: FixtureRequest; afterEvent?: { step: string; index: number };
  response: { status: number; headers?: Record<string, string>; body?: JsonValue; events?: string };
}
interface Fixture {
  description: string;
  server: {
    stateful: boolean; dashboardValidation: 'server' | 'client'; history?: boolean; surfaceId?: string; reasoning?: LiveReasoning;
    providers: { id: string; label: string; models: LiveModelInfo[]; efforts?: LiveEffort[]; defaultModel?: string; defaultEffort?: LiveEffort; dataLeavesHost: boolean }[];
    tools: (FixtureTool | string)[]; auth: { header: string; value: string }; allowedOrigins?: string[]; store?: HistoryRecord[];
    limits?: Record<string, number>;
  };
  model: (LiveStreamEvent | { type: 'fail'; code: LiveErrorCode })[][];
  volatile: string[];
  steps: FixtureStep[];
  same?: [string, string][];
}

function memoryTranscripts(): LiveTranscriptStore {
  const conversations = new Map<string, LiveTranscript>();
  return {
    async load(conversationId) {
      return structuredClone(conversations.get(conversationId));
    },
    async save(conversationId, transcript) {
      conversations.set(conversationId, structuredClone(transcript));
    },
  };
}

/** An in-memory store with the summary rules the protocol states: one entry per conversation, most recently stored first. */
function fixtureStore(seed: HistoryRecord[]): ConversationStore {
  let records = structuredClone(seed);
  return {
    async append(record) {
      records.push(structuredClone(record));
    },
    async list(query) {
      const byConversation = new Map<string, HistoryRecord[]>();
      for (const record of records) {
        const turns = byConversation.get(record.conversationId) ?? [];
        // Re-inserting keeps the map in the order the conversations were last stored to.
        byConversation.delete(record.conversationId);
        byConversation.set(record.conversationId, [...turns, record]);
      }
      const summaries = [...byConversation.values()].map((turns): HistorySummary => {
        const [first] = turns as [HistoryRecord];
        const priced = turns.filter(turn => turn.costUsd !== undefined);
        return {
          conversationId: first.conversationId, createdAt: first.createdAt, updatedAt: turns.at(-1)!.createdAt, mode: first.mode,
          provider: first.provider, model: first.model, firstPrompt: first.prompt, turns: turns.length,
          ...(priced.length ? { costUsd: priced.reduce((sum, turn) => sum + (turn.costUsd ?? 0), 0) } : {}),
        };
      });
      return summaries
        .filter(summary => !query.mode || summary.mode === query.mode)
        .reverse()
        .slice(query.offset, query.offset + query.limit);
    },
    async read(conversationId) {
      return records.filter(record => record.conversationId === conversationId);
    },
    async export(conversationId) {
      return JSON.stringify(records.filter(record => record.conversationId === conversationId));
    },
    async delete(conversationId) {
      records = records.filter(record => record.conversationId !== conversationId);
    },
  };
}

function scriptedRounds(model: Fixture['model']): FakeRound[] {
  return model.map(round => {
    const fail = round.find((event): event is { type: 'fail'; code: LiveErrorCode } => event.type === 'fail');
    const events = round.filter((event): event is LiveStreamEvent => event.type !== 'fail');
    return fail ? { events, fail: new LiveProviderError(fail.code) } : events;
  });
}

function hostTool(tool: FixtureTool): LiveTool {
  return defineTool({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    async run() {
      if (tool.error !== undefined) throw new LiveToolError(tool.error);
      return tool.output ?? null;
    },
  });
}

function handlerFor(fixture: Fixture): (request: Request) => Promise<Response> {
  const { server } = fixture;
  const rounds = scriptedRounds(fixture.model);
  const providers: Record<string, LiveServerProvider> = {};
  for (const entry of server.providers) {
    const { id, efforts, defaultModel, defaultEffort } = entry;
    providers[id] = {
      connector: fakeConnector(rounds, id), label: entry.label, models: entry.models, dataLeavesHost: entry.dataLeavesHost,
      ...(efforts ? { efforts } : {}), ...(defaultModel ? { defaultModel } : {}), ...(defaultEffort ? { defaultEffort } : {}),
    };
  }
  return createLiveChatHandler({
    providers,
    catalog: liveDashboardCatalog,
    tools: server.tools.filter((tool): tool is FixtureTool => typeof tool !== 'string').map(hostTool),
    authorize: async request => request.headers.get(server.auth.header) === server.auth.value,
    ...(server.surfaceId ? { surfaceId: server.surfaceId } : {}),
    ...(server.allowedOrigins ? { allowedOrigins: server.allowedOrigins } : {}),
    ...(server.history ? { store: fixtureStore(server.store ?? []) } : {}),
    ...(server.reasoning ? { reasoning: server.reasoning } : {}),
    ...(server.limits ? { limits: server.limits } : {}),
    ...(server.history || server.stateful ? { sharedHistory: true } : {}),
    ...(server.stateful ? { transcripts: memoryTranscripts() } : {}),
    dashboardValidation: server.dashboardValidation,
  });
}

/** Replace `{{<step>.<event type>.<member>}}` strings with what that step's stream sent. */
function resolve(value: JsonValue, lookup: (ref: string) => unknown): JsonValue {
  if (typeof value === 'string') {
    const match = /^\{\{([^}]+)\}\}$/u.exec(value);
    return match?.[1] ? lookup(match[1]) as JsonValue : value;
  }
  if (Array.isArray(value)) return value.map(item => resolve(item, lookup));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, lookup)]));
  return value;
}

function requestFor(fixture: Fixture, step: FixtureStep, lookup: (ref: string) => unknown): Request {
  const { request } = step;
  const headers: Record<string, string> = { ...request.headers };
  if (!step.anonymous) headers[fixture.server.auth.header] = fixture.server.auth.value;
  let body: string | undefined = request.rawBody;
  if (request.body !== undefined) {
    const value = resolve(structuredClone(request.body), lookup) as Record<string, JsonValue>;
    if (request.generate) {
      const { pointer, repeat, count } = request.generate;
      value[pointer.slice(1)] = typeof repeat === 'string' ? repeat.repeat(count) : Array.from({ length: count }, () => structuredClone(repeat));
    }
    body = JSON.stringify(value);
  }
  return new Request(`${ORIGIN}${request.path}`, { method: request.method, headers, ...(body === undefined ? {} : { body }) });
}

/** Remove the fields the fixture marks volatile (`<event type>.<field>`). */
function stable(events: unknown[], volatile: string[]): unknown[] {
  return events.map(event => {
    const copy = { ...(event as Record<string, unknown>) };
    for (const entry of volatile) {
      const [type, field] = entry.split('.');
      if (copy['type'] === type && field) delete copy[field];
    }
    return copy;
  });
}

/** A stream being read in the background; `seen` resolves once `count` events have arrived. */
class Stream {
  readonly events: unknown[] = [];
  readonly finished: Promise<void>;
  private waiters: { count: number; resolve: () => void }[] = [];
  constructor(response: Response) {
    this.finished = (async () => {
      if (response.body) {
        for await (const value of readNdjson(response.body)) {
          this.events.push(value);
          this.waiters = this.waiters.filter(waiter => (this.events.length >= waiter.count ? (waiter.resolve(), false) : true));
        }
      }
      for (const waiter of this.waiters) waiter.resolve();
    })();
  }
  seen(count: number): Promise<void> {
    if (this.events.length >= count) return Promise.resolve();
    return new Promise(resolve => this.waiters.push({ count, resolve }));
  }
}

function member(stream: Stream | undefined, type: string, field: string): unknown {
  const event = stream?.events.find(e => (e as { type?: unknown }).type === type) as Record<string, unknown> | undefined;
  return event?.[field];
}

const files = readdirSync(FIXTURES).filter(name => name.endsWith('.json')).sort();

test('the conformance fixtures are present', () => {
  assert.ok(files.length >= 11, 'protocol/fixtures holds the lyra-live/1 transcripts');
});

for (const file of files) {
  const fixture = JSON.parse(readFileSync(`${FIXTURES}${file}`, 'utf8')) as Fixture;
  test(`conformance: ${file}`, async () => {
    const handler = handlerFor(fixture);
    const streams = new Map<string, Stream>();
    const checks: Promise<void>[] = [];
    const lookup = (ref: string) => {
      const [step, type, field] = ref.split('.');
      return member(streams.get(step ?? ''), type ?? '', field ?? '');
    };
    for (const step of fixture.steps) {
      if (step.afterEvent) await streams.get(step.afterEvent.step)?.seen(step.afterEvent.index + 1);
      else await Promise.all([...streams.values()].map(stream => stream.finished));
      const response = await handler(requestFor(fixture, step, lookup));
      const where = `${file} step ${step.id}`;
      assert.equal(response.status, step.response.status, where);
      for (const [name, expected] of Object.entries(step.response.headers ?? {})) {
        assert.equal(response.headers.get(name), expected, `${where} header ${name}`);
      }
      if (step.response.events) {
        const stream = new Stream(response);
        streams.set(step.id, stream);
        const expected = readFileSync(`${FIXTURES}${step.response.events}`, 'utf8').split('\n').filter(line => line.trim()).map(line => JSON.parse(line) as unknown);
        checks.push(stream.finished.then(() => {
          assert.deepEqual(stable(stream.events, fixture.volatile), stable(expected, fixture.volatile), where);
          assert.match(String(member(stream, 'start', 'turnId')), /^[A-Za-z0-9_-]{8,64}$/u, `${where} turnId`);
        }));
      } else if (step.response.body !== undefined) {
        assert.deepEqual(JSON.parse(await response.text()), step.response.body, where);
      } else {
        assert.equal(await response.text(), '', `${where} has no body`);
      }
    }
    await Promise.all(checks);
    for (const [left, right] of fixture.same ?? []) assert.equal(lookup(left), lookup(right), `${file}: ${left} equals ${right}`);
  });
}
