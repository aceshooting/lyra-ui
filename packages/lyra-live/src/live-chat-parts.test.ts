/** The parts of `<lr-live-chat>` that decide without a page: selection, ask actions, turn reading and stored conversations. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { ReactiveControllerHost } from 'lit';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createSurfaceState, setSurfaceState } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenAction, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { HistoryRecord } from './history.js';
import { askQuestion, countNodes, readerContext, renderCanvas } from './live-chat-canvas.js';
import { ownString, pickSelection, renderComposer, renderSettings, valueOf } from './live-chat-controls.js';
import { LiveFocusKeeper } from './live-chat-focus.js';
import { HeaderSize } from './live-chat-header.js';
import { LiveHistoryController, restoreConversation } from './live-chat-history.js';
import { buildTransport, createKeys, lazyHttpStore } from './live-chat-lazy.js';
import { choiceTarget, scriptedMessages, ScriptedFocusLink } from './live-chat-scripted.js';
import { LiveSettingsController } from './live-chat-settings.js';
import { readTurn } from './live-chat-stream.js';
import { safeJsonFetch } from './open-data-fetch.js';
import { normalizeBaseUrl } from './provider-http.js';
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
  // noteReady ignores missing detail or view cleanly.
  const link = new ScriptedFocusLink();
  link.noteReady(undefined, null);
  link.disconnect();
  assert.equal(ownString({ liveSend: 42 as unknown as string }, 'liveSend'), undefined);
});

test('nodes are counted in any tree a model may send', () => {
  assert.deepEqual([countNodes(undefined), countNodes({ root: 'x' } as never), countNodes(view)], [0, 0, 1]);
  assert.equal(countNodes({ root: { children: [null, 'x', { children: [{}] }] } } as never), 3);
});

test('a failed stored turn shows its question but does not enter the conversation', () => {
  const record = (extra: Partial<HistoryRecord>) => ({ prompt: 'Q', reply: '', dashboards: [], usage: { input: 0, output: 0 }, usageSource: 'provider', ...extra }) as unknown as HistoryRecord;
  const restored = restoreConversation([record({ outcome: 'error' }), record({ outcome: 'ok', reply: 'A', dashboards: [{ title: 'T', view: 'none' }] })], 5);
  assert.deepEqual([restored.turns.map(turn => turn.id), restored.messages.length, restored.view, restored.title], [[5, 6], 2, undefined, '']);
  const { view, boardTurn } = restoreConversation([record({ reply: 'A', dashboards: [{ title: 'T', view: { surfaceId: 's' } }] }), record({ reply: 'B' })], 5);
  assert.deepEqual([view, boardTurn], [{ surfaceId: 's' }, 5]);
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
  const tagsUrl = new URL('./live-chat-tags.js', import.meta.url).href;
  const lazyUrl = new URL('./live-chat-lazy.js', import.meta.url).href;
  const probe = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
        import { registerHooks } from 'node:module';
        registerHooks({
          resolve(specifier, context, nextResolve) {
            if (specifier === '@aceshooting/lyra-ui/utilities/prefix.js') {
              return { shortCircuit: true, url: 'data:text/javascript,export const tag = (n) => "acme-" + n;' };
            }
            return nextResolve(specifier, context);
          },
        });
        const tags = await import(${JSON.stringify(tagsUrl)});
        const { defineRendered } = await import(${JSON.stringify(lazyUrl)});
        const tagValues = Object.values(tags).map(entry => entry._$litStatic$);
        const lookedUp = [];
        const queried = [];
        globalThis.customElements = { get(name) { lookedUp.push(name); return undefined; } };
        defineRendered({
          querySelectorAll() { return []; },
          querySelector(selector) { queried.push(selector); return null; },
        });
        process.stdout.write(JSON.stringify({ tagValues, lookedUp, queried }));
      `,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
  const { tagValues, lookedUp, queried } = JSON.parse(probe.stdout) as {
    tagValues: string[];
    lookedUp: string[];
    queried: string[];
  };
  assert.ok(tagValues.length >= 21);
  assert.ok(tagValues.every(name => name.startsWith('acme-') && !name.startsWith('lr-')));
  assert.deepEqual(lookedUp, ['acme-icon']);
  assert.deepEqual(queried, ['acme-icon-button']);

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

test('a part that cannot be loaded is reported to the caller and asked for again', () => {
  const probe = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
        import { registerHooks } from 'node:module';
        globalThis.online = false;
        registerHooks({
          resolve(specifier, context, nextResolve) {
            if (!specifier.startsWith('@aceshooting/lyra-ui/components/')) return nextResolve(specifier, context);
            if (!globalThis.online) throw new Error('offline');
            return { shortCircuit: true, url: 'data:text/javascript,export {};' };
          },
        });
        const { defineRendered } = await import(${JSON.stringify(new URL('./live-chat-lazy.js', import.meta.url).href)});
        globalThis.customElements = { get: () => class {} };
        const root = names => ({ querySelectorAll: () => names.map(localName => ({ localName })), querySelector: () => null });
        const results = [defineRendered(root([])) === undefined, await defineRendered(root(['lr-button', 'lr-details']))];
        globalThis.online = true;
        results.push(await defineRendered(root(['lr-button', 'lr-details'])));
        process.stdout.write(JSON.stringify(results));
      `,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
  assert.deepEqual(JSON.parse(probe.stdout), [true, false, true]);
});

/** The markup a template renders, without its listeners and objects. */
function markup(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(markup).join('');
  if (!node || typeof node !== 'object') return '';
  const { strings, values } = node as { strings?: readonly string[]; values?: readonly unknown[] };
  if (!values) return '';
  if (!strings) { const content = values.at(-1); return markup(typeof content === 'function' ? (content as () => unknown)() : content); }
  return strings.map((text, index) => text + markup(values[index])).join('');
}

