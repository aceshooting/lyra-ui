import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { withClipboard } from '../../../lyra-ui/test/clipboard.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenNode } from '@aceshooting/lyra-gen/types.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import { browserTransport } from '@aceshooting/lyra-live/browser-transport.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { saveDashboard } from '@aceshooting/lyra-live/live-chat-save.js';
import type { LiveTransportConfig } from '@aceshooting/lyra-live/transports.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, memoryStore, openSettings, providerFetch, sendAndWait, serverConfig, submit, textStream, waitFor } from './fake-transport.js';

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

  it('takes the composer radius on the composer part', async () => {
    const root = await fixture<HTMLElement>(html`<div><style>.themed::part(composer) { --lr-live-chat-composer-radius: 7px; }</style>
      <lr-live-chat class="themed" .transport=${fakeTransport({ turns: [] })}></lr-live-chat></div>`);
    const element = root.querySelector<LyraLiveChatElement>('lr-live-chat')!;
    await waitFor(element, '[part~="composer"]');
    expect(getComputedStyle(shadow(element, '[part~="composer"]')!).getPropertyValue('--lr-chat-composer-radius').trim()).to.equal('7px');
  });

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

  it('puts header-start content first in the top bar', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [] })}><strong slot="header-start">Sales</strong></lr-live-chat>`);
    await waitFor(element, '[data-control="mode"]');
    const slot = shadow<HTMLSlotElement>(element, '[part~="header"] slot[name="header-start"]')!;
    expect(slot.assignedElements().map(node => node.textContent)).to.deep.equal(['Sales']);
    expect(slot.parentElement?.firstElementChild === slot).to.equal(true);
    const title = element.querySelector('strong')!.getBoundingClientRect();
    expect(title.right <= shadow(element, '[data-control="mode"]')!.getBoundingClientRect().left).to.equal(true);
  });

  it('keeps one top bar row when narrow: short mode labels and Save, Export and History in a More menu', async () => {
    const turns: LiveWireEvent[][] = [[{ type: 'dashboard', title: 'Sales by region', view: view('Sales') } as LiveWireEvent, doneEvent('Q', 'A')]];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" narrow-layout="stacked" .modes=${['scripted', 'browser', 'server']} .history=${memoryStore()} .exportFormats=${['csv', 'json', 'png']} .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns })}></lr-live-chat>`);
    element.style.inlineSize = '320px';
    await waitFor(element, '[data-action="more"]');
    await sendAndWait(element, 'Q');
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    expect(['save', 'history'].map(name => shadow(element, `[part~="header"] [data-action="${name}"]:not([slot])`) === null)).to.deep.equal([true, true]);
    expect(shadow(element, '[part~="header"] lr-export-button') === null).to.equal(true);
    const modes = shadow<HTMLElement & { updateComplete: Promise<unknown> }>(element, '[data-control="mode"]')!;
    await customElements.whenDefined('lr-segmented');
    await modes.updateComplete;
    const browser = modes.shadowRoot!.querySelectorAll<HTMLElement>('[role="radio"]')[1]!;
    expect([browser.textContent?.trim(), browser.getAttribute('aria-label')]).to.deep.equal(['API key', 'Your API key']);
    const top = (selector: string): number => shadow(element, selector)!.getBoundingClientRect().top;
    expect(Math.abs(top('[data-control="mode"]') - top('[data-action="more"]')) < 8).to.equal(true);
    // Symmetric padding, one shared height: every control is centered on the row.
    const rect = (selector: string): DOMRect => shadow(element, selector)!.getBoundingClientRect();
    const bar = rect('[part~="header"]');
    const centers = ['[data-control="mode"]', '[data-action="reset"]', '[data-action="more"]'].map(selector => rect(selector).top + rect(selector).height / 2);
    expect(centers.every(center => Math.abs(center - centers[0]!) < 1)).to.equal(true);
    expect(Math.abs(rect('[data-control="mode"]').height - rect('[data-action="reset"]').height) < 1).to.equal(true);
    const borderBottom = Number.parseFloat(getComputedStyle(shadow(element, '[part~="header"]')!).borderBlockEndWidth);
    expect(Math.abs((rect('[data-action="reset"]').top - bar.top) - (bar.bottom - borderBottom - rect('[data-action="reset"]').bottom)) < 1).to.equal(true);
    const items = [...element.shadowRoot!.querySelectorAll<HTMLElement & { value: string }>('[part~="more"] > lr-dropdown-item')];
    expect(items.map(item => item.value)).to.deep.equal(['save', 'export', 'history']);
    expect([...items[1]!.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim()).to.equal('Export data');
    const formats = [...items[1]!.querySelectorAll<HTMLElement & { value: string }>('lr-dropdown-item[slot="submenu"]')];
    expect(formats.map(item => [item.value, item.textContent])).to.deep.equal([['export:csv', 'CSV'], ['export:json', 'JSON'], ['export:png', 'PNG']]);
    const exported = oneEvent(element, 'lr-live-export');
    element.addEventListener('lr-live-export', event => event.preventDefault(), { once: true });
    shadow(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: formats[1] } }));
    expect((await exported).detail).to.deep.equal({ format: 'json' });
    const saved = oneEvent(element, 'lr-live-save');
    element.addEventListener('lr-live-save', event => event.preventDefault(), { once: true });
    shadow(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: items[0] } }));
    expect((await saved).detail.title).to.equal('Sales by region');
    shadow(element, '[part~="more"]')!.dispatchEvent(new CustomEvent('lr-select', { detail: { item: items[2] } }));
    await dialogOpen(element, 'history', true);
    // Without a store and a dashboard there is nothing left to offer.
    element.history = undefined;
    await elementUpdated(element);
    expect([...element.shadowRoot!.querySelectorAll<HTMLElement & { value: string }>('[part~="more"] > lr-dropdown-item')].map(item => item.value)).to.deep.equal(['save', 'export']);
    element.reset();
    await waitUntil(() => shadow(element, '[data-action="more"]') === null, 'empty More menu dropped');
    element.history = memoryStore();
    await waitFor(element, '[data-action="more"]');
    element.style.inlineSize = '1200px';
    await waitUntil(() => shadow(element, '[data-action="more"]') === null, 'wide bar drops the More menu');
    expect(shadow(element, '[part~="header"] [data-action="history"]') !== null).to.equal(true);
  });

  it('shows no mode switch for a single mode and no Settings in scripted mode', async () => {
    const tree = { start: 's', steps: { s: { id: 's', copy: 'Pick', choices: [{ id: 'x', next: 'a', copy: 'Show sales' }, { id: 'y', next: 'b', copy: 'Show costs' }] }, a: { id: 'a', choices: [] }, b: { id: 'b', choices: [] } } };
    const transport = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: () => ({ reply: 'R', title: 'T', view: null }) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '.chips');
    expect(shadow(element, '[data-control="mode"]') === null).to.equal(true);
    expect(shadow(element, '[data-action="settings"]') === null).to.equal(true);
    // Scripted choices are the transcript's last row; the composer holds only the input.
    expect(shadow(element, '.viewport > .transcript-chips .chips') !== null).to.equal(true);
    expect(shadow(element, '[part~="composer"] .chips') === null).to.equal(true);
    expect(shadow(element, '.viewport')?.nextElementSibling?.firstElementChild?.matches('[part~="notices"]')).to.equal(true);
  });

  it('keeps the scripted bar (Back, Start over, modes, actions, More) on one centered row at 320px', async () => {
    const tree = { start: 's', steps: { s: { id: 's', copy: 'Pick', choices: [{ id: 'x', next: 'a', copy: 'Show sales' }, { id: 'y', next: 'b', copy: 'Show costs' }] }, a: { id: 'a', choices: [] }, b: { id: 'b', choices: [] } } };
    const transport = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: () => ({ reply: 'R', title: 'T', view: null }) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .modes=${['scripted', 'browser', 'server']} .history=${memoryStore()} .transport=${transport}></lr-live-chat>`);
    element.style.inlineSize = '320px';
    await waitFor(element, '[data-action="more"]');
    await customElements.whenDefined('lr-segmented');
    await customElements.whenDefined('lr-icon-button');
    const controls = ['[data-action="back"]', '[data-action="restart"]', '[data-control="mode"]', '[data-action="reset"]', '[data-action="more"]'];
    await waitUntil(() => controls.every(selector => shadow(element, selector)!.getBoundingClientRect().height > 0), 'bar rendered');
    const centers = controls.map(selector => { const box = shadow(element, selector)!.getBoundingClientRect(); return box.top + box.height / 2; });
    expect(centers.every(center => Math.abs(center - centers[0]!) < 1)).to.equal(true);
    expect(shadow(element, '[part~="header"]')!.scrollWidth <= shadow(element, '[part~="header"]')!.clientWidth).to.equal(true);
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
    const reset = shadow(element, '[part~="header"] lr-icon-button[data-action="reset"]')!;
    expect([reset.getAttribute('label'), reset.getAttribute('icon')]).to.deep.equal(['New conversation', 'add']);
    expect(shadow(element, `lr-tooltip[for="${reset.id}"][label-mode="none"]`)?.textContent).to.include('New conversation');
  });

  it('opens Settings on its own once when a key is missing and highlights the button until one is saved', async () => {
    const transport = browserTransport({ presets: ['openai'], keys: createKeyStorage({ namespace: NAMESPACE }), catalog: initialCatalog, fetch: providerFetch([textStream('Hi.')]) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await dialogOpen(element, 'settings-dialog', true);
    const keyField = shadow(element, '[part~="settings-dialog"] [data-control="key"]')!;
    // Initial focus lands on the API key field, not on Save key.
    await waitUntil(() => element.shadowRoot!.activeElement === keyField, 'key field focused');
    expect(shadow(element, '[data-notice="key-needed"]')?.textContent).to.equal('Add an API key in Settings to start.');
    expect(shadow(element, '[data-action="settings"]')?.hasAttribute('data-attention')).to.equal(true);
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
    expect(shadow(element, '[data-action="settings"]')?.hasAttribute('data-attention')).to.equal(false);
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

  it('offers Save dashboard in the top bar only with a dashboard; lr-live-save can cancel the download', async () => {
    const turns: LiveWireEvent[][] = [[{ type: 'dashboard', title: 'Sales by region', view: view('Sales') } as LiveWireEvent, doneEvent('Q', 'A')]];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns })}></lr-live-chat>`);
    await waitFor(element, '[data-action="reset"]');
    expect(shadow(element, '[data-action="save"]') === null && shadow(element, 'lr-export-button') === null).to.equal(true);
    await sendAndWait(element, 'Q');
    await waitUntil(() => element.liveView !== null, 'view shown', { timeout: 5000 });
    const save = shadow(element, '[part~="save"]')!;
    expect(save.closest('[part~="header"]') !== null && shadow(element, '[part~="header"] lr-export-button') !== null).to.equal(true);
    expect(save.getAttribute('label')).to.equal('Save dashboard');
    const end = [...save.parentElement!.children].filter(node => node.localName !== 'lr-tooltip').map(node => node.getAttribute('data-action') ?? node.localName);
    expect(end.slice(0, 3)).to.deep.equal(['reset', 'save', 'lr-export-button']);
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

  it('saves the complete dashboard, with the bindings and the component the canvas isolates', async () => {
    const children: readonly LyraGenNode[] = [
      { id: 'title', type: 'text', text: 'Sales' },
      { id: 'name', type: 'input', props: { label: 'Name', value: '' }, bindings: { value: '/name' } },
      { id: 'broken', type: 'no-such-role', props: { rows: [1, 2] } },
    ];
    const board = { ...view('Sales'), root: { id: 'root', type: 'stack', children } };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'dashboard', title: 'Sales', view: board as never }, doneEvent('Q', 'A')]] })}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    await waitUntil(() => element.liveView?.shadowRoot?.querySelector('[part~="isolated"]') !== null, 'isolated component shown', { timeout: 5000 });
    const created: Blob[] = [];
    const original = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => { created.push(blob as Blob); return 'blob:test'; };
    try {
      const event = oneEvent(element, 'lr-live-save');
      shadow(element, '[part~="save"]')!.click();
      expect((await event).detail.view.root.children).to.deep.equal(children);
      await waitUntil(() => created.length === 1, 'one download', { timeout: 5000 });
      expect((JSON.parse(await created[0]!.text()) as { view: { root: { children: unknown } } }).view.root.children).to.deep.equal(children);
      expect(shadow(element, '[part~="error"]') === null).to.equal(true);
    } finally {
      URL.createObjectURL = original;
    }
  });

  it('says so when a dashboard cannot be saved', async () => {
    const board = { ...view('Sales'), catalog: { id: 'other', version: '1' } };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'dashboard', title: 'Sales', view: board } as LiveWireEvent, doneEvent('Q', 'A')]] })}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[part~="save"]');
    shadow(element, '[part~="save"]')!.click();
    await waitFor(element, '[part~="error"]');
  });

  it('names saved files after the title', () => {
    const names: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { names.push(this.download); };
    try {
      for (const title of ['Sales by Region, 2026!', 'Ventes à Paris', '  ']) saveDashboard(view('Sales') as never, title, initialCatalog, document);
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
    expect(names).to.deep.equal(['sales-by-region-2026.lyra-dashboard.json', 'ventes-à-paris.lyra-dashboard.json', 'dashboard.lyra-dashboard.json']);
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

  it('puts replies in a start-side neutral bubble that --lr-live-chat-assistant-bubble-bg can unbox', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'Hi' }, doneEvent('Hello', 'Hi')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'Hello');
    const bubble = (role: string): HTMLElement => shadow(element, `lr-chat-message[message-role="${role}"]`)!.shadowRoot!.querySelector<HTMLElement>('[part~="bubble"]')!;
    const fill = (role: string): string => getComputedStyle(bubble(role)).backgroundColor;
    expect(fill('assistant')).to.not.equal('rgba(0, 0, 0, 0)');
    expect(fill('assistant')).to.not.equal(fill('user'));
    expect(getComputedStyle(bubble('assistant')).borderStartStartRadius).to.equal(getComputedStyle(bubble('user')).borderStartStartRadius);
    const viewport = shadow(element, '.viewport')!.getBoundingClientRect();
    const reply = bubble('assistant').getBoundingClientRect();
    expect(reply.left - viewport.left < viewport.right - reply.right).to.equal(true);
    element.style.setProperty('--lr-live-chat-assistant-bubble-bg', 'transparent');
    expect(fill('assistant')).to.equal('rgba(0, 0, 0, 0)');
  });

  it('gives each message a Copy action revealed on hover or keyboard focus that copies its plain text', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'Hi there' }, doneEvent('Hello', 'Hi there')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'Hello');
    const copies = [...element.shadowRoot!.querySelectorAll<HTMLElement & { value: string; updateComplete: Promise<unknown> }>('lr-chat-message > lr-copy-button[slot="actions"]')];
    expect(copies.map(copy => [copy.closest('lr-chat-message')!.getAttribute('message-role'), copy.value])).to.deep.equal([['user', 'Hello'], ['assistant', 'Hi there']]);
    await customElements.whenDefined('lr-copy-button');
    const reply = copies[1]!;
    await reply.updateComplete;
    if (matchMedia('(hover: hover)').matches) expect(getComputedStyle(reply).opacity).to.equal('0');
    const before = reply.getBoundingClientRect();
    await focusByKeyboard(reply);
    await waitUntil(() => getComputedStyle(reply).opacity === '1', 'keyboard focus reveals Copy');
    const after = reply.getBoundingClientRect();
    expect([after.top, after.left]).to.deep.equal([before.top, before.left]);
    const writes: string[] = [];
    await withClipboard({ async writeText(text: string) { writes.push(text); } }, async () => {
      const copied = oneEvent(reply, 'lr-copy');
      reply.click();
      await copied;
    });
    expect(writes).to.deep.equal(['Hi there']);
    await withClipboard({ async writeText() { throw new DOMException('Denied', 'NotAllowedError'); } }, async () => {
      const failed = oneEvent(reply, 'lr-copy-error');
      reply.click();
      await failed;
    });
    expect(element.shadowRoot!.textContent?.includes('Denied')).to.equal(false);
  });

  it('in an RTL page, messages, chips and the composer follow their own text direction', async () => {
    const question = 'How did revenue do this year?';
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'Revenue grew.' }, doneEvent(question, 'Revenue grew.')], [{ type: 'text', text: 'OK.' }, doneEvent('Q', 'OK.')]] });
    const page = await fixture<HTMLElement>(html`<div dir="rtl"><lr-live-chat mode="server" .examples=${[question]} .transport=${transport}></lr-live-chat></div>`);
    const element = page.querySelector('lr-live-chat')!;
    await waitFor(element, '.transcript-chips .chips');
    const chips = shadow(element, '.transcript-chips .chips')!;
    await customElements.whenDefined('lr-suggestion-chips');
    await waitUntil(() => chips.shadowRoot?.querySelector('[part="chip-label"]') !== null, 'chip label rendered');
    expect(getComputedStyle(chips.shadowRoot!.querySelector('[part="chip-label"]')!).unicodeBidi).to.equal('plaintext');
    expect(getComputedStyle(element).direction).to.equal('rtl');
    await sendAndWait(element, question);
    const bodies = [...element.shadowRoot!.querySelectorAll<HTMLElement>('lr-chat-message .text')];
    expect(bodies.map(body => [body.getAttribute('dir'), getComputedStyle(body).direction])).to.deep.equal([['auto', 'ltr'], ['auto', 'ltr']]);
    const composer = composerOf(element) as HTMLElement & { value: string; updateComplete: Promise<unknown> };
    composer.value = question;
    await composer.updateComplete;
    const textarea = composer.shadowRoot!.querySelector('textarea')!;
    expect([textarea.getAttribute('dir'), getComputedStyle(textarea).direction]).to.deep.equal(['auto', 'ltr']);
  });

  it('formats numeric columns for the locale with aligned decimals, right-aligned, uncaptioned without a tool label', async () => {
    const result = { columns: ['region', 'year', 'revenue'], rows: [['Nord', 2024, 3270986.56], ['Sud', 2025, 2140551.1], ['Est', 2025, null], ['West', 2026, -0]] };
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
    expect(shadow(element, '[part~="data"] tbody tr:last-child td:last-child')?.textContent).to.equal(money.format(-0));
    expect(cells.map(cell => cell.hasAttribute('data-numeric'))).to.deep.equal([false, true, true]);
    expect(getComputedStyle(cells[2]!).textAlign).to.equal('end');
    expect(shadow(element, '[part~="data"] caption') === null).to.equal(true);
    expect(shadow(element, '.canvas-title')?.textContent).to.equal('Live Dashboard');
    expect(shadow(element, '[part~="data"]')?.getAttribute('aria-label')).to.equal('Live Dashboard');
    expect(shadow(element, '[part~="header"] lr-export-button[icon-only]') !== null).to.equal(true);
  });
});
