import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import { browserTransport } from '@aceshooting/lyra-live/browser-transport.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { dashboardFileName } from '@aceshooting/lyra-live/live-chat-save.js';
import type { LiveTransportConfig } from '@aceshooting/lyra-live/transports.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, openSettings, providerFetch, sendAndWait, serverConfig, submit, textStream, waitFor } from './fake-transport.js';

type Dialog = HTMLElement & { open: boolean; updateComplete: Promise<unknown> };

const shadow = <T extends HTMLElement = HTMLElement>(element: LyraLiveChatElement, selector: string): T | null => element.shadowRoot?.querySelector<T>(selector) ?? null;
const view = (text: string) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text } });
const NAMESPACE = 'lyra-live-layout';

/** A server transport whose configuration answers 401 until `allow()`. */
function lockedTransport(): ReturnType<typeof fakeTransport> & { allow(): void } {
  let allowed = false;
  const transport = fakeTransport({ turns: [[{ type: 'text', text: 'Hi' }, doneEvent('Hello', 'Hi')]] });
  transport.config = async (): Promise<LiveTransportConfig> => {
    if (!allowed) throw Object.assign(new Error('unauthorized'), { code: 'unauthorized' });
    return serverConfig([{ id: 'model-a', label: 'Model A' }]);
  };
  return Object.assign(transport, { allow: () => { allowed = true; } });
}

async function dialogOpen(element: LyraLiveChatElement, part: string, open: boolean): Promise<Dialog> {
  await waitFor(element, `[part~="${part}"]`);
  const dialog = shadow<Dialog>(element, `[part~="${part}"]`)!;
  await waitUntil(() => customElements.get('lr-dialog') !== undefined && dialog.open === open, `${part} ${open ? 'open' : 'closed'}`, { timeout: 5000 });
  await dialog.updateComplete;
  return dialog;
}

