/** The parts of `<lr-live-chat>` that decide without a page: selection, ask actions, turn reading and stored conversations. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createSurfaceState, setSurfaceState } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenAction, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { HistoryRecord } from './history.js';
import { askQuestion, countNodes, readerContext } from './live-chat-canvas.js';
import { ownString, pickSelection } from './live-chat-controls.js';
import { restoreConversation } from './live-chat-history.js';
import { buildTransport, createKeys, lazyHttpStore, partsFor } from './live-chat-lazy.js';
import { scriptedMessages } from './live-chat-scripted.js';
import { readTurn } from './live-chat-stream.js';
import { liveChatTags } from './live-chat-tags.js';
import type { LiveTransportConfig } from './transports.js';
import type { LiveWireEvent } from './types.js';

test('the pickers keep an effort only while the model offers it, and select nothing without providers', () => {
  const models = [{ id: 'a', label: 'A', efforts: ['low', 'high'] as const }, { id: 'b', label: 'B' }];
  const config = { providers: [{ id: 'p', label: 'P', models, dataLeavesHost: false }] } as unknown as LiveTransportConfig;
  assert.deepEqual(pickSelection(config, 'p', 'a', 'high'), { providerId: 'p', modelId: 'a', effort: 'high' });
  assert.deepEqual(pickSelection(config, 'p', 'b', 'high'), { providerId: 'p', modelId: 'b', effort: '' });
  assert.deepEqual(pickSelection(undefined, 'p', 'a', 'high'), { providerId: '', modelId: '', effort: '' });
  assert.deepEqual([ownString({ liveSend: ' ' }, 'liveSend'), ownString({ liveSend: 'Go' }, 'liveSend'), ownString(undefined, 'liveSend')], [undefined, 'Go', undefined]);
});

const view = { version: '1', catalog: { id: 'c', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'root', type: 'text' } } as LyraGenView;

test('only an ask action of the view on screen with a short question fills the composer', () => {
  const ask = (payload: unknown, extra: Partial<LyraGenAction> = {}) => askQuestion({ surfaceId: 's', revision: 1, nodeId: 'n', name: 'ask', payload, ...extra } as LyraGenAction, 'ask', view);
  assert.deepEqual([ask(' Why? '), ask({ question: 'How?' })], ['Why?', 'How?']);
  for (const payload of [undefined, null, 7, ['Why?'], { question: 7 }, ' ', 'x'.repeat(513)]) assert.equal(ask(payload), undefined);
  assert.equal(ask('Why?', { revision: 2 }), undefined);
});

test('only what the reader changed is sent along with a question', async () => {
  const acceptedView = { ...view, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root: { id: 'root', type: 'input', props: { label: 'Note', value: '' }, bindings: { value: '/note' } } } as LyraGenView;
  const shown = (surfaceState: unknown) => ({ acceptedView, surfaceState }) as never;
  const state = (setSurfaceState(createSurfaceState(acceptedView, { note: '' }), '/note', 'mine') as { value: { dirty: readonly string[] } }).value;
  assert.match(await readerContext(shown(state), initialCatalog) ?? '', /"note":"mine"/u);
  assert.equal(await readerContext(shown({ ...state, dirty: [] }), initialCatalog), undefined);
  assert.equal(await readerContext({ acceptedView: undefined, surfaceState: state } as never, initialCatalog), undefined);
  assert.equal(await readerContext(null, initialCatalog), undefined);
});

test('a scripted transcript becomes history without the replies it does not have', () => {
  const turn = { id: 1, prompt: 'Q', reply: 'A', steps: [], status: 'done' as const };
  assert.deepEqual(scriptedMessages([turn, { ...turn, reply: '' }]).map(message => message.role), ['user', 'assistant', 'user']);
});

test('nodes are counted in any tree a model may send', () => {
  assert.deepEqual([countNodes(undefined), countNodes({ root: 'x' } as never), countNodes(view)], [0, 0, 1]);
  assert.equal(countNodes({ root: { children: [null, 'x', { children: [{}] }] } } as never), 3);
});

test('a failed stored turn shows its question but does not enter the conversation', () => {
  const record = (extra: Partial<HistoryRecord>) => ({ prompt: 'Q', reply: '', dashboards: [], usage: { input: 0, output: 0 }, usageSource: 'provider', ...extra }) as unknown as HistoryRecord;
  const restored = restoreConversation([record({ outcome: 'error' }), record({ outcome: 'ok', reply: 'A', dashboards: [{ title: 'T', view: 'none' }] })], 5);
  assert.deepEqual([restored.turns.map(turn => turn.id), restored.messages.length, restored.view, restored.title], [[5, 6], 2, undefined, '']);
});

/** A window without frames: `readTurn` flushes before each event that is no text. */
const page = { requestAnimationFrame: () => 0, cancelAnimationFrame: () => undefined, setTimeout, clearTimeout } as unknown as Window;
async function read(open: () => AsyncIterable<LiveWireEvent>, signal = new AbortController().signal) {
  const ends: unknown[] = [];
  const late: unknown[] = [];
  await readTurn(open, { signal, view: page, onEvent: () => undefined, onEnd: event => { ends.push(event); }, onLate: event => { late.push(event); } });
  return { ends, late };
}

