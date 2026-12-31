import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { browserTransport } from '@aceshooting/lyra-live/browser-transport.js';
import type { LiveTransportConfig } from '@aceshooting/lyra-live/transports.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, FAKE_KEY, fakeTransport, loadDeferredParts, providerFetch, sendAndWait, serverConfig, textStream, waitFor } from './fake-transport.js';

const view = (text: string, revision = 1) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision, root: { id: 'root', type: 'text', text } });
const dashboard = (text: string, provisional = false): LiveWireEvent => ({ type: 'dashboard', title: `Board ${text}`, view: view(text), ...(provisional ? { provisional: true } : {}) } as LiveWireEvent);
const toolDone = (result: unknown, summary = 'server summary'): LiveWireEvent => ({ type: 'tool', id: 't1', name: 'get_weather', state: 'done', input: { city: 'Paris' }, summary, result } as LiveWireEvent);
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

async function mount(turns: LiveWireEvent[][], config: LiveTransportConfig = serverConfig([{ id: 'model-a', label: 'Model A' }]), extra: Partial<LyraLiveChatElement> = {}) {
  const transport = fakeTransport({ config, turns });
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}
    ?without-usage=${extra.withoutUsage === true} .toolLabel=${extra.toolLabel} .toolResultView=${extra.toolResultView} .exportFormats=${extra.exportFormats ?? ['csv']}></lr-live-chat>`);
  await elementUpdated(element);
  return { element, transport };
}

describe('lr-live-chat hooks', () => {
  before(loadDeferredParts);
  it('fires lr-live-tool and renders a toolResultView template in the live dashboard', async () => {
    const result = { temperature: 9 };
    const { element } = await mount([[toolDone(result), doneEvent('Weather?', 'Mild.')]], undefined, {
      toolResultView: step => (step.name === 'get_weather' ? html`<p class="weather">${String((step.result as { temperature: number }).temperature)} °C</p>` : undefined),
    });
    const tool = oneEvent(element, 'lr-live-tool');
    await sendAndWait(element, 'Weather?');
    expect((await tool).detail).to.deep.equal({ name: 'get_weather', input: { city: 'Paris' }, result, summary: 'server summary' });
    expect(shadow(element, '[part~="data"] .weather')?.textContent).to.equal('9 °C');
  });

  it('shows a view returned by toolResultView on the canvas', async () => {
    const { element } = await mount([[toolDone({ any: 1 }), doneEvent('Weather?', 'Mild.')]], undefined, { toolResultView: () => view('From the tool') as never });
    await sendAndWait(element, 'Weather?');
    await waitFor(element, '[data-live-view]');
    expect(element.liveView?.localName).to.equal('lr-gen-view');
    expect((element.liveView as unknown as { document: { root: { text: string } } }).document.root.text).to.equal('From the tool');
  });

  it('labels steps, the status line and table captions with toolLabel, never the server summary', async () => {
    const { element } = await mount([[toolDone({ columns: ['day'], rows: [['Mon']] }), doneEvent('Weather?', 'Mild.')]], undefined, { toolLabel: name => (name === 'get_weather' ? 'Weather' : undefined) });
    await sendAndWait(element, 'Weather?');
    expect(shadow(element, '[part~="steps"] .step-name')?.textContent).to.equal('Weather');
    expect(shadow(element, '[part~="steps"]')?.getAttribute('summary')).to.equal('Tools used: Weather');
    expect(shadow(element, '[part~="data"] caption')?.textContent).to.equal('Weather');
  });

  it('lists the tools of a turn also where the browser has no list format', async () => {
    const native = Intl.ListFormat;
    try {
      Object.defineProperty(Intl, 'ListFormat', { value: undefined, configurable: true, writable: true });
      const second = { ...toolDone({ any: 1 }), id: 't2', name: 'get_time' } as LiveWireEvent;
      const { element } = await mount([[toolDone({ any: 1 }), second, doneEvent('Q', 'A')]], undefined, { toolLabel: name => (name === 'get_weather' ? 'Weather' : 'Time') });
      await sendAndWait(element, 'Q');
      expect(shadow(element, '[part~="steps"]')?.getAttribute('summary')).to.equal('Tools used: Weather, Time');
    } finally { Object.defineProperty(Intl, 'ListFormat', { value: native, configurable: true, writable: true }); }
  });

  it('exposes liveView read-only and puts the view in lr-live-dashboard', async () => {
    const { element } = await mount([[dashboard('A'), doneEvent('Q', 'A')]]);
    expect(element.liveView === null).to.equal(true);
    const shown = oneEvent(element, 'lr-live-dashboard');
    await sendAndWait(element, 'Q');
    expect((await shown).detail.view.root.text).to.equal('A');
    await waitFor(element, '[data-live-view]');
    expect(element.liveView === shadow(element, '[data-live-view]')).to.equal(true);
    expect(() => { (element as unknown as { liveView: null }).liveView = null; }).to.throw();
  });

  it('marks a provisional dashboard until the next one replaces it', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[dashboard('Draft', true)]] });
    const send = transport.send.bind(transport);
    transport.send = async function* (request, signal) {
      yield* send(request, signal);
      await gate;
      yield dashboard('Final');
      yield doneEvent('Q', 'A');
    };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await elementUpdated(element);
    const turn = oneEvent(element, 'lr-live-turn');
    const composer = element.shadowRoot?.querySelector('[part~="composer"]');
    composer?.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: 'Q' }, bubbles: true, composed: true }));
    await waitFor(element, '[data-notice="provisional"]');
    expect(shadow(element, '[data-notice="provisional"]')?.textContent).to.equal('Draft: the model is revising this dashboard.');
    release();
    await turn;
    await elementUpdated(element);
    expect(shadow(element, '[data-notice="provisional"]') === null).to.equal(true);
    expect(shadow(element, '.canvas-title')?.textContent).to.equal('Board Final');
  });

  it('offers the export formats and lets lr-live-export cancel the built-in download', async () => {
    const { element } = await mount([[toolDone({ columns: ['day'], rows: [['Mon']] }), doneEvent('Q', 'A')]], undefined, { exportFormats: ['csv', 'json', 'png'] });
    await sendAndWait(element, 'Q');
    const button = shadow(element, 'lr-export-button') as HTMLElement & { formats: unknown[] };
    expect(button.formats.map(format => (typeof format === 'string' ? format : (format as { formatId: string }).formatId))).to.deep.equal(['csv', 'json', 'png']);
    const created: Blob[] = [];
    const original = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => { created.push(blob as Blob); return 'blob:test'; };
    try {
      element.addEventListener('lr-live-export', event => { if ((event as CustomEvent).detail.format === 'csv') event.preventDefault(); }, { once: true });
      const vetoed = oneEvent(element, 'lr-live-export');
      button.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'csv' }, bubbles: true, composed: true, cancelable: true }));
      expect((await vetoed).detail.format).to.equal('csv');
      const json = oneEvent(element, 'lr-live-export');
      button.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'json' }, bubbles: true, composed: true, cancelable: true }));
      await json;
      await waitUntil(() => created.length === 1, 'one download', { timeout: 5000 });
      expect(created[0]?.type).to.equal('application/json');
      expect(JSON.parse(await created[0]!.text())).to.deep.equal([{ title: 'get_weather', columns: ['day'], rows: [['Mon']] }]);
    } finally {
      URL.createObjectURL = original;
    }
  });

  it('shows turns left and the not-saved notice, and without-usage hides the usage line', async () => {
    const done = { ...(doneEvent('Q', 'A') as Extract<LiveWireEvent, { type: 'done' }>), turnsLeft: 3, saved: false };
    const reply: LiveWireEvent = { type: 'text', text: 'A' };
    const { element } = await mount([[reply, done]]);
    await sendAndWait(element, 'Q');
    expect(shadow(element, '[part~="usage"]')?.textContent).to.include('output tokens · Turns left: 3');
    expect(shadow(element, '[data-notice="not-saved"]')?.textContent).to.equal('This answer was not saved.');
    const hidden = await mount([[reply, doneEvent('Q', 'A')]], undefined, { withoutUsage: true });
    await sendAndWait(hidden.element, 'Q');
    const shown = (selector: string) => shadow(hidden.element, selector) !== null;
    expect([shown('[message-role="assistant"]'), shown('[part~="usage"]')]).to.deep.equal([true, false]);
  });

  it('shows the conflict notice when the store refused the conversation', async () => {
    const { element } = await mount([[doneEvent('Q', 'A'), { type: 'status', tool: 'history-conflict' }]]);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[data-notice="not-saved"]');
    expect(shadow(element, '[data-notice="not-saved"]')?.textContent).to.equal('This conversation cannot be saved here.');
  });

  it('preselects the default model and effort and shows known model tags only', async () => {
    const config: LiveTransportConfig = {
      ...serverConfig([{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }, { id: 'model-b', label: 'Model B', efforts: ['low', 'high'], tags: ['recommended', 'zzz-unknown'] }]),
    };
    config.providers[0] = { ...config.providers[0]!, defaultModel: 'model-b', defaultEffort: 'high' };
    const { element, transport } = await mount([[doneEvent('Q', 'A')]], config);
    await waitFor(element, '[data-control="model"]');
    expect((shadow(element, '[data-control="model"]') as HTMLElement & { value: string }).value).to.equal('model-b');
    expect((shadow(element, '[data-control="effort"]') as HTMLElement & { value: string }).value).to.equal('high');
    const option = shadow(element, '[data-control="model"] [data-model="model-b"]');
    expect([...(option?.querySelectorAll('[data-tag]') ?? [])].map(tag => tag.textContent)).to.deep.equal(['Recommended']);
    expect(shadow(element, '[data-control="provider"]') === null).to.equal(true);
    await sendAndWait(element, 'Q');
    expect([transport.requests[0]?.model, transport.requests[0]?.effort]).to.deep.equal(['model-b', 'high']);
  });

  it('marks provider options with data-provider', async () => {
    const config = serverConfig([{ id: 'model-a', label: 'Model A' }]);
    config.providers.push({ id: 'other', label: 'Other', models: [{ id: 'model-c', label: 'Model C' }], dataLeavesHost: false });
    const { element } = await mount([[doneEvent('Q', 'A')]], config);
    await waitFor(element, '[data-control="provider"]');
    expect([...(element.shadowRoot?.querySelectorAll('[data-control="provider"] [data-provider]') ?? [])].map(node => node.getAttribute('data-provider'))).to.deep.equal(['fake', 'other']);
    expect(shadow(element, '[data-control="model"] [data-model="model-a"]') !== null).to.equal(true);
  });

  it('saves the key with the Save key button', async () => {
    const namespace = 'lyra-live-hooks';
    const keys = createKeyStorage({ namespace });
    const transport = browserTransport({ presets: ['openai'], keys, catalog: initialCatalog, fetch: providerFetch([textStream('Hi.')]) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${namespace} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    try {
      await waitFor(element, '[data-control="save-key"]');
      const input = shadow(element, '[data-control="key"]') as HTMLElement & { value: string };
      await elementUpdated(input);
      input.value = FAKE_KEY;
      shadow(element, '[data-control="save-key"]')?.click();
      expect(input.value).to.equal('');
      await waitFor(element, '[data-control="forget"]');
      expect(sessionStorage.getItem(`${namespace}:key:openai`) !== null).to.equal(true);
    } finally {
      keys.forget('openai');
    }
  });
});