describe('lr-live-chat layout', () => {
  before(loadDeferredParts);
  afterEach(() => createKeyStorage({ namespace: NAMESPACE }).forget('openai'));

  it('puts the mode switch in the top row beside New conversation and switches modes', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [] })}></lr-live-chat>`);
    await waitFor(element, '[part~="header"] [data-control="mode"]');
    const header = shadow(element, '[part~="header"]')!;
    expect(header.querySelector('[data-action="reset"]') !== null).to.equal(true);
    const modes = shadow<HTMLElement & { value: string; updateComplete: Promise<unknown> }>(element, '[data-control="mode"]')!;
    await customElements.whenDefined('lr-segmented');
    await modes.updateComplete;
    expect(modes.value).to.equal('server');
    expect(modes.getAttribute('label')).to.equal('Mode');
    const segments = [...(modes.shadowRoot?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    expect(segments.map(node => node.textContent?.trim())).to.deep.equal(['Demo', 'Hosted']);
    const changed = oneEvent(element, 'lr-live-mode-change');
    segments[0]?.click();
    expect((await changed).detail).to.deep.equal({ mode: 'scripted' });
    expect(element.mode).to.equal('scripted');
  });

  it('shows no mode switch for a single mode and no Settings in scripted mode', async () => {
    const tree = { start: 's', steps: { s: { id: 's', copy: 'Pick', choices: [{ id: 'x', next: 'a', copy: 'Show sales' }, { id: 'y', next: 'b', copy: 'Show costs' }] }, a: { id: 'a', choices: [] }, b: { id: 'b', choices: [] } } };
    const transport = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: () => ({ reply: 'R', title: 'T', view: null }) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '.chips');
    expect(shadow(element, '[data-control="mode"]') === null).to.equal(true);
    expect(shadow(element, '[data-action="settings"]') === null).to.equal(true);
    // Scripted choices are the composer card's top row; nothing sits between the transcript and the composer.
    expect(shadow(element, '[part~="composer"] > .composer-top[slot="chips"] .chips') !== null).to.equal(true);
    expect(shadow(element, '.viewport')?.nextElementSibling?.matches('[part~="notices"]')).to.equal(true);
  });

  it('puts compact pickers in the composer toolbar, the data note under it, and no Settings in server mode', async () => {
    const config = serverConfig([{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }, { id: 'model-b', label: 'Model B' }]);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${fakeTransport({ config, turns: [] })}></lr-live-chat>`);
    await waitFor(element, '[part~="composer"] > [part~="pickers"] [data-control="model"]');
    const composer = composerOf(element);
    expect([composer.getAttribute('toolbar-placement'), composer.getAttribute('actions-layout')]).to.deep.equal(['actions', 'below']);
    expect(shadow(element, '[part~="pickers"]')?.getAttribute('slot')).to.equal('toolbar');
    const model = shadow(element, '[data-control="model"]')!;
    expect([model.getAttribute('label'), model.getAttribute('label-display')]).to.deep.equal(['Model', 'hidden']);
    expect(shadow(element, '[data-control="effort"] > .picker-label[slot="start"]')?.textContent).to.equal('Effort');
    expect(shadow(element, '[part~="composer"] + [part~="data-note"]')?.textContent).to.equal('Questions and tool results are sent to Fake AI.');
    expect(shadow(element, '[part~="notices"] [data-notice="data"]') === null).to.equal(true);
    expect(shadow(element, '[data-action="settings"]') === null).to.equal(true);
    expect(shadow(element, '[data-action="reset"]')?.getAttribute('appearance')).to.equal('outlined');
  });

  it('opens Settings on its own once when a key is missing and highlights the button until one is saved', async () => {
    const transport = browserTransport({ presets: ['openai'], keys: createKeyStorage({ namespace: NAMESPACE }), catalog: initialCatalog, fetch: providerFetch([textStream('Hi.')]) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await dialogOpen(element, 'settings-dialog', true);
    expect(shadow(element, '[part~="settings-dialog"] [data-control="key"]') !== null).to.equal(true);
    expect(shadow(element, '[data-notice="key-needed"]')?.textContent).to.equal('Add an API key in Settings to start.');
    expect(shadow(element, '[data-action="settings"]')?.getAttribute('appearance')).to.equal('accent');
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(true);
    shadow(element, '[data-action="settings-done"]')?.click();
    await dialogOpen(element, 'settings-dialog', false);
    // Re-rendering does not undo the dismissal.
    element.requestUpdate();
    await elementUpdated(element);
    expect(shadow<Dialog>(element, '[part~="settings-dialog"]')?.open).to.equal(false);
    await openSettings(element);
    await dialogOpen(element, 'settings-dialog', true);
    await sendKeys({ press: 'Escape' });
    await dialogOpen(element, 'settings-dialog', false);
    await openSettings(element);
    const input = shadow<HTMLElement & { value: string }>(element, '[data-control="key"]')!;
    await elementUpdated(input);
    input.value = 'test-key-not-real';
    shadow(element, '[data-control="save-key"]')?.click();
    await waitFor(element, '[data-control="forget"]');
    await waitUntil(() => shadow(element, '[data-notice="key-needed"]') === null, 'key notice gone');
    expect(shadow(element, '[data-action="settings"]')?.getAttribute('appearance')).to.equal('outlined');
  });

  it('blocks the chat with a modal sign-in dialog; Cancel switches to scripted mode when offered', async () => {
    const transport = lockedTransport();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .transport=${transport}><p slot="auth" id="login">Password form</p></lr-live-chat>`);
    const dialog = await dialogOpen(element, 'auth-dialog', true);
    expect(dialog.getAttribute('label')).to.equal('Sign in');
    expect(shadow(element, '[part~="auth-dialog"] [part~="auth"] slot[name="auth"]') !== null).to.equal(true);
    expect((shadow(element, 'slot[name="auth"]') as HTMLSlotElement).assignedElements()[0]?.id).to.equal('login');
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(true);
    const changed = oneEvent(element, 'lr-live-mode-change');
    shadow(element, '[data-action="sign-in-cancel"]')?.click();
    expect((await changed).detail).to.deep.equal({ mode: 'scripted' });
    await dialogOpen(element, 'auth-dialog', false);
    expect(shadow(element, '[part~="auth-prompt"]') === null).to.equal(true);
  });

  it('without scripted mode, Escape closes sign-in, keeps the composer disabled and Sign in reopens it', async () => {
    const transport = lockedTransport();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await dialogOpen(element, 'auth-dialog', true);
    await sendKeys({ press: 'Escape' });
    await dialogOpen(element, 'auth-dialog', false);
    expect(element.mode).to.equal('server');
    await waitFor(element, '[part~="auth-prompt"] [data-action="sign-in"]');
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(true);
    shadow(element, '[data-action="sign-in"]')?.click();
    await dialogOpen(element, 'auth-dialog', true);
    transport.allow();
    element.retry();
    await dialogOpen(element, 'auth-dialog', false);
    await waitUntil(() => shadow(element, '[part~="auth"]') === null && shadow(element, '[part~="auth-prompt"]') === null, 'signed in');
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(false);
    await sendAndWait(element, 'Hello');
  });

  it('offers Save dashboard beside Export only with a dashboard; lr-live-save can cancel the download', async () => {
    const turns: LiveWireEvent[][] = [[{ type: 'dashboard', title: 'Sales by region', view: view('Sales') } as LiveWireEvent, doneEvent('Q', 'A')]];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns })}></lr-live-chat>`);
    await waitFor(element, 'lr-export-button');
    expect(shadow(element, '[data-action="save"]') === null).to.equal(true);
    await sendAndWait(element, 'Q');
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    const save = shadow(element, '[part~="save"]')!;
    expect(save.nextElementSibling?.localName).to.equal('lr-export-button');
    expect(save.textContent?.trim()).to.equal('Save dashboard');
    const created: Blob[] = [];
    const original = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => { created.push(blob as Blob); return 'blob:test'; };
    try {
      element.addEventListener('lr-live-save', event => event.preventDefault(), { once: true });
      const vetoed = oneEvent(element, 'lr-live-save');
      save.click();
      const detail = (await vetoed).detail as { title: string; view: { root: { text: string } } };
      expect(detail.title).to.equal('Sales by region');
      expect(detail.view.root.text).to.equal('Sales');
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(created.length).to.equal(0);
      save.click();
      await waitUntil(() => created.length === 1, 'one download', { timeout: 5000 });
      expect(created[0]?.type).to.equal('application/json');
      const saved = JSON.parse(await created[0]!.text()) as { format: string; version: number; title: string; dataSources: unknown[]; view: { root: { text: string } } };
      expect([saved.format, saved.version, saved.title, saved.dataSources.length, saved.view.root.text]).to.deep.equal(['lyra-dashboard', 1, 'Sales by region', 0, 'Sales']);
    } finally {
      URL.createObjectURL = original;
    }
    element.reset();
    await elementUpdated(element);
    expect(shadow(element, '[data-action="save"]') === null).to.equal(true);
  });

  it('names saved files after the title', () => {
    expect(dashboardFileName('Sales by Region, 2026!')).to.equal('sales-by-region-2026.lyra-dashboard.json');
    expect(dashboardFileName('Ventes à Paris')).to.equal('ventes-à-paris.lyra-dashboard.json');
    expect(dashboardFileName('  ')).to.equal('dashboard.lyra-dashboard.json');
  });

  it('sends with the model picked in the composer toolbar', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'Hi' }, doneEvent('Hello', 'Hi')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    const turn = oneEvent(element, 'lr-live-turn');
    await submit(element, 'Hello');
    await turn;
    expect(transport.requests[0]?.model).to.equal('model-a');
  });

  it('formats numeric columns for the locale with aligned decimals, right-aligned, uncaptioned without a tool label', async () => {
    const result = { columns: ['region', 'year', 'revenue'], rows: [['Nord', 2024, 3270986.56], ['Sud', 2025, 2140551.1], ['Est', 2025, null]] };
    const turn = [{ type: 'tool', id: 't1', name: 'sql', state: 'done', input: {}, result } as LiveWireEvent, doneEvent('Q', 'A')];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" lang="en-IN" .catalog=${initialCatalog}
      .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [turn] })}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[part~="data"] table');
    const cells = [...(element.shadowRoot?.querySelectorAll('[part~="data"] tbody tr:first-child td') ?? [])];
    const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect(cells.map(cell => cell.textContent)).to.deep.equal(['Nord', '2024', money.format(3270986.56)]);
    expect(shadow(element, '[part~="data"] tbody tr:nth-child(2) td:last-child')?.textContent).to.equal(money.format(2140551.1));
    expect(cells.map(cell => cell.hasAttribute('data-numeric'))).to.deep.equal([false, true, true]);
    expect(getComputedStyle(cells[2]!).textAlign).to.equal('end');
    expect(shadow(element, '[part~="data"] caption') === null).to.equal(true);
    expect(shadow(element, '[part~="data"]')?.getAttribute('aria-label')).to.equal('Data canvas');
    expect(shadow(element, '.canvas-actions lr-export-button') !== null).to.equal(true);
  });
});
