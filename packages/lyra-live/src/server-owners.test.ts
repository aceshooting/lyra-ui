/**
 * Caller scoping of `createLiveChatHandler`. With an `identify` hook every gated route hands the
 * named owner to the store, the transcripts and the tools, so no caller can list, read, export,
 * delete or continue another caller's conversation. Without the hook nothing is scoped.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textRound, toolRound } from '../test/fake-connector.js';
import { chat, get, goodBoard, harness, lines, ORIGIN, post, url } from '../test/server-fixtures.js';
import { createHistoryRecord, LiveHistoryConflictError, type ConversationStore, type HistoryRecord, type LiveOwner, type LiveOwnerScope } from './history.js';
import type { LiveHandlerOptions, LiveTranscript, LiveTranscriptStore } from './server.js';
import { serverTransport } from './server-transport.js';
import { defineTool, type LiveToolContext } from './tools.js';

const keyOf = (owner: LiveOwner | null | undefined): string => JSON.stringify(owner ?? null);

/** Stored values by id, visible only inside the scope that stored them, plus every scope seen. */
function scoped<T>() {
  const stored = new Map<string, { owner: string; value: T }>();
  const scopes: [string, LiveOwnerScope | undefined][] = [];
  const visible = (id: string, scope?: LiveOwnerScope): T | undefined => {
    const found = stored.get(id);
    return found && (!scope || found.owner === keyOf(scope.owner)) ? found.value : undefined;
  };
  return { stored, scopes, visible };
}

function ownedStore() {
  const { stored, scopes, visible } = scoped<HistoryRecord[]>();
  const store: ConversationStore = {
    async append(record, options) {
      const owner = keyOf(options?.owner);
      const found = stored.get(record.conversationId);
      if (found && found.owner !== owner) throw new LiveHistoryConflictError();
      stored.set(record.conversationId, { owner, value: [...(found?.value ?? []), record] });
    },
    async list(_query, scope) {
      scopes.push(['list', scope]);
      return [...stored.keys()].flatMap(id => {
        const [first] = visible(id, scope) ?? [];
        return first ? [{ conversationId: id, createdAt: first.createdAt, updatedAt: first.createdAt, mode: first.mode, provider: first.provider, model: first.model, firstPrompt: first.prompt, turns: 1 }] : [];
      });
    },
    async read(id, scope) {
      scopes.push(['read', scope]);
      return visible(id, scope) ?? [];
    },
    async export(id, scope) {
      scopes.push(['export', scope]);
      return JSON.stringify(visible(id, scope) ?? []);
    },
    async delete(id, scope) {
      scopes.push(['delete', scope]);
      if (visible(id, scope)) stored.delete(id);
    },
  };
  return { store, stored, scopes };
}

function ownedTranscripts() {
  const { stored, scopes, visible } = scoped<LiveTranscript>();
  const transcripts: LiveTranscriptStore = {
    async load(id, scope) {
      scopes.push(['load', scope]);
      return visible(id, scope);
    },
    async save(id, transcript, scope) {
      scopes.push(['save', scope]);
      stored.set(id, { owner: keyOf(scope?.owner), value: structuredClone(transcript) });
    },
  };
  return { transcripts, stored, scopes };
}

const as = (user: string) => ({ 'x-user': user });
const byHeader: LiveHandlerOptions['identify'] = request => request.headers.get('x-user') ?? undefined;
const remove = (id: string, headers: Record<string, string> = {}) => new Request(url(`/history/${id}`), { method: 'DELETE', headers: { 'x-lyra-live': '1', ...headers } });
const ids = async (response: Response) => (await response.json() as { conversationId: string }[]).map(entry => entry.conversationId);

const byokRecord = (conversationId: string): HistoryRecord => createHistoryRecord({
  conversationId, mode: 'byok', provider: 'p', model: 'model-a', prompt: 'hi', reply: 'ok',
  dashboards: [], toolCalls: [], usage: { input: 1, output: 2 }, usageSource: 'browser', outcome: 'ok',
});

test('one caller cannot list, read, export or delete another caller\'s conversation', async () => {
  const { store, stored } = ownedStore();
  const h = harness([textRound('a'), textRound('b')], { store, identify: byHeader });
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-ada' }), as('ada'))));
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-bob' }), as('bob'))));

  assert.deepEqual(await ids(await h.handler(get('/history', as('bob')))), ['conversation-bob']);
  for (const request of [get('/history/conversation-ada', as('bob')), get('/history/conversation-ada/export', as('bob')), remove('conversation-ada', as('bob'))]) {
    const response = await h.handler(request);
    assert.equal(response.status, 404, `${request.method} ${request.url}`);
    assert.deepEqual(await response.json(), { error: 'request' });
  }
  assert.ok(stored.has('conversation-ada'), 'the refused DELETE removed nothing');

  assert.deepEqual(await ids(await h.handler(get('/history', as('ada')))), ['conversation-ada']);
  assert.equal((await h.handler(get('/history/conversation-ada', as('ada')))).status, 200);
  assert.equal((await h.handler(get('/history/conversation-ada/export', as('ada')))).status, 200);
  assert.equal((await h.handler(remove('conversation-ada', as('ada')))).status, 204);
  assert.equal(stored.has('conversation-ada'), false);
});