test('controls, canvas and controllers answer when a value, an element or a store is missing', async () => {
  const t = (key: string) => key;
  // valueOf handles missing value property; renderPickers handles unset provider/model; renderKey handles missing input.
  assert.equal(valueOf({ currentTarget: {} } as unknown as Event), '');
  const pickersTpl = renderComposer({
    t, strings: {}, mode: 'server',
    config: {
      protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', history: false,
      providers: [
        { id: 'p1', label: 'P1', models: [{ id: 'm1', label: 'M1' }], dataLeavesHost: false },
        { id: 'p2', label: 'P2', models: [], dataLeavesHost: false },
      ],
    },
    provider: undefined,
    model: undefined,
    effort: '',
    disabled: false,
    key: undefined,
    stored: false,
    notSaved: undefined,
    onProvider() {}, onModel() {}, onEffort() {}, onKey() {}, onRemember() {}, onForget() {},
  }, false, () => {}, () => {}, () => {});
  const providersOnly = markup(pickersTpl);
  assert.match(providersOnly, /data-control="provider" label=liveProvider \.value= \.strings=/u, 'no provider is selected');
  assert.deepEqual([...providersOnly.matchAll(/data-provider=(\w+)/gu)].map(match => match[1]), ['p1', 'p2']);
  assert.equal(/data-control="(?:model|effort)"/u.test(providersOnly), false);

  // Trigger renderPickers with provider having models but model === undefined.
  const modelsNoSelection = renderComposer({
    t, strings: {}, mode: 'server',
    config: {
      protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', history: false,
      providers: [{ id: 'p1', label: 'P1', models: [{ id: 'm1', label: 'M1' }], dataLeavesHost: false }],
    },
    provider: { id: 'p1', label: 'P1', models: [{ id: 'm1', label: 'M1' }], dataLeavesHost: false },
    model: undefined,
    effort: '',
    disabled: false,
    key: undefined,
    stored: false,
    notSaved: undefined,
    onProvider() {}, onModel() {}, onEffort() {}, onKey() {}, onRemember() {}, onForget() {},
  }, false, () => {}, () => {}, () => {});
  const modelsOnly = markup(modelsNoSelection);
  assert.match(modelsOnly, /data-control="model" label=liveModel \.value= \.strings=/u, 'no model is selected');
  assert.match(modelsOnly, /data-model=m1>M1</u);
  assert.equal(/data-control="(?:provider|effort)"/u.test(modelsOnly), false);

  // renderSettings save handler when parentNode has no [data-control="key"] input.
  const savedKeys: unknown[] = [];
  const settingsTpl = renderSettings({
    t, strings: {}, mode: 'browser', config: undefined, provider: undefined, model: undefined, effort: '', disabled: false,
    key: { stored: false, remembered: false, offerRemember: false }, stored: false, notSaved: undefined,
    onProvider() {}, onModel() {}, onEffort() {}, onKey(value, remember) { savedKeys.push([value, remember]); }, onRemember() {}, onForget() {},
  });
  const walkFunctions = (node: unknown): ((...args: unknown[]) => void)[] => {
    if (typeof node === 'function') return [node as (...args: unknown[]) => void];
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(walkFunctions);
    return walkFunctions((node as { values?: unknown[] }).values);
  };
  const savers = walkFunctions(settingsTpl);
  assert.equal(savers.length, 2, 'the field and its Save button');
  for (const fn of savers) fn({ currentTarget: { parentNode: { querySelector: () => null } } });
  assert.deepEqual(savedKeys, []);
  const keyField = { value: 'k' };
  for (const fn of savers) fn({ currentTarget: { parentNode: { querySelector: () => keyField } } });
  assert.deepEqual([savedKeys, keyField.value], [[['k', false]], '']);

  // renderCanvas with numeric table and empty locale falls back to 'en'.
  const amounts = (locale: string) => markup(renderCanvas({
    t, strings: {}, conversation: 1, view: undefined, title: '', catalog: undefined, viewOptions: {},
    replay: false, provisional: false, data: { title: 'Amounts', columns: ['Amount'], rows: [[1234.5]] },
    metrics: undefined, toolsOnly: false, onAction() {}, onReady() {}, locale,
    formatNumber: (n, options) => n.toLocaleString(locale || 'en', options),
  }));
  assert.match(amounts(''), /<td data-numeric>1,234\.5<\/td>/u);
  assert.match(amounts('de'), /<td data-numeric>1\.234,5<\/td>/u);

  // A table that is a part of a larger result says so under it.
  const parts = (limited: { rows: number; columns: number; result: null } | undefined) => markup(renderCanvas({
    t: ((key: string, values?: object) => `${key} ${JSON.stringify(values ?? {})}`) as typeof t, strings: {}, conversation: 1, view: undefined, title: '', catalog: undefined, viewOptions: {},
    replay: false, provisional: false, data: { title: 'Amounts', columns: ['Amount'], rows: [[1], [2]], ...(limited ? { limited } : {}) },
    metrics: undefined, toolsOnly: false, onAction() {}, onReady() {}, locale: 'en',
    formatNumber: (n, options) => n.toLocaleString('en', options),
  }));
  assert.match(parts({ rows: 1500, columns: 1, result: null }), /liveTableRowLimit \{"shown":"2","total":"1,500"\}/u);
  assert.doesNotMatch(parts({ rows: 1500, columns: 1, result: null }), /liveTableColumnLimit/u);
  assert.match(parts({ rows: 2, columns: 3, result: null }), /liveTableColumnLimit \{"shown":"1","total":"3"\}/u);
  assert.doesNotMatch(parts(undefined), /data-notice="limit"/u);

  // choiceTarget when .chips has no shadowRoot.
  const noShadowRoot = { querySelector: (sel: string) => (sel === '.chips' ? {} : null) } as unknown as ParentNode;
  assert.equal(choiceTarget(noShadowRoot, 'a'), null);

  // HeaderSize without ResizeObserver and with empty entries array.
  let resizes = 0;
  const noRoHost = {
    addController() {},
    removeController() {},
    requestUpdate() { resizes++; },
    updateComplete: Promise.resolve(true),
    ownerDocument: { defaultView: {}, documentElement: {} },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const headerNoRo = new HeaderSize(noRoHost);
  headerNoRo.hostConnected();
  headerNoRo.hostDisconnected();
  assert.deepEqual([headerNoRo.compact, resizes], [false, 0]);
  let released = 0;
  let roCb!: (entries: ResizeObserverEntry[]) => void;
  const roHost = {
    addController() {},
    removeController() {},
    requestUpdate() { resizes++; },
    updateComplete: Promise.resolve(true),
    ownerDocument: {
      documentElement: {},
      defaultView: {
        ResizeObserver: class {
          constructor(cb: (entries: ResizeObserverEntry[]) => void) { roCb = cb; }
          observe() {}
          disconnect() { released++; }
        },
        getComputedStyle: () => ({ fontSize: '16px' }),
      },
    },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const headerRo = new HeaderSize(roHost);
  headerRo.hostConnected();
  roCb([]);
  assert.deepEqual([headerRo.compact, resizes], [false, 0], 'no size is no narrow size');
  roCb([{ contentRect: { width: 511 } } as ResizeObserverEntry]);
  assert.deepEqual([headerRo.compact, headerRo.narrow, resizes], [true, true, 1]);
  roCb([{ contentRect: { width: 719 } } as ResizeObserverEntry]);
  assert.deepEqual([headerRo.compact, headerRo.narrow, resizes], [false, true, 2]);
  roCb([]);
  assert.deepEqual([headerRo.compact, headerRo.narrow, resizes], [false, false, 3]);
  headerRo.hostDisconnected();
  assert.equal(released, 1);

  // HeaderSize defers updates onto requestAnimationFrame when present and drops stale frames after disconnect.
  const frames: Array<() => void> = [];
  let rafResizes = 0;
  let rafRoCb!: (entries: ResizeObserverEntry[]) => void;
  const rafHost = {
    addController() {},
    removeController() {},
    requestUpdate() { rafResizes++; },
    updateComplete: Promise.resolve(true),
    ownerDocument: {
      documentElement: {},
      defaultView: {
        ResizeObserver: class {
          constructor(cb: (entries: ResizeObserverEntry[]) => void) { rafRoCb = cb; }
          observe() {}
          disconnect() {}
        },
        getComputedStyle: () => ({ fontSize: '16px' }),
        requestAnimationFrame: (cb: () => void) => { frames.push(cb); return frames.length; },
      },
    },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const headerRaf = new HeaderSize(rafHost);
  headerRaf.hostConnected();
  rafRoCb([{ contentRect: { width: 390 } } as ResizeObserverEntry]);
  assert.deepEqual([headerRaf.compact, headerRaf.narrow, rafResizes, frames.length], [true, true, 0, 1]);
  frames.shift()!();
  assert.equal(rafResizes, 1);
  rafRoCb([{ contentRect: { width: 900 } } as ResizeObserverEntry]);
  assert.equal(frames.length, 1);
  headerRaf.hostDisconnected();
  frames.shift()!();
  assert.equal(rafResizes, 1, 'disconnected host ignores stale frame');

  // LiveSettingsController defensive returns: missing keys/id on setKey & remember, missing field in focusKey.
  let settingsUpdates = 0, reloads = 0, waited = 0;
  const settingsHost = {
    addController() {}, removeController() {}, requestUpdate() { settingsUpdates++; }, updateComplete: Promise.resolve(true), shadowRoot: {},
    ownerDocument: { defaultView: { customElements: { whenDefined: async () => { waited++; } }, requestAnimationFrame: (run: () => void) => setTimeout(run) } },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const stored: unknown[] = [];
  const keyStorage = { get: () => null, remembered: () => false, set: (...args: unknown[]) => { stored.push(args); }, forget: (...args: unknown[]) => { stored.push(args); } } as never;
  let keys: typeof keyStorage | undefined, providerId = 'p';
  const settings = new LiveSettingsController(settingsHost, {
    t, strings: () => ({}), keys: () => keys, provider: () => ({ id: providerId, keyRequired: true }), offerRemember: () => true, reload() { reloads++; },
  });
  settings.setKey('abc');
  [keys, providerId] = [keyStorage, ''];
  settings.setKey('abc');
  settings.setKey(null);
  assert.deepEqual([stored, reloads, settingsUpdates], [[], 0, 0], 'a key needs a storage and a provider');
  settings.remember(true);
  assert.deepEqual([stored, settingsUpdates], [[], 1]);
  providerId = 'p';
  assert.deepEqual(settings.keyState(), { stored: false, remembered: true, offerRemember: true }, 'the choice waits for the key');
  settings.setKey('abc', true);
  assert.deepEqual([stored, reloads], [[['p', 'abc', true]], 1]);
  await (settings as unknown as { focusKey(d: HTMLElement): Promise<void> }).focusKey({ querySelector: () => null } as unknown as HTMLElement);
  assert.equal(waited, 0, 'a dialog without a key field is left alone');

  // LiveHistoryController defensive returns when store is undefined.
  let historyUpdates = 0;
  const historyErrors: string[] = [];
  const historyHost = {
    addController() {}, removeController() {}, requestUpdate() { historyUpdates++; }, updateComplete: Promise.resolve(true), isConnected: true, ownerDocument: { body: null, defaultView: null },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const historyCtrl = new LiveHistoryController(historyHost, {
    t, strings: () => ({}), locale: () => '', direction: () => 'ltr', store: () => undefined, busy: () => false, conversation: () => '', onError(code) { historyErrors.push(code); }, onRestore() {},
  });
  await (historyCtrl as unknown as { load(): Promise<void> }).load();
  await (historyCtrl as unknown as { remove(id: string, store: object): Promise<void> }).remove('conv-1', {});
  assert.deepEqual([historyUpdates, historyErrors, historyCtrl.available, historyCtrl.render()], [0, [], false, undefined]);

  // LiveFocusKeeper: null shadowRoot on history-list successor, disconnected target in move(), dialog activeElement in focusLost().
  const focusHost = {
    addController() {}, removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true),
    shadowRoot: null as unknown as ShadowRoot,
    ownerDocument: {
      defaultView: { customElements: { whenDefined: async () => undefined } },
      activeElement: null,
      body: {},
    },
  } as unknown as ReactiveControllerHost & HTMLElement;
  const keeper = new LiveFocusKeeper(focusHost, () => false);
  const successor = (keeper as unknown as { successorOf(el: Element): (() => HTMLElement | null | undefined) | undefined })
    .successorOf({ closest: (sel: string) => (sel === '.history-list' ? {} : null), matches: () => false } as unknown as Element);
  assert.equal(successor?.(), undefined);
  const focusedWhile: boolean[] = [];
  for (const isConnected of [false, true]) await (keeper as unknown as { move(held: unknown): Promise<void> }).move({
    control: {}, visible: true, leaving: false,
    successor: () => ({ localName: 'button', matches: () => false, updateComplete: Promise.resolve(), isConnected, focus() { focusedWhile.push(isConnected); } }),
  });
  assert.deepEqual(focusedWhile, [true], 'only a successor that is still there takes focus');
  Object.defineProperty(focusHost, 'shadowRoot', {
    value: { activeElement: { matches: (sel: string) => sel.includes('history') } },
    configurable: true,
  });
  assert.equal((keeper as unknown as { focusLost(): boolean }).focusLost(), true);

  // normalizeBaseUrl with non-string throws TypeError; safeJsonFetch repeated network TypeError throws OpenDataError.
  assert.throws(() => normalizeBaseUrl(123, 'provider'), TypeError);
  await assert.rejects(
    safeJsonFetch('https://api.worldbank.org/x', {
      allowedHosts: ['api.worldbank.org'],
      maxBytes: 1024,
      timeoutMs: 1000,
      signal: new AbortController().signal,
      fetch: (async () => { throw new TypeError('dns failed'); }) as typeof fetch,
    }),
    /could not be reached/u,
  );
});
