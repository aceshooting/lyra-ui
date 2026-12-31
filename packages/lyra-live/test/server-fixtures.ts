/** Shared, network-free fixtures for the server handler suites: a configured handler, request builders and an in-memory store. */
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { ConversationStore, HistoryRecord, HistorySummary } from '../src/history.js';
import { createLiveChatHandler, type LiveHandlerOptions, type LiveRequestContext } from '../src/server.js';
import { readNdjson } from '../src/ndjson.js';
import type { JsonValue } from '../src/types.js';
import { fakeConnector, textRound, type FakeConnector, type FakeRound } from './fake-connector.js';

export const ORIGIN = 'https://app.example.test';
/** A key-shaped secret the fake connectors close over; no response may ever contain it. */
export const SECRET = 'sk-test-secret-0000';

/** An in-memory `ConversationStore` that records every call. */
export interface MemoryStore extends ConversationStore {
  readonly records: HistoryRecord[];
  readonly deleted: string[];
}

export function memoryStore(): MemoryStore {
  const records: HistoryRecord[] = [];
  const deleted: string[] = [];
  return {
    records,
    deleted,
    async append(record) {
      records.push(structuredClone(record));
    },
    async list(query) {
      const summaries: HistorySummary[] = records.map(r => ({
        conversationId: r.conversationId, createdAt: r.createdAt, updatedAt: r.createdAt, mode: r.mode,
        provider: r.provider, model: r.model, firstPrompt: r.prompt, turns: 1,
      }));
      return summaries.filter(s => !query.mode || s.mode === query.mode).slice(query.offset, query.offset + query.limit);
    },
    async read(conversationId) {
      return records.filter(r => r.conversationId === conversationId);
    },
    async export(conversationId) {
      return `# ${conversationId}`;
    },
    async delete(conversationId) {
      deleted.push(conversationId);
    },
  };
}

/** A fake connector that also closes over `SECRET`, the way a real one closes over its key. */
export function keyedConnector(rounds: FakeRound[], provider = 'fake'): FakeConnector {
  const connector = fakeConnector(rounds, provider);
  const key = SECRET;
  return Object.assign(connector, { authorizationHeader: () => `Bearer ${key}` });
}

export interface Harness {
  handler: (request: Request, context?: LiveRequestContext) => Promise<Response>;
  connector: FakeConnector;
  store: MemoryStore;
  authorizeCalls: Request[];
}

/** A handler with one `fake` provider (models `model-a`, `model-b`; efforts `low`, `high`), a store and an always-true authorize. */
export function harness(rounds: FakeRound[] = [textRound('Hello')], overrides: Partial<LiveHandlerOptions> = {}): Harness {
  const connector = keyedConnector(rounds);
  const store = memoryStore();
  const authorizeCalls: Request[] = [];
  const handler = createLiveChatHandler({
    providers: { fake: { connector, label: 'Fake', models: ['model-a', 'model-b'], efforts: ['low', 'high'] } },
    catalog: liveDashboardCatalog,
    store,
    authorize: async request => {
      authorizeCalls.push(request);
      return true;
    },
    basePath: '/api/live',
    ...(overrides.identify ? {} : { sharedHistory: true }),
    ...overrides,
  });
  return { handler, connector, store, authorizeCalls };
}

export function url(path: string): string {
  return `${ORIGIN}/api/live${path}`;
}

/** A JSON POST to `path` under the harness base path. */
export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(url(path), { headers });
}

/** A chat body with the given overrides. */
export function chat(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { provider: 'fake', model: 'model-a', prompt: 'Weather in Paris?', history: [], ...overrides };
}

/** Every NDJSON value of a streamed response. */
export async function lines(response: Response): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  if (!response.body) return out;
  for await (const value of readNdjson(response.body)) out.push(value as Record<string, unknown>);
  return out;
}

/** A board `render_dashboard` accepts against `liveDashboardCatalog`. */
export const goodBoard: JsonValue = {
  id: 'board', type: 'board', children: [
    { id: 'kpis', type: 'metric-row', children: [
      { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } },
      { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } },
    ] },
    { id: 'p1', type: 'panel', props: { label: 'Highs', span: 'full' }, children: [
      { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
    ] },
  ],
};

/** Read a streamed response step by step: `until(type)` returns the first event of that type, `rest()` everything after it. */
export function readStream(response: Response): { until(type: string): Promise<Record<string, unknown>>; rest(): Promise<Record<string, unknown>[]> } {
  const iterator = readNdjson(response.body!)[Symbol.asyncIterator]();
  return {
    async until(type) {
      for (;;) {
        const next = await iterator.next();
        if (next.done) throw new Error(`stream ended before ${type}`);
        const event = next.value as Record<string, unknown>;
        if (event['type'] === type) return event;
      }
    },
    async rest() {
      const out: Record<string, unknown>[] = [];
      for (let next = await iterator.next(); !next.done; next = await iterator.next()) out.push(next.value as Record<string, unknown>);
      return out;
    },
  };
}