test('an object owner is compared by value and a caller without a name sees only unowned conversations', async () => {
  const { store } = ownedStore();
  const h = harness([textRound('a'), textRound('b')], {
    store,
    identify: request => (request.headers.has('x-user') ? { user: request.headers.get('x-user'), org: 'acme' } : undefined),
  });
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-ada' }), as('ada'))));
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-none' }))));
  assert.deepEqual(await ids(await h.handler(get('/history', as('ada')))), ['conversation-ada']);
  assert.deepEqual(await ids(await h.handler(get('/history'))), ['conversation-none']);
  assert.equal((await h.handler(get('/history/conversation-ada'))).status, 404);
});

test('a handler that stores conversations without identify starts only when shared history is stated', async () => {
  const { store } = ownedStore();
  const { transcripts } = ownedTranscripts();
  for (const storage of [{ store }, { transcripts }, { store, transcripts }]) {
    for (const sharedHistory of [undefined, false, 'true', 1]) {
      assert.throws(() => harness([], { store: undefined, ...storage, sharedHistory } as never), (error: unknown) =>
        error instanceof TypeError && /identify/u.test(error.message) && /sharedHistory: true/u.test(error.message), String(sharedHistory));
    }
    assert.doesNotThrow(() => harness([], { store: undefined, ...storage, sharedHistory: true }));
    assert.doesNotThrow(() => harness([], { store: undefined, ...storage, sharedHistory: undefined, identify: byHeader }));
  }
  assert.doesNotThrow(() => harness([], { store: undefined, sharedHistory: undefined }), 'nothing stored, nothing to state');
});

test('without identify no scope reaches the store and deleting an unknown conversation stays 204', async () => {
  const { store, scopes } = ownedStore();
  const h = harness([textRound('a')], { store });
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-1' }))));
  assert.deepEqual(await ids(await h.handler(get('/history'))), ['conversation-1']);
  assert.equal((await h.handler(get('/history/conversation-1'))).status, 200);
  assert.equal((await h.handler(get('/history/conversation-1/export'))).status, 200);
  assert.equal((await h.handler(remove('conversation-9'))).status, 204);
  assert.deepEqual(scopes, [['list', undefined], ['read', undefined], ['read', undefined], ['export', undefined], ['delete', undefined]]);
});

test('a public append is refused when the conversation holds hosted turns of any owner', async () => {
  const { store, stored } = ownedStore();
  const h = harness([textRound('a')], { store, identify: byHeader, rateLimit: () => true });
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-ada' }), as('ada'))));
  const response = await h.handler(post('/history', byokRecord('conversation-ada'), as('bob')));
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'conflict' });
  assert.equal(stored.get('conversation-ada')!.value.length, 1);
});

test('a stateful conversation can be continued only by the caller who started it', async () => {
  const { transcripts, stored } = ownedTranscripts();
  const h = harness([textRound('a'), textRound('b')], { transcripts, identify: byHeader });
  const started = await lines(await h.handler(post('/chat', chat({ history: undefined }), as('ada'))));
  const conversationId = String(started[0]!['conversationId']);
  assert.equal(stored.get(conversationId)!.owner, keyOf('ada'));
  assert.equal((await h.handler(post('/chat', chat({ history: undefined, conversationId }), as('bob')))).status, 404);
  assert.equal(h.connector.calls, 1);
  const next = await lines(await h.handler(post('/chat', chat({ history: undefined, conversationId }), as('ada'))));
  assert.equal(next.at(-1)!['type'], 'done');
  assert.equal(stored.get(conversationId)!.value.history.length, 4);
});

test('without identify the transcripts get no scope', async () => {
  const { transcripts, scopes } = ownedTranscripts();
  const h = harness([textRound('a')], { transcripts });
  await lines(await h.handler(post('/chat', chat({ history: undefined }))));
  assert.ok(scopes.length > 0 && scopes.every(([, scope]) => scope === undefined));
});

test('tools receive the owner in a chat turn and a direct run, but not on a public /tools route', async () => {
  const seen: LiveToolContext['owner'][] = [];
  const whoami = defineTool({
    name: 'whoami', description: 'Name the caller.', inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_input, ctx) {
      seen.push(ctx.owner);
      return 'ok';
    },
  });
  const h = harness([toolRound([{ id: 'c1', name: 'whoami', input: {} }]), textRound('done')], { tools: [whoami], identify: byHeader });
  await lines(await h.handler(post('/chat', chat(), as('ada'))));
  await h.handler(post('/tools', { name: 'whoami', input: {} }, as('bob')));
  const open = harness(undefined, { tools: [whoami], identify: byHeader, toolsAccess: 'public' });
  await open.handler(post('/tools', { name: 'whoami', input: {} }, as('eve')));
  assert.deepEqual(seen, ['ada', 'bob', undefined], 'nothing vouched for the caller of a public route');
});