test('a turn ends once, also when its transport throws before, during or after the answer', async () => {
  const done = { type: 'done' } as LiveWireEvent;
  assert.deepEqual((await read(() => { throw new Error('transport'); })).ends, [{ type: 'error', code: 'failed' }]);
  assert.deepEqual((await read(async function* () { yield { type: 'status', tool: 'x' }; throw new Error('stream'); })).ends, [{ type: 'error', code: 'failed' }]);
  assert.deepEqual(await read(async function* () { yield done; yield { type: 'status', tool: 'history-failed' }; throw new Error('late'); }), { ends: [done], late: [{ type: 'status', tool: 'history-failed' }] });
  assert.deepEqual((await read(async function* () { yield { type: 'status', tool: 'x' }; })).ends, [undefined]);
});

test('transports are built only for a mode that can run, whatever a page assigned to the lists', async () => {
  const keys = await createKeys('lyra-live-parts');
  const catalog = async () => initialCatalog;
  const odd = { endpoint: '', tools: null, providers: null, baseUrls: [], anthropicVersion: 'v1' } as never;
  assert.equal(await buildTransport('server', odd, undefined, catalog), undefined);
  assert.equal(await buildTransport('browser', odd, undefined, catalog), undefined);
  const browser = await buildTransport('browser', odd, keys, catalog);
  assert.equal(browser?.mode, 'browser');
  assert.ok((await browser!.config!(new AbortController().signal)).providers.length > 1, 'the default providers');
  assert.equal((await buildTransport('server', { ...(odd as object), endpoint: '/api' } as never, undefined, catalog))?.mode, 'server');
});

test('the server history store uses the page fetch and loads with its first call', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  const asked: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => { asked.push(String(input)); return Response.json([]); }) as typeof fetch;
  const store = lazyHttpStore('/api/live', undefined);
  assert.deepEqual(asked, []);
  assert.deepEqual(await store.list({ limit: 5, offset: 0 }), []);
  assert.match(asked[0]!, /^\/api\/live\/history\?/u);
});

test('live-chat templates, styles, and lazy loader derive child tags through tag() with no hardcoded lr- element names', () => {
  const custom = liveChatTags(name => `acme-${name}`);
  const customValues = Object.values(custom).map(entry => entry._$litStatic$);
  assert.ok(customValues.length >= 21);
  assert.ok(customValues.every(name => name.startsWith('acme-') && !name.startsWith('lr-')));

  const customParts = partsFor(name => `acme-${name}`);
  const partKeys = Object.keys(customParts);
  assert.ok(partKeys.includes('acme-button'));
  assert.ok(partKeys.includes('acme-chat-message'));
  assert.ok(partKeys.includes('acme-typing-indicator'));
  assert.ok(partKeys.includes('acme-suggestion-chips'));
  assert.ok(partKeys.every(key => key.startsWith('acme-')));

  const srcDir = new URL('../../src/', import.meta.url);
  for (const file of readdirSync(srcDir)) {
    if (!file.startsWith('live-chat') || !file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
    const text = readFileSync(new URL(file, srcDir), 'utf8');
    const codeOnly = text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/.*$/gmu, '');
    if (file === 'live-chat.styles.ts') {
      const stripped = codeOnly.replace(/--_?lr-[a-z0-9-]+/giu, '').replace(/(?:@container|container:)\s+lr-live-chat/gu, '');
      assert.equal(/\blr-[a-z]/u.test(stripped), false, `${file} must not hardcode lr- element selectors`);
    } else if (file === 'live-chat-lazy.ts') {
      assert.equal(/['"]lr-[a-z]/u.test(codeOnly), false, `${file} must not hardcode lr- tag keys`);
    } else {
      assert.equal(/<\/?lr-[a-z]/u.test(codeOnly), false, `${file} must not hardcode <lr-*> template tags`);
    }
  }
});
