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
/** A fresh `lr-gen-view`, whose own default catalog is not lyra-gen's catalog module. */
const own = (): HTMLElement & { catalog: LyraGenCatalog } => document.createElement('lr-gen-view') as HTMLElement & { catalog: LyraGenCatalog };

function dashboard(catalog: LyraGenCatalog): LiveWireEvent {
  return { type: 'dashboard', title: 'Board', view: { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text: 'Sunny' } } } as LiveWireEvent;
}

async function mount(transport: ReturnType<typeof fakeTransport>, extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport} .catalog=${extra.catalog} .history=${extra.history}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

describe('lr-live-chat lazy parts', () => {
  it('registers the layout on first render and nothing the view does not show', async () => {
    expect(defined('lr-split-panel')).to.equal(false);
    const element = await mount(fakeTransport({ turns: [] }));
    await registered('lr-split-panel', 'lr-icon-button');
    await elementUpdated(element);
    for (const tag of ['lr-details', 'lr-export-button', 'lr-select', 'lr-input', 'lr-checkbox', 'lr-dialog', 'lr-segmented', 'lr-gen-view']) expect(defined(tag), tag).to.equal(false);
    expect(requested('/lyra-gen/src/persistence.ts')).to.equal(false);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
    expect(requested('/overlays/dialog/confirm.js')).to.equal(false);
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
    expect(element.shadowRoot?.querySelector('[part~="history"]') === null).to.equal(true);
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await registered('lr-dialog');
    await waitFor(element, '[data-delete="conv-00000001"]');
    expect(requested('/overlays/dialog/confirm.js')).to.equal(false);
    element.shadowRoot?.querySelector<HTMLElement>('[data-delete="conv-00000001"]')?.click();
    await waitUntil(() => document.querySelector('lr-dialog') !== null, 'confirmation shown', { timeout: 5000 });
    expect(requested('/overlays/dialog/confirm.js')).to.equal(true);
    const confirmation = document.querySelector<HTMLElement & { open: boolean }>('lr-dialog');
    if (confirmation) confirmation.open = false;
  });

  it('renders a host catalog without ever loading the default catalog', async () => {
    await import('@aceshooting/lyra-gen/gen-view.js');
    const catalog = own().catalog;
    const element = await mount(fakeTransport({ turns: [[dashboard(catalog), doneEvent('Weather', 'Here.')]] }), { catalog });
    await sendAndWait(element, 'Weather');
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    expect((element.liveView as unknown as { catalog: LyraGenCatalog }).catalog === catalog).to.equal(true);
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
  });

  it('shows a placeholder, then the view with the default catalog loaded on first use', async () => {
    // lyra-gen names its live preset after the base catalog that lr-gen-view (loaded by the last test) defaults to.
    const base = own().catalog;
    const ref = { id: `${base.id}+dashboard/live`, version: base.version } as LyraGenCatalog;
    expect(requested(DEFAULT_CATALOG)).to.equal(false);
    const element = await mount(fakeTransport({ turns: [[dashboard(ref), doneEvent('Weather', 'Here.')]] }));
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
});