test('a throwing identify refuses every gated route with 401', async () => {
  const { store } = ownedStore();
  const echo = defineTool({ name: 'echo', description: 'Echo.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => 'ok' });
  const h = harness(undefined, { store, tools: [echo], dashboardValidation: 'client', identify: () => { throw new Error('no session'); } });
  const requests = [
    get('/config'), get('/history'), get('/history/conversation-1'), get('/history/conversation-1/export'), remove('conversation-1'),
    post('/chat', chat()), post('/history', byokRecord('conversation-1')), post('/tools', { name: 'echo', input: {} }), post('/dashboard-result', { turnId: 'turn-0001', callId: 'c1', ok: false }),
  ];
  for (const request of requests) {
    const response = await h.handler(request);
    assert.equal(response.status, 401, `${request.method} ${request.url}`);
    assert.deepEqual(await response.json(), { error: 'unauthorized' });
  }
});

test('POST /dashboard-result binds pending verdicts to the turn caller using canonical owner equality', async () => {
  const identify = (req: Request): LiveOwner | undefined => {
    const raw = req.headers.get('x-owner');
    return raw ? JSON.parse(raw) as LiveOwner : undefined;
  };
  const h = harness([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
    textRound('Done.'),
  ], { dashboardValidation: 'client', identify });
  const response = await h.handler(post('/chat', chat(), { 'x-owner': JSON.stringify({ user: 'ada', org: 'acme' }) }));
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let resolved = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      if (!part.trim()) continue;
      const event = JSON.parse(part) as Record<string, unknown>;
      if (event['type'] === 'dashboard-candidate' && !resolved) {
        resolved = true;
        // Another caller cannot forge or consume ada's pending verdict.
        const forged = await h.handler(post('/dashboard-result', {
          turnId: event['turnId'], callId: event['callId'], ok: false, repairMessage: 'Injected',
        }, { 'x-owner': JSON.stringify({ user: 'bob', org: 'acme' }) }));
        assert.equal(forged.status, 404);
        // Same owner with reversed object key order succeeds.
        const legit = await h.handler(post('/dashboard-result', {
          turnId: event['turnId'], callId: event['callId'], ok: false, repairMessage: 'Own verdict',
        }, { 'x-owner': JSON.stringify({ org: 'acme', user: 'ada' }) }));
        assert.equal(legit.status, 204);
      }
    }
  }
  assert.equal(resolved, true);
  const result = h.connector.requests[1]!.messages.at(-1)!.parts[0];
  assert.equal(result?.type === 'tool-result' && String(result.output).includes('Own verdict'), true);
});

test('POST /approval-decision binds pending approvals to owner and serverTransport completes approval round-trip', async () => {
  let runs = 0;
  const danger = defineTool({
    name: 'wipe_cache',
    description: 'Wipe cache.',
    inputSchema: { type: 'object', properties: { scope: { type: 'string' } }, required: ['scope'], additionalProperties: false },
    requiresApproval: true,
    run: async (input) => {
      runs += 1;
      return `wiped:${String((input as Record<string, unknown>)['scope'])}`;
    },
  });
  const identify = (req: Request): LiveOwner | undefined => req.headers.get('x-user') ?? undefined;
  const h = harness([
    toolRound([{ id: 'c1', name: 'wipe_cache', input: { scope: 'all' } }]),
    textRound('Wiped.'),
  ], { tools: [danger], identify });

  let sawRequest = false;
  const transport = serverTransport({
    url: url(''),
    fetch: (input, init) => {
      const req = new Request(input, init);
      req.headers.set('origin', ORIGIN);
      req.headers.set('x-user', 'ada');
      return h.handler(req);
    },
    approveTool: async (req) => {
      sawRequest = true;
      // Another user cannot resolve ada's pending approval.
      const forged = await h.handler(post('/approval-decision', { turnId: req.turnId, callId: req.callId, approved: false }, { 'x-user': 'bob' }));
      assert.equal(forged.status, 404);
      return req.name === 'wipe_cache' && (req.args as { scope?: string }).scope === 'all';
    },
  });

  const events = [];
  for await (const event of transport.send({ prompt: 'Wipe', history: [], model: 'model-a', provider: 'fake' }, new AbortController().signal)) {
    events.push(event);
  }
  assert.equal(sawRequest, true);
  assert.equal(runs, 1);
  assert.ok(events.some(e => e.type === 'approval-request' && e.name === 'wipe_cache'));
  assert.ok(events.some(e => e.type === 'approval-decision' && e.approved === true));
  assert.equal(events.at(-1)?.type, 'done');
});
