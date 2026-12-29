import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, memoryStore, sendAndWait, serverConfig, waitFor } from './fake-transport.js';

// Tests share one page and run in order: each lazy part must still be unloaded when its test starts.
const requested = (path: string): boolean => performance.getEntriesByType('resource').some(entry => entry.name.includes(path));
const defined = (tag: string): boolean => customElements.get(tag) !== undefined;
const registered = (...tags: string[]): Promise<unknown> => Promise.all(tags.map(tag => customElements.whenDefined(tag)));
const DEFAULT_CATALOG = '/lyra-gen/src/live-dashboard-catalog.ts';
const DEFAULT_CATALOG_REF = { id: 'lyra-reviewed+dashboard/live', version: '1' } as LyraGenCatalog;
/** A minimal host catalog built without importing lyra-gen's default catalog modules. */
async function hostCatalog(): Promise<LyraGenCatalog> {
  const { createTypedCatalog } = await import('@aceshooting/lyra-gen/typed-catalog.js');
  return createTypedCatalog({
    id: 'host-lazy-test',
    version: '1',
    components: {
      text: { tag: 'p', properties: {}, text: true },
    },
    actions: {},
  }).catalog;
}

function dashboard(catalog: LyraGenCatalog): LiveWireEvent {
  return { type: 'dashboard', title: 'Board', view: { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text: 'Sunny' } } } as LiveWireEvent;
}

async function mount(transport: ReturnType<typeof fakeTransport>, extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport} .catalog=${extra.catalog} .history=${extra.history} .examples=${extra.examples ?? []}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

