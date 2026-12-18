import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textRound, toolRound } from '../test/fake-connector.js';
import { chat, get, goodBoard, harness, lines, post, readStream } from '../test/server-fixtures.js';
import type { LiveTranscript, LiveTranscriptStore } from './server.js';
import type { LiveMessage } from './types.js';

function transcripts(): LiveTranscriptStore & { saved: Map<string, LiveTranscript> } {
  const saved = new Map<string, LiveTranscript>();
  return {
    saved,
    async load(id) {
      return saved.get(id);
    },
    async save(id, transcript) {
      saved.set(id, structuredClone(transcript));
    },
  };
}

test('a stateful handler owns the history: done.history is empty and the next turn continues it', async () => {
  const store = transcripts();
  const h = harness([textRound('one'), textRound('two')], { transcripts: store });
  const config = await (await h.handler(get('/config'))).json() as { stateful: boolean };
  assert.equal(config.stateful, true);
  const first = await lines(await h.handler(post('/chat', chat({ history: [{ role: 'user', parts: [{ type: 'text', text: 'ignored' }] }] }))));
  const conversationId = String(first[0]!['conversationId']);
  assert.deepEqual(first.at(-1)!['history'], []);
  assert.equal(store.saved.get(conversationId)!.history.length, 2, 'the client-sent history is ignored');
  await lines(await h.handler(post('/chat', chat({ conversationId }))));
  const sent = h.connector.requests[1]!.messages as LiveMessage[];
  assert.equal(sent.length, 3);
  assert.equal(store.saved.get(conversationId)!.history.length, 4);
});

test('a stateful handler answers 404 for an unknown conversation and fails the turn when saving fails', async () => {
  const store = transcripts();
  const h = harness([textRound('one')], { transcripts: store });
  const unknown = await h.handler(post('/chat', chat({ conversationId: 'conversation-unknown' })));
  assert.equal(unknown.status, 404);
  store.save = async () => { throw new Error('disk full'); };
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.map(e => e['type']), ['start', 'text', 'error']);
  assert.equal(h.store.records[0]!.outcome, 'error');
});

test('client validation: a candidate waits for one verdict; malformed, repeated and unknown verdicts are refused', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  assert.equal(candidate['revision'], 1);
  const turnId = String(candidate['turnId']);
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true }))).status, 400, 'an accepted verdict needs a valid view');
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-9', ok: false }))).status, 404);
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true, view }))).status, 204);
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true, view }))).status, 404);
  const events = await reader.rest();
  assert.equal(events.some(e => e['type'] === 'dashboard'), false, 'the element renders client-validated boards itself');
  assert.equal(events.at(-1)!['type'], 'done');
  assert.equal(h.store.records[0]!.dashboards[0]!.title, 'Weather');
});

test('client validation: no verdict times out into an error result and the turn continues', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Sorry.')], {
    dashboardValidation: 'client', limits: { toolTimeoutMs: 300 },
  });
  const events = await lines(await h.handler(post('/chat', chat())));
  const closing = events.find(e => e['type'] === 'tool' && e['state'] !== 'running')!;
  assert.equal(closing['state'], 'error');
  assert.equal(closing['summary'], 'dashboard validation timed out');
  assert.equal(events.at(-1)!['type'], 'done');
});

test('client validation: an accepted verdict with layout warnings is rendered and the model is asked for one more render', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  const warnings = [{ code: 'layout.last-row', message: 'Widen the last panel.', blocking: true }];
  assert.equal((await h.handler(post('/dashboard-result', { turnId: candidate['turnId'], callId: 'call-1', ok: true, view, warnings }))).status, 204);
  const events = await reader.rest();
  assert.equal(events.find(e => e['type'] === 'tool' && e['state'] !== 'running')!['state'], 'done');
  const result = (h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output;
  assert.match(String(result), /^Rendered for now.*Widen the last panel\..*once more/su);
  assert.equal(h.store.records[0]!.dashboards.length, 1);
});

test('client validation: a non-blocking warning leaves an accepted verdict final', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  const warnings = [{ code: 'layout.last-row', message: 'Widen the last panel.', blocking: false }];
  assert.equal((await h.handler(post('/dashboard-result', { turnId: candidate['turnId'], callId: 'call-1', ok: true, view, warnings }))).status, 204);
  await reader.rest();
  const result = (h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output;
  assert.equal(result, 'Dashboard accepted and rendered.');
});
