import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { browserTransport } from '@aceshooting/lyra-live/browser-transport.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { defineTool, remoteTool } from '@aceshooting/lyra-live/tools.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { chatTextStream, chatToolStream, composerOf, deepMarkup, FAKE_KEY, fakeTransport, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, settle, submit, textStream, transcript, waitFor } from './fake-transport.js';
import { callsStream, PRIVATE_REASONING } from './openai-responses.js';

const NAMESPACE = 'lyra-live-test';

function clearKeys(): void {
  for (const storage of [sessionStorage, localStorage]) {
    for (const name of Object.keys(storage)) if (name.startsWith(`${NAMESPACE}:`)) storage.removeItem(name);
  }
}

describe('lr-live-chat browser mode', () => {
  before(loadDeferredParts);
  beforeEach(clearKeys);
  afterEach(clearKeys);

  it('never puts the key in the DOM, events or history records', async () => {
    const fetchSpy = providerFetch([textStream('Here you go.')]);
    const store = memoryStore();
    const transport = browserTransport({ presets: ['openai'], keys: createKeyStorage({ namespace: NAMESPACE }), catalog: initialCatalog, history: store, fetch: fetchSpy });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} remember-key .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    const details: unknown[] = [];
    for (const name of ['lr-live-turn', 'lr-live-dashboard', 'lr-live-error', 'lr-live-prompt', 'lr-live-unauthorized']) element.addEventListener(name, event => details.push((event as CustomEvent).detail));

    await waitFor(element, '[data-control="key"]');
    expect(element.shadowRoot?.querySelector('[data-notice="key"]')?.textContent).to.include('OpenAI');
    expect(element.shadowRoot?.querySelector('[data-notice="stored"]') !== null).to.equal(true);
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(true);
    const input = element.shadowRoot?.querySelector<HTMLElement & { value: string }>('[data-control="key"]');
    if (!input) throw new Error('key input missing');
    await elementUpdated(input);
    // Ticked before the key is typed, so the key is kept on the device from the start.
    const early = element.shadowRoot!.querySelector<HTMLElement & { checked: boolean }>('[data-control="remember"]')!;
    early.checked = true;
    early.dispatchEvent(new Event('change', { bubbles: true }));
    await elementUpdated(element);
    input.value = FAKE_KEY;
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(input.value).to.equal('');
    await waitFor(element, '[data-control="forget"]');
    expect(localStorage.getItem(`${NAMESPACE}:key:openai`)).to.equal(FAKE_KEY);
    await waitUntil(() => element.shadowRoot?.querySelector('[data-control="model"]') !== null, 'models listed after the key');

    await sendAndWait(element, 'Show sales');
    await waitUntil(() => store.appended.length === 1);

    expect(deepMarkup(element).includes(FAKE_KEY)).to.equal(false);
    expect(JSON.stringify(details).includes(FAKE_KEY)).to.equal(false);
    expect(JSON.stringify(store.appended).includes(FAKE_KEY)).to.equal(false);
    expect(store.appended[0]?.mode).to.equal('byok');
    const carrying = fetchSpy.seen.filter(request => JSON.stringify(request).includes(FAKE_KEY)).map(request => new URL(request.url).origin);
    expect(carrying.length > 0).to.equal(true);
    expect([...new Set(carrying)]).to.deep.equal(['https://api.openai.com']);
    expect(element.shadowRoot?.querySelector('[part~="usage"]')?.textContent).to.include('output tokens · Counted by the browser');

    // Ticking "remember" keeps the key on the device; unticking it leaves the key to this tab only.
    const remember = async (on: boolean): Promise<void> => {
      const box = element.shadowRoot!.querySelector<HTMLElement & { checked: boolean }>('[data-control="remember"]')!;
      box.checked = on;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      await elementUpdated(element);
    };
    const kept = (): boolean[] => [localStorage, sessionStorage].map(storage => storage.getItem(`${NAMESPACE}:key:openai`) !== null);
    await remember(true);
    expect(kept()).to.deep.equal([true, true]);
    await remember(false);
    expect(kept()).to.deep.equal([false, true]);

    // Forget clears the key; the field comes back empty.
    element.shadowRoot?.querySelector<HTMLElement>('[data-control="forget"]')?.click();
    await waitFor(element, '[data-control="key"]');
    expect(sessionStorage.getItem(`${NAMESPACE}:key:openai`)).to.equal(null);
  });

  it('stop aborts an in-flight remote tool and keeps the prompt', async () => {
    const keys = createKeyStorage({ namespace: NAMESPACE });
    keys.set('openai', FAKE_KEY, false);
    let toolSignal: AbortSignal | undefined;
    let toolStarted!: () => void;
    const started = new Promise<void>(resolve => { toolStarted = resolve; });
    const hostFetch = (async (_input: RequestInfo | URL, init: RequestInit = {}) => {
      toolSignal = init.signal ?? undefined;
      toolStarted();
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
    }) as typeof fetch;
    const lookup = remoteTool({ name: 'lookup', description: 'Look up a city', inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }, url: '/api/tools', fetch: hostFetch });
    const transport = browserTransport({ presets: ['openai'], openai: { api: 'chat-completions' }, keys, catalog: initialCatalog, tools: [lookup], fetch: providerFetch([chatToolStream('lookup', { city: 'Byblos' })]) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');

    const error = oneEvent(element, 'lr-live-error');
    await submit(element, 'Population of Byblos?');
    await started;
    expect(composerOf(element).status).to.equal('streaming');
    element.stop();
    expect(((await error) as CustomEvent<{ code: string }>).detail.code).to.equal('aborted');
    await elementUpdated(element);
    expect(toolSignal?.aborted).to.equal(true);
    expect(composerOf(element).status).to.equal('idle');
    expect(composerOf(element).value).to.equal('Population of Byblos?');
  });

  it('with a cloud default makes no request to a local provider until it is picked', async () => {
    const urls: string[] = [];
    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return url.startsWith('http://localhost:11434/') ? Response.json({ data: [{ id: 'llama' }] }) : new Response(null, { status: 404 });
    }) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['anthropic', 'ollama']} .catalog=${initialCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await waitFor(element, '[data-control="provider"]');
    const picker = element.shadowRoot!.querySelector<HTMLElement & { value: string }>('[data-control="provider"]')!;
    await elementUpdated(picker);
    expect(urls.filter(url => url.includes('localhost')).length).to.equal(0);
    picker.value = 'ollama';
    picker.dispatchEvent(new Event('lr-change'));
    await waitUntil(() => element.shadowRoot?.querySelector<HTMLElement & { value: string }>('[data-control="model"]')?.value === 'llama', 'local models listed once picked');
    expect(urls).to.deep.equal(['http://localhost:11434/v1/models']);
  });

  it('says why no model can be picked, and Try again lists the models before it sends the question', async () => {
    const working = providerFetch([textStream('Hi.')]);
    let status = 401;
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => (status !== 200 && String(input).endsWith('/models') ? new Response(null, { status }) : working(input, init))) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await waitFor(element, '[data-control="save-key"]');
    const input = element.shadowRoot!.querySelector<HTMLElement & { value: string }>('[data-control="key"]')!;
    await elementUpdated(input);
    input.value = FAKE_KEY;
    element.shadowRoot!.querySelector<HTMLElement>('[data-control="save-key"]')!.click();
    await waitFor(element, '[part~="error"][data-code="provider-auth"]');
    expect(element.shadowRoot!.querySelector('[part~="error"] p')?.textContent).to.equal('The provider did not accept the API key.');

    const error = oneEvent(element, 'lr-live-error');
    await submit(element, 'Hello');
    expect(((await error) as CustomEvent<{ code: string }>).detail.code).to.equal('provider-auth');
    status = 200;
    await waitFor(element, '[data-action="retry"]');
    const turn = oneEvent(element, 'lr-live-turn');
    element.shadowRoot!.querySelector<HTMLElement>('[data-action="retry"]')!.click();
    await turn;
    await elementUpdated(element);
    expect(element.shadowRoot!.querySelector<HTMLElement & { value: string }>('[data-control="model"]')?.value).to.equal('gpt-4o');
    expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
  });

  it('offers Try again when the models could not be listed, and drops the message once they are', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const working = providerFetch([textStream('Hi.')]);
    let status = 503;
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => (status !== 200 && String(input).endsWith('/models') ? new Response(null, { status }) : working(input, init))) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await waitFor(element, '[part~="error"][data-code="provider-unavailable"] [data-action="retry"]');
    status = 200;
    element.shadowRoot!.querySelector<HTMLElement>('[data-action="retry"]')!.click();
    await waitFor(element, '[data-control="model"]');
    await elementUpdated(element);
    expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
  });

  it('asks its provider for the reasoning the page chose, and for none after a wrong value', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('anthropic', FAKE_KEY, false);
    for (const [reasoning, display] of [[undefined, undefined], ['titles', 'titles'], ['summary', 'summarized'], ['loud', undefined]] as const) {
      const provider = providerFetch(['']);
      const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => (String(input).includes('/models') ? Response.json({ data: [{ id: 'model-a' }] }) : provider(input, init))) as typeof fetch;
      const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} anthropic-version="2023-06-01" .providers=${['anthropic']} .catalog=${initialCatalog} .fetch=${fetchFn}></lr-live-chat>`);
      if (reasoning) element.setAttribute('reasoning', reasoning);
      await waitFor(element, '[data-control="model"]');
      await submit(element, 'Hello');
      const asked = () => provider.seen.find(request => request.url.endsWith('/messages'));
      await waitUntil(asked, 'the provider is asked');
      expect((JSON.parse(asked()!.body) as { thinking?: { display: string } }).thinking?.display, reasoning).to.equal(display);
    }
  });

  for (const api of ['responses', 'chat-completions'] as const) it(`names an oversized requestContext before sending to ${api}`, async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const provider = providerFetch([api === 'responses' ? textStream('Hi.') : chatTextStream('Hi.')]);
    const transport = api === 'responses' ? undefined : browserTransport({
      presets: ['openai'], openai: { api }, keys: createKeyStorage({ namespace: NAMESPACE }), catalog: initialCatalog, fetch: provider,
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${provider} .transport=${transport} .requestContext=${{ note: 'x'.repeat(3000) }}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    await submit(element, 'Hello');
    await waitFor(element, '[part~="error"]');
    expect(element.shadowRoot!.querySelector('[part~="error"]')?.getAttribute('data-code')).to.equal('context-too-large');
    expect(element.shadowRoot!.querySelector('[data-action="retry"]') === null).to.equal(true);
    expect(composerOf(element).value).to.equal('Hello');
    expect(provider.seen.filter(request => request.method === 'POST')).to.have.length(0);
    element.requestContext = { note: 'x'.repeat(1900) };
    await sendAndWait(element, 'Hello');
    const endpoint = api === 'responses' ? '/responses' : '/chat/completions';
    expect(provider.seen.filter(request => request.method === 'POST').map(request => request.url)).to.deep.equal([`https://api.openai.com/v1${endpoint}`]);
  });

  it('shows the host tool table and final answer while keeping Responses reasoning private', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const lookup = defineTool({ name: 'lookup', description: 'Look up a city', inputSchema: { type: 'object', properties: { city: { type: 'string' } } }, run: async input => ({ columns: ['city', 'people'], rows: [[(input as { city: string }).city, 40000]] }) });
    const provider = providerFetch([callsStream([{ name: 'lookup', args: { city: 'Byblos' }, id: 'call_byblos' }], true), textStream('Done.')]);
    const store = memoryStore();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[lookup]} .fetch=${provider} .history=${store}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    const steps: unknown[] = [];
    element.addEventListener('lr-live-tool', event => steps.push((event as CustomEvent).detail));
    const turn = await sendAndWait(element, 'Population of Byblos?');
    await waitUntil(() => store.appended.length === 1);
    await settle(2);
    const requests = provider.seen.filter(request => request.method === 'POST');
    expect(requests.map(request => request.url)).to.deep.equal(['https://api.openai.com/v1/responses', 'https://api.openai.com/v1/responses']);
    const replay = JSON.parse(requests[1]!.body) as { store: boolean; include: string[]; input: { type: string; call_id?: string; output?: string }[] };
    expect(replay.store).to.equal(false);
    expect(replay.include).to.include('reasoning.encrypted_content');
    expect(replay.input.find(item => item.type === 'reasoning')).to.include({ id: 'rs_test', encrypted_content: PRIVATE_REASONING });
    const result = replay.input.find(item => item.type === 'function_call_output');
    expect(result?.call_id).to.equal('call_byblos');
    expect(result?.output).to.include('Byblos');
    expect(transcript(element).at(-1)).to.equal('Done.');
    expect(store.appended[0]?.reply).to.equal('Done.');
    expect(JSON.stringify(store.appended)).not.to.include(PRIVATE_REASONING);
    expect(deepMarkup(element)).not.to.include(PRIVATE_REASONING);
    expect(JSON.stringify([turn.detail, steps])).not.to.include(PRIVATE_REASONING);
    expect([...(element.shadowRoot?.querySelectorAll('[part~="data"] td') ?? [])].map(cell => cell.textContent)).to.deep.equal(['Byblos', '40,000']);
    expect(steps).to.deep.equal([{ name: 'lookup', input: { city: 'Byblos' }, result: { columns: ['city', 'people'], rows: [['Byblos', 40000]] } }]);
  });

  it('shows the effort picker only for models that report efforts', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }, { id: 'model-b', label: 'Model B' }]), turns: [[]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '[data-control="effort"]');
    const model = element.shadowRoot?.querySelector<HTMLElement & { value: string }>('[data-control="model"]');
    if (!model) throw new Error('model picker missing');
    await elementUpdated(model);
    model.value = 'model-b';
    model.dispatchEvent(new Event('lr-change'));
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelector('[data-control="effort"]') === null).to.equal(true);
    expect(element.shadowRoot?.querySelector('[data-notice="data"]')?.textContent).to.include('Fake AI');
    // Hosted mode never shows the stored-conversation notice (only bring-your-own-key does).
    expect(element.shadowRoot?.querySelector('[data-notice="stored"]') === null).to.equal(true);
  });
});