describe('lr-live-chat lazy parts', () => {
  it('registers the layout on first render and nothing the view does not show', async () => {
    expect(defined('lr-split-panel')).to.equal(false);
    const element = await mount(fakeTransport({ turns: [] }));
    await registered('lr-split-panel', 'lr-icon-button', 'lr-icon', 'lr-tooltip');
    await elementUpdated(element);
    for (const tag of [
      'lr-button', 'lr-chat-message', 'lr-copy-button', 'lr-typing-indicator', 'lr-suggestion-chips',
      'lr-details', 'lr-export-button', 'lr-select', 'lr-input', 'lr-checkbox', 'lr-dialog', 'lr-segmented', 'lr-gen-view',
    ]) expect(defined(tag), tag).to.equal(false);
    expect(requested('/lyra-gen/src/persistence.ts')).to.equal(false);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
    expect(requested('/overlays/dialog/confirm.js')).to.equal(false);
    expect(requested('/live-chat-activity.ts')).to.equal(false);
  });

  it('registers suggestion chips on first render when examples are supplied', async () => {
    expect(defined('lr-suggestion-chips')).to.equal(false);
    await mount(fakeTransport({ turns: [] }), { examples: ['Show weather'] });
    await registered('lr-suggestion-chips');
    expect(defined('lr-suggestion-chips')).to.equal(true);
  });

  it('registers the composer pickers once a configuration offers models, without the settings dialog or its fields', async () => {
    const element = await mount(fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'A' }, { id: 'model-b', label: 'B' }]), turns: [] }));
    await waitFor(element, '[part~="composer"] [data-control="model"]');
    await registered('lr-select', 'lr-option');
    expect(element.shadowRoot?.querySelector('[data-action="settings"]') === null).to.equal(true);
    for (const tag of ['lr-dialog', 'lr-input', 'lr-checkbox']) expect(defined(tag), tag).to.equal(false);
  });

  it('loads the history dialog on first open and the confirmation on first delete', async () => {
    const summary = { conversationId: 'conv-00000001', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', mode: 'hosted' as const, provider: 'fake', model: 'model-a', firstPrompt: 'Hello', turns: 1 };
    const element = await mount(fakeTransport({ turns: [] }), { history: memoryStore([summary]) });
    await waitFor(element, '[data-action="history"]');
    expect(requested('/live-chat-history.ts')).to.equal(false);
    expect(element.shadowRoot?.querySelector('[part~="history"]') === null).to.equal(true);
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await registered('lr-dialog');
    await waitFor(element, '[data-delete="conv-00000001"]');
    expect(requested('/live-chat-history.ts')).to.equal(true);
    expect(requested('/overlays/dialog/confirm.js')).to.equal(false);
    element.shadowRoot?.querySelector<HTMLElement>('[data-delete="conv-00000001"]')?.click();
    await waitUntil(() => document.querySelector('lr-dialog') !== null, 'confirmation shown', { timeout: 5000 });
    expect(requested('/overlays/dialog/confirm.js')).to.equal(true);
    const confirmation = document.querySelector<HTMLElement & { open: boolean }>('lr-dialog');
    if (confirmation) confirmation.open = false;
  });

  it('discards a pending history open on reconnect or store replacement and lists only once on retry', async () => {
    const store = memoryStore();
    let lists = 0;
    store.list = async () => { lists++; return []; };
    const element = await mount(fakeTransport({ turns: [] }), { history: store });
    await waitFor(element, '[data-action="history"]');
    const open = (): void => element.shadowRoot!.querySelector<HTMLElement>('[data-action="history"]')!.click();
    const parent = element.parentNode!;
    open();
    element.remove();
    parent.appendChild(element);
    await elementUpdated(element);
    await import('../../src/live-chat-history.js');
    expect(lists).to.equal(0);
    open();
    element.history = { ...store };
    await elementUpdated(element);
    await import('../../src/live-chat-history.js');
    expect(lists).to.equal(0);
    open();
    open();
    await waitFor(element, '.history-empty');
    expect(lists).to.equal(1);
  });

  it('reports a failed history load and clears the error when the reader tries again', async () => {
    const element = await mount(fakeTransport({ turns: [] }), { history: memoryStore() });
    await waitFor(element, '[data-action="history"]');
    const trigger = element.shadowRoot!.querySelector<HTMLElement>('[data-action="history"]')!;
    const loader = element as unknown as { loadHistory(): Promise<unknown> };
    const load = loader.loadHistory;
    loader.loadHistory = async () => { throw new Error('module unavailable'); };
    const failed = oneEvent(element, 'lr-live-error');
    trigger.click();
    expect((await failed).detail.code).to.equal('failed');
    await waitFor(element, '[part~="error"]');
    loader.loadHistory = load;
    trigger.click();
    await waitFor(element, '.history-empty');
    expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
  });

  it('renders a host catalog without ever loading the default catalog', async () => {
    const catalog = await hostCatalog();
    const element = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Weather', 'Here.')]] }), { catalog });
    await sendAndWait(element, 'Weather');
    await registered('lr-chat-message', 'lr-copy-button');
    expect(requested('/live-chat-activity.ts')).to.equal(true);
    expect(defined('lr-thinking-panel')).to.equal(false);
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    expect((element.liveView as unknown as { catalog: LyraGenCatalog }).catalog === catalog).to.equal(true);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
    expect(requested('/lyra-gen/src/catalog.ts')).to.equal(false);
  });

  it('loads a lazy LiveCatalogSource loader function on first need, deduplicates calls, and guards disconnect/errors', async () => {
    const catalog = await hostCatalog();
    let calls = 0;
    let resolveCatalog!: (value: LyraGenCatalog) => void;
    const lazyLoader = (): Promise<LyraGenCatalog> => {
      calls += 1;
      return new Promise<LyraGenCatalog>(resolve => { resolveCatalog = resolve; });
    };
    const element = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Weather', 'Here.')]] }), { catalog: lazyLoader });
    expect(calls, 'loader is not invoked on mount before first need').to.equal(0);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);

    const shown = oneEvent(element, 'lr-live-dashboard');
    const turn = sendAndWait(element, 'Weather');
    await shown;
    await element.updateComplete;
    expect(calls, 'loader is invoked once across loadAhead and view render').to.equal(1);
    expect(element.shadowRoot?.querySelector('[data-view-pending]') !== null).to.equal(true);
    resolveCatalog(catalog);
    await turn;
    await waitUntil(() => element.liveView !== null, 'view rendered with lazy catalog', { timeout: 5000 });
    expect((element.liveView as unknown as { catalog: LyraGenCatalog }).catalog === catalog).to.equal(true);
    expect(calls).to.equal(1);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);

    // Sync loader function works too.
    let syncCalls = 0;
    const syncElement = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Sync', 'Here.')]] }), {
      catalog: () => { syncCalls += 1; return catalog; },
    });
    expect(syncCalls).to.equal(0);
    await sendAndWait(syncElement, 'Sync');
    await waitUntil(() => syncElement.liveView !== null, 'sync lazy catalog rendered', { timeout: 5000 });
    expect((syncElement.liveView as unknown as { catalog: LyraGenCatalog }).catalog === catalog).to.equal(true);
    expect(syncCalls).to.equal(1);

    // A loader that rejects shows an error and can be replaced with a working loader; disconnect during pending load stays silent.
    let rejectPending!: (reason?: unknown) => void;
    const disconnected = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Drop', 'Here.')]] }), {
      catalog: () => new Promise<LyraGenCatalog>((_resolve, reject) => { rejectPending = reject; }),
    });
    const disconnectedErrors: string[] = [];
    disconnected.addEventListener('lr-live-error', event => disconnectedErrors.push((event as CustomEvent<{ code: string }>).detail.code));
    const dropShown = oneEvent(disconnected, 'lr-live-dashboard');
    void sendAndWait(disconnected, 'Drop');
    await dropShown;
    disconnected.remove();
    rejectPending(new Error('offline'));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(disconnectedErrors).to.deep.equal([]);

    const failing = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Fail', 'Here.')]] }), {
      catalog: async () => { throw new Error('chunk failed'); },
    });
    const failError = oneEvent(failing, 'lr-live-error');
    await sendAndWait(failing, 'Fail');
    expect((await failError as CustomEvent<{ code: string }>).detail.code).to.equal('failed');
    failing.catalog = async () => catalog;
    await waitUntil(() => failing.liveView !== null, 'replaced lazy catalog recovers view', { timeout: 5000 });
    expect((failing.liveView as unknown as { catalog: LyraGenCatalog }).catalog === catalog).to.equal(true);
  });

  it('shows a placeholder, then the view with the default catalog loaded on first use', async () => {
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
    const element = await mount(fakeTransport({ turns: [[dashboard(DEFAULT_CATALOG_REF), doneEvent('Weather', 'Here.')]] }));
    const shown = oneEvent(element, 'lr-live-dashboard');
    const turn = sendAndWait(element, 'Weather');
    await shown;
    await element.updateComplete;
    const pending = element.shadowRoot?.querySelector('[data-view-pending]');
    expect(pending?.getBoundingClientRect().height ?? 0).to.be.greaterThan(0);
    await turn;
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    expect(requested(DEFAULT_CATALOG)).to.equal(true);
    expect(requested('/lyra-gen/src/catalog.ts')).to.equal(false);
    const { liveDashboardCatalog } = await import('@aceshooting/lyra-gen/live-dashboard-catalog.js');
    expect((element.liveView as unknown as { catalog: LyraGenCatalog }).catalog === liveDashboardCatalog).to.equal(true);
    expect(element.shadowRoot?.querySelector('[data-view-pending]') === null).to.equal(true);
  });

  it('registers mode switch, compact overflow menu, and browser-mode key controls on first render', async function () {
    this.timeout(30_000);
    for (const tag of ['lr-segmented', 'lr-dropdown', 'lr-dropdown-item', 'lr-input', 'lr-checkbox']) {
      expect(defined(tag), tag).to.equal(false);
    }
    const summary = {
      conversationId: 'conv-00000002',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      mode: 'hosted' as const,
      provider: 'fake',
      model: 'model-a',
      firstPrompt: 'Compact',
      turns: 1,
    };
    const element = await fixture<LyraLiveChatElement>(html`
      <lr-live-chat
        style="display: block; width: 320px;"
        mode="browser"
        storage-namespace="lyra-live-lazy-test"
        remember-key
        .modes=${['server', 'browser']}
        .history=${memoryStore([summary])}
      ></lr-live-chat>
    `);
    await elementUpdated(element);
    await registered('lr-segmented', 'lr-dropdown', 'lr-dropdown-item', 'lr-input', 'lr-checkbox');
    for (const tag of ['lr-segmented', 'lr-dropdown', 'lr-dropdown-item', 'lr-input', 'lr-checkbox']) {
      expect(defined(tag), tag).to.equal(true);
    }
  });
});
