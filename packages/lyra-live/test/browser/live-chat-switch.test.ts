/** Changing where turns go while something loads or runs, and results that arrive after the conversation moved on. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import type { ConversationStore, HistoryRecord, HistorySummary } from '@aceshooting/lyra-live/history.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import { defineTool, type LiveTool } from '@aceshooting/lyra-live/tools.js';
import type { JsonValue } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, FAKE_KEY, fakeTransport, gate, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, settle, submit, textStream, transcript, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-switch';
const MODELS = [{ id: 'model-a', label: 'Model A' }];
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
const answers = (text: string) => fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'text', text }, doneEvent('Q', text)]] });

/** One `lyra-live/1` server per base path beside a fake provider; `chats` lists every question posted to a server. */
function backends(bases: readonly string[]) {
  const provider = providerFetch([textStream('From the provider.')]);
  const chats: { base: string; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input instanceof Request ? input.url : input), location.href).pathname;
    const base = bases.find(entry => path.startsWith(`${entry}/`));
    if (!base) return provider(input, init);
    if (path.endsWith('/config')) return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', providers: [{ id: 'fake', label: 'Fake AI', models: MODELS, dataLeavesHost: false }] });
    chats.push({ base, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const events = [{ type: 'text', text: 'From the server.' }, doneEvent('Q', 'From the server.')];
    return new Response(events.map(event => `${JSON.stringify(event)}\n`).join(''), { headers: { 'content-type': 'application/x-ndjson' } });
  }) as typeof fetch;
  return { fetchFn, provider, chats };
}

const tree: LyraGenScriptedTree<string> = {
  start: 'start',
  steps: {
    start: { id: 'start', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
    sales: { id: 'sales', choices: [{ id: 'region', next: 'region', copy: 'By region' }, { id: 'month', next: 'month', copy: 'By month' }] },
    costs: { id: 'costs', choices: [] },
    region: { id: 'region', choices: [] },
    month: { id: 'month', choices: [] },
  },
};
const scripted = (thinkMs = 0) => scriptedTransport({ tree, catalog: initialCatalog, thinkMs, step: path => ({ reply: `Here is ${path.step}.`, title: path.step, view: null }) });
const chipLabels = (element: LyraLiveChatElement): string => [...(shadow(element, '.chips')?.shadowRoot?.querySelectorAll('[part~="chip-label"]') ?? [])].map(node => node.textContent ?? '').join();
const choose = (element: LyraLiveChatElement, label: string): void => void shadow(element, '.chips')?.dispatchEvent(new CustomEvent('lr-suggestion-select', { detail: { label } }));

/** A host tool whose run waits for `opened`, then answers a one-cell table. */
function slowTool(opened: Promise<void>, runs: JsonValue[] = []): LiveTool {
  return defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: { city: { type: 'string' } } }, run: async (input: JsonValue) => {
    runs.push(input);
    await opened;
    return { columns: ['city'], rows: [['Byblos']] };
  } });
}

describe('lr-live-chat switching', () => {
  before(loadDeferredParts);
  afterEach(() => createKeyStorage({ namespace: NAMESPACE }).forget('openai'));

  it('asks the server after a switch from browser mode, even while the browser transport still loads', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const { fetchFn, provider, chats } = backends(['/api/live']);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" endpoint="/api/live" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    element.mode = 'server';
    await waitFor(element, '[data-control="model"]');
    await settle();
    const ended = new Promise(resolve => { for (const name of ['lr-live-turn', 'lr-live-error']) element.addEventListener(name, resolve, { once: true }); });
    await submit(element, 'Q');
    await ended;
    // The browser transport may still have listed its models before the switch.
    expect([chats.length, provider.seen.filter(request => request.method === 'POST').length]).to.deep.equal([1, 0]);
  });

  it('starts a new conversation when the host changes the transport, the endpoint or the mode', async () => {
    const first = answers('First answer');
    const second = answers('Second answer');
    const { fetchFn, chats } = backends(['/api/one', '/api/two']);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${first} .fetch=${fetchFn}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    element.transport = second;
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal([]);
    await sendAndWait(element, 'Q');
    expect(second.requests[0]?.history).to.deep.equal([]);
    expect(second.requests[0]?.conversationId).to.not.equal(first.requests[0]?.conversationId);

    element.endpoint = '/api/one';
    element.transport = undefined;
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    element.endpoint = '/api/two';
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal([]);
    await sendAndWait(element, 'Q');
    expect(chats.map(chat => [chat.base, (chat.body['history'] as unknown[]).length])).to.deep.equal([['/api/one', 0], ['/api/two', 0]]);

    element.mode = 'scripted';
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal([]);
  });

  it('stops a running turn when the host changes the transport', async () => {
    let signal: AbortSignal | undefined;
    const running = gate();
    const first = fakeTransport({ config: serverConfig(MODELS), turns: [], before: (_request, own) => { signal = own; return running.opened; } });
    const second = answers('Second answer');
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${first}></lr-live-chat>`);
    await submit(element, 'Q');
    await waitUntil(() => signal !== undefined, 'the turn started');
    element.transport = second;
    await elementUpdated(element);
    expect([signal?.aborted, composerOf(element).status]).to.deep.equal([true, 'idle']);
    running.open();
    await sendAndWait(element, 'Q');
    expect(transcript(element)).to.deep.equal(['Q', 'Second answer']);
  });

  it('keeps the conversation when the host changes any other input', async () => {
    const transport = answers('Answer');
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    Object.assign(element, { tools: [], providers: ['openai'], history: memoryStore(), transport, endpoint: '', mode: 'server' } as Partial<LyraLiveChatElement>);
    await elementUpdated(element);
    await settle(2);
    expect(transcript(element)).to.deep.equal(['Q', 'Answer']);
  });

  it('returns a scripted conversation to its first choices when the host switches back to it', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .catalog=${initialCatalog} .transport=${scripted()}></lr-live-chat>`);
    await waitUntil(() => chipLabels(element) === 'Show sales,Show costs');
    const turn = oneEvent(element, 'lr-live-turn');
    choose(element, 'Show sales');
    await turn;
    await waitUntil(() => chipLabels(element) === 'By region,By month');
    element.mode = 'server';
    await elementUpdated(element);
    element.mode = 'scripted';
    await waitUntil(() => chipLabels(element) === 'Show sales,Show costs', 'the start choices are back');
    expect(transcript(element)).to.deep.equal([]);
  });

  it('returns to the first choices when New conversation interrupts a scripted answer', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .catalog=${initialCatalog} .transport=${scripted(20)}></lr-live-chat>`);
    await waitUntil(() => chipLabels(element) === 'Show sales,Show costs');
    const turn = oneEvent(element, 'lr-live-turn');
    choose(element, 'Show sales');
    await turn;
    await waitUntil(() => chipLabels(element) === 'By region,By month');
    choose(element, 'By region');
    await settle(1);
    element.reset();
    await settle();
    await waitUntil(() => chipLabels(element) === 'Show sales,Show costs', 'the start choices are back');
    const next = oneEvent(element, 'lr-live-turn');
    choose(element, 'Show costs');
    await next;
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal(['Show costs', 'Here is costs.']);
  });

  it('drops the result of a tool that finishes after New conversation', async () => {
    const hold = gate();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .tools=${[slowTool(hold.opened)]}></lr-live-chat>`);
    const steps: unknown[] = [];
    element.addEventListener('lr-live-tool', event => steps.push((event as CustomEvent).detail));
    const run = element.runTool('lookup', {});
    await settle(2);
    element.reset();
    hold.open();
    expect(await run).to.deep.equal({ output: 'aborted', isError: true });
    await elementUpdated(element);
    expect([steps.length, shadow(element, '[part~="data"]') === null, shadow(element, '[part~="error"]') === null]).to.deep.equal([0, true, true]);
  });

  it('starts no tool when the conversation ends right after the call, but does after a switch right before it', async () => {
    const endings: Record<string, (element: LyraLiveChatElement) => void> = {
      reset: element => element.reset(),
      removal: element => element.remove(),
      'another transport': element => { element.transport = scripted(); },
    };
    for (const [name, end] of Object.entries(endings)) {
      const runs: JsonValue[] = [];
      const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${scripted()} .tools=${[slowTool(Promise.resolve(), runs)]}></lr-live-chat>`);
      element.withMetrics = true;
      const ended = element.runTool('lookup', {});
      end(element);
      expect(await ended, name).to.deep.equal({ output: 'aborted', isError: true });
      expect(runs.length, name).to.equal(0);
      if (name === 'removal') continue;
      element.transport = scripted();
      expect((await element.runTool('lookup', {})).isError, name).to.not.equal(true);
      expect(runs.length, name).to.equal(1);
    }
  });

  it('aborts the request of a server tool with its conversation', async () => {
    let signal: AbortSignal | null | undefined;
    const { fetchFn } = backends(['/api/live']);
    const withTools = ((input: RequestInfo | URL, init: RequestInit = {}) => {
      if (!String(input).endsWith('/tools')) return fetchFn(input, init);
      signal = init.signal;
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
    }) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint="/api/live" .fetch=${withTools}></lr-live-chat>`);
    const run = element.runTool('lookup', {});
    await waitUntil(() => signal !== undefined, 'the tool was called');
    expect(signal?.aborted).to.equal(false);
    element.reset();
    expect(signal?.aborted).to.equal(true);
    expect(await run).to.deep.equal({ output: 'aborted', isError: true });
  });

  it('runs a quick tool once while it is still running', async () => {
    const hold = gate();
    const runs: JsonValue[] = [];
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .tools=${[slowTool(hold.opened, runs)]} .quickTools=${[{ name: 'lookup', input: { city: 'Byblos' } }, { name: 'lookup', input: { city: 'Tyre' } }]}></lr-live-chat>`);
    await waitFor(element, '.quick-tools');
    const press = (id: string): void => void shadow(element, '.quick-tools')?.dispatchEvent(new CustomEvent('lr-suggestion-select', { detail: { suggestionId: id } }));
    press('tool-0');
    press('tool-0');
    press('tool-1');
    await waitUntil(() => runs.length >= 2, 'both distinct tools have started', { timeout: 5000 });
    expect(runs).to.deep.equal([{ city: 'Byblos' }, { city: 'Tyre' }]);
    hold.open();
    await waitFor(element, '[part~="data"]');
    press('tool-0');
    await waitUntil(() => runs.length === 3, 'it runs again once finished');
  });

  it('clears the error of a failed tool when the next one succeeds', async () => {
    let broken = true;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .tools=${[defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: {} }, run: async () => { if (broken) throw new Error('down'); return 'ok'; } })]}></lr-live-chat>`);
    await element.runTool('lookup', {});
    await waitFor(element, '[part~="error"][data-code="tool-failed"]');
    broken = false;
    await element.runTool('lookup', {});
    await elementUpdated(element);
    expect(shadow(element, '[part~="error"]') === null).to.equal(true);
  });

  it('clears unauthorized phase, stale config, pickers and providerId when switching destination', async () => {
    const slow = gate();
    let seenProvider: string | undefined = 'unset';
    const unauthorizedTransport = fakeTransport({ turns: [] });
    unauthorizedTransport.config = async () => { throw Object.assign(new Error('401'), { code: 'unauthorized' }); };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint="/api/live" .catalog=${initialCatalog} .transport=${unauthorizedTransport}></lr-live-chat>`);
    await waitUntil(() => (shadow(element, '[part~="auth-dialog"]') as (HTMLElement & { open: boolean }) | null)?.open === true, 'auth dialog opened');

    // Switch to scripted mode: unauthorized state must clear immediately without waiting for async config.
    element.transport = scripted();
    element.mode = 'scripted';
    await elementUpdated(element);
    expect((shadow(element, '[part~="auth-dialog"]') as (HTMLElement & { open: boolean }) | null)?.open ?? false).to.equal(false);
    expect(shadow(element, '[part~="auth-prompt"]')).to.equal(null);
    expect(composerOf(element).hasAttribute('submit-disabled')).to.equal(false);

    // Working server with history & models -> switch to a failing /config endpoint.
    const working = fakeTransport({ config: serverConfig(MODELS, true), turns: [] });
    element.mode = 'server';
    element.transport = working;
    await waitFor(element, '[data-control="model"]');
    await waitFor(element, '[data-action="history"]');

    const failing = fakeTransport({ turns: [] });
    failing.config = async (_signal, provider) => {
      seenProvider = provider;
      await slow.opened;
      throw Object.assign(new Error('500'), { code: 'failed' });
    };
    element.transport = failing;
    await elementUpdated(element);
    // Immediately cleared before async failing config settles.
    expect(shadow(element, '[data-control="model"]')).to.equal(null);
    expect(shadow(element, '[data-action="history"]')).to.equal(null);
    slow.open();
    await waitFor(element, '[part~="error"][data-code="failed"]');
    expect(seenProvider).to.equal(undefined);
    expect(shadow(element, '[data-control="model"]')).to.equal(null);
    expect(shadow(element, '[data-action="history"]')).to.equal(null);
  });

  it('guards reentrant reset/stop in lr-live-prompt, lr-live-tool, and during async export/save', async () => {
    // 1. reset() inside lr-live-prompt aborts before transport.send().
    const t1 = answers('Should not send');
    const el1 = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${t1}></lr-live-chat>`);
    await elementUpdated(el1);
    el1.addEventListener('lr-live-prompt', () => el1.reset(), { once: true });
    await submit(el1, 'Reset me');
    await settle(4);
    expect(t1.requests.length).to.equal(0);
    expect(transcript(el1)).to.deep.equal([]);

    // 2. stop() inside lr-live-prompt prevents transport.send(), restores prompt, emits aborted.
    const t2 = answers('Should not send');
    const el2 = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${t2}></lr-live-chat>`);
    await elementUpdated(el2);
    el2.addEventListener('lr-live-prompt', () => el2.stop(), { once: true });
    const aborted = oneEvent(el2, 'lr-live-error');
    await submit(el2, 'Stop me');
    expect((await aborted as CustomEvent<{ code: string }>).detail.code).to.equal('aborted');
    await elementUpdated(el2);
    expect(t2.requests.length).to.equal(0);
    expect(composerOf(el2).value).to.equal('Stop me');

    // 3. reset() inside lr-live-tool prevents stale tool data from painting on the reset canvas.
    const tool = defineTool({ name: 'stats', description: 'Stats', inputSchema: { type: 'object', properties: {} }, run: async () => ({ columns: ['k'], rows: [['v']] }) });
    const el3 = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="scripted" .tools=${[tool]}></lr-live-chat>`);
    el3.addEventListener('lr-live-tool', () => el3.reset(), { once: true });
    await el3.runTool('stats', {});
    await elementUpdated(el3);
    expect(shadow(el3, '[part~="data"]')).to.equal(null);

    // 4. reset() inside lr-live-export / lr-live-save cancels the post-import download.
    const el4 = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="scripted" .tools=${[tool]} .exportFormats=${['csv']}></lr-live-chat>`);
    await el4.runTool('stats', {});
    await waitFor(el4, 'lr-export-button');
    let downloads = 0;
    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => { downloads += 1; return 'blob:reentrant'; };
    try {
      el4.addEventListener('lr-live-export', () => el4.reset(), { once: true });
      shadow(el4, 'lr-export-button')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'csv' }, bubbles: true, composed: true, cancelable: true }));
      await settle(6);
      expect(downloads).to.equal(0);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
    }
  });
});

describe('lr-live-chat history reads', () => {
  before(loadDeferredParts);

  const summary = (id: string, mode: 'byok' | 'hosted'): HistorySummary => ({ conversationId: id, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode, provider: 'fake', model: 'model-a', firstPrompt: `Question ${id}`, turns: 1 });
  const record = (id: string): HistoryRecord => ({ conversationId: id, createdAt: '2026-12-01T10:00:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', prompt: `Question ${id}`, reply: `Answer ${id}`, dashboards: [], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider' }) as unknown as HistoryRecord;
  async function openHistory(store: ConversationStore): Promise<LyraLiveChatElement> {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${answers('New answer')} .history=${store}></lr-live-chat>`);
    await waitFor(element, '[data-action="history"]');
    shadow(element, '[data-action="history"]')?.click();
    await waitFor(element, '[part~="history-open"]');
    return element;
  }
  for (const [mode, stored, same] of [
    ['server', ['hosted', 'hosted'], true], ['server', ['byok'], false], ['server', ['hosted', 'byok'], false],
    ['browser', ['byok'], true], ['browser', ['hosted'], false],
  ] as const) {
    it(`${same ? 'keeps' : 'replaces'} the id of a conversation with ${stored.join(' and ')} turns in ${mode} mode`, async () => {
      const store = memoryStore([summary('stored-0001', stored[0])], stored.map(kind => ({ ...record('stored-0001'), mode: kind })));
      const transport = fakeTransport({ mode, config: serverConfig(MODELS), turns: [[{ type: 'text', text: 'More' }, doneEvent('Q', 'More')]] });
      const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode=${mode} .transport=${transport} .history=${store}></lr-live-chat>`);
      await waitFor(element, '[data-action="history"]');
      shadow(element, '[data-action="history"]')?.click();
      await waitFor(element, '[part~="history-open"]');
      shadow(element, '[part~="history-open"]')?.click();
      await waitUntil(() => transcript(element).includes('Answer stored-0001'), 'the conversation opens');
      await sendAndWait(element, 'Go on');
      await sendAndWait(element, 'And on');
      const [first, second] = transport.requests;
      expect(first!.conversationId).to.match(/^[\w-]{8,64}$/u);
      expect(first!.conversationId === 'stored-0001').to.equal(same);
      expect(second!.conversationId).to.equal(first!.conversationId);
      expect(first!.history.length).to.equal(stored.length * 2, 'the model still knows the stored turns');
    });
  }

  const listed = (element: LyraLiveChatElement): string[] => [...(element.shadowRoot?.querySelectorAll('.history-prompt') ?? [])].map(node => node.textContent ?? '');

  it('lists the filter picked last, whichever list arrives first', async () => {
    const slow = gate();
    const store = memoryStore();
    store.list = async query => {
      if (query?.mode === 'byok') await slow.opened;
      return query?.mode ? [summary(query.mode === 'byok' ? 'own-key' : 'server-key', query.mode)] : [summary('any-key', 'hosted')];
    };
    const element = await openHistory(store);
    const filter = shadow(element, '[data-control="history-filter"]') as HTMLElement & { value: string };
    await elementUpdated(filter);
    for (const mode of ['byok', 'hosted']) {
      filter.value = mode;
      filter.dispatchEvent(new CustomEvent('lr-change', { detail: { value: mode } }));
      await settle(1);
    }
    await waitUntil(() => listed(element).join() === 'Question server-key', 'the picked list shows');
    slow.open();
    await settle();
    expect(listed(element)).to.deep.equal(['Question server-key']);
  });

  it('keeps the conversation on screen when the picked one was deleted meanwhile, and lists what is left', async () => {
    let items = [summary('gone-0001', 'hosted'), summary('kept-0001', 'hosted')];
    const store: ConversationStore = { ...memoryStore(), list: async () => items, read: async () => [] };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${answers('Unsaved answer')} .history=${store}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    const before = transcript(element);
    expect(before).to.include('Unsaved answer');
    shadow(element, '[data-action="history"]')?.click();
    await waitFor(element, '[data-conversation="gone-0001"]');
    items = [items[1]!];
    const failed = oneEvent(element, 'lr-live-error');
    shadow(element, '[data-conversation="gone-0001"]')?.click();
    expect((await failed).detail).to.deep.equal({ code: 'failed' });
    await waitUntil(() => listed(element).join() === 'Question kept-0001', 'the list is read again');
    expect(transcript(element)).to.deep.equal(before);
  });

  it('discards a late history read only when the reader deleted that entry', async () => {
    for (const picked of ['gone-0001', 'kept-0001']) {
      const slow = gate();
      const items = [summary('gone-0001', 'hosted'), summary('kept-0001', 'hosted')];
      const store = memoryStore(items);
      let reading = '';
      store.read = async id => {
        reading = id;
        const snapshot = [record(id)];
        await slow.opened;
        return snapshot;
      };
      store.delete = async id => { items.splice(items.findIndex(item => item.conversationId === id), 1); };
      const element = await openHistory(store);
      shadow(element, `[data-conversation="${picked}"]`)!.click();
      expect(reading).to.equal(picked);
      shadow(element, '[data-delete="gone-0001"]')!.click();
      const confirm = () => document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]');
      await waitUntil(confirm, 'the confirmation opens');
      confirm()!.click();
      await waitUntil(() => listed(element).join() === 'Question kept-0001', 'the deleted entry leaves the list');
      await waitUntil(() => confirm() === null, 'the confirmation finishes closing');
      slow.open();
      await settle();
      expect(transcript(element), picked).to.deep.equal(picked === 'gone-0001' ? [] : ['Question kept-0001', 'Answer kept-0001']);
      element.remove();
    }
  });

  it('shows only the new store once the host changes it', async () => {
    const named = (name: string, list: Promise<void> = Promise.resolve(), read: Promise<void> = Promise.resolve()): ConversationStore => ({
      ...memoryStore(),
      list: async () => { await list; return [{ ...summary('shared', 'hosted'), firstPrompt: name }]; },
      read: async id => { await read; if (name === 'broken') throw new Error('gone'); return [{ ...record(id), prompt: name }]; },
    });
    const reads = gate();
    const element = await openHistory(named('first', undefined, reads.opened));
    const errors: unknown[] = [];
    element.addEventListener('lr-live-error', event => errors.push((event as CustomEvent).detail));
    // A read of the earlier store arrives after the change.
    shadow(element, '[data-conversation="shared"]')?.click();
    const lists = gate();
    element.history = named('second', lists.opened);
    await elementUpdated(element);
    expect(listed(element), 'nothing of the first store').to.deep.equal([]);
    reads.open();
    await settle();
    expect(transcript(element)).to.deep.equal([]);
    // A list that is still on its way when the store changes again.
    element.history = named('third');
    await waitUntil(() => listed(element).join() === 'third');
    lists.open();
    await settle();
    expect(listed(element)).to.deep.equal(['third']);
    // A failed read of an earlier store says nothing.
    const late = gate();
    let reading = false;
    const broken = named('broken', undefined, late.opened);
    element.history = { ...broken, read: id => { reading = true; return broken.read(id); } };
    await waitUntil(() => listed(element).join() === 'broken');
    shadow(element, '[data-conversation="shared"]')!.click();
    expect(reading, 'the read of the earlier store runs').to.equal(true);
    element.history = named('last');
    late.open();
    await waitUntil(() => listed(element).join() === 'last');
    await settle();
    expect(errors).to.deep.equal([]);
    shadow(element, '[data-conversation="shared"]')?.click();
    await waitUntil(() => transcript(element).length === 2);
    expect(transcript(element)).to.deep.equal(['last', 'Answer shared']);
  });

  it('a deletion that waits for its confirmation ends with the store or the element, also when the store comes back', async () => {
    const deleted: string[] = [];
    const store: ConversationStore = { ...memoryStore(), list: async () => [summary('shared', 'hosted')], delete: async id => { deleted.push(id); } };
    const button = () => document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]');
    for (const leave of [
      async (element: LyraLiveChatElement) => { element.history = memoryStore(); await elementUpdated(element); element.history = store; await elementUpdated(element); },
      async (element: LyraLiveChatElement) => { element.remove(); },
    ]) {
      const element = await openHistory(store);
      shadow(element, '[data-delete="shared"]')!.click();
      await waitUntil(button, 'the confirmation is open');
      const stale = button()!;
      await leave(element);
      stale.click();
      await waitUntil(() => button() === null, 'the confirmation is gone');
      await settle();
      expect(deleted).to.deep.equal([]);
      element.remove();
    }
  });

  it('leaves no confirmation behind when the store or the element goes while the dialog loads', async () => {
    const deleted: string[] = [];
    const store: ConversationStore = { ...memoryStore(), list: async () => [summary('shared', 'hosted')], delete: async id => { deleted.push(id); } };
    const { observe } = MutationObserver.prototype;
    for (const leave of [
      (element: LyraLiveChatElement) => { element.history = memoryStore(); },
      (element: LyraLiveChatElement) => { element.withoutHistory = true; },
      (element: LyraLiveChatElement) => { element.remove(); },
    ]) {
      const element = await openHistory(store);
      // The element watches the body from right before the dialog loads until it is there.
      const loading = new Promise<void>(resolve => {
        MutationObserver.prototype.observe = function (target, options) {
          observe.call(this, target, options);
          if (target === document.body && options?.childList && !options.subtree) { leave(element); resolve(); }
        };
      });
      try {
        shadow(element, '[data-delete="shared"]')!.click();
        await loading;
      } finally {
        MutationObserver.prototype.observe = observe;
      }
      // wait-reason: the dialog comes after this, and must go again.
      await settle();
      await waitUntil(() => document.querySelector('[class*="lr-live-confirm-"]') === null, 'the confirmation is gone');
      expect(deleted).to.deep.equal([]);
      element.remove();
    }
  });

  it('an entry still on screen after the store changed opens and deletes nothing in the new store', async () => {
    const asked: string[] = [];
    const named = (name: string): ConversationStore => ({
      ...memoryStore(),
      list: async () => [{ ...summary('shared', 'hosted'), firstPrompt: name }],
      read: async id => { asked.push(`${name}:read`); return [record(id)]; },
      delete: async () => { asked.push(`${name}:delete`); },
    });
    for (const selector of ['[data-delete="shared"]', '[data-conversation="shared"]']) {
      const element = await openHistory(named('first'));
      const stale = shadow(element, selector)!;
      // Also when the change comes from a listener that runs before the entry's own.
      stale.addEventListener('click', () => { element.history = named('second'); }, { capture: true, once: true });
      stale.click();
      // wait-reason: the confirmation must not appear, so there is nothing to wait for.
      await settle();
      await waitUntil(() => listed(element).join() === 'second');
      expect(document.querySelector('[data-lr-confirm-action="confirm"]') === null, 'no confirmation').to.equal(true);
      expect([asked, transcript(element)]).to.deep.equal([[], []]);
      element.remove();
    }
  });

  it('does not replace a conversation started while a stored one was being read', async () => {
    const slow = gate();
    const store = memoryStore([summary('stored-1', 'hosted')]);
    store.read = async id => {
      await slow.opened;
      return [record(id)];
    };
    const element = await openHistory(store);
    shadow(element, '[part~="history-open"]')?.click();
    await sendAndWait(element, 'New question');
    slow.open();
    await settle();
    expect(transcript(element)).to.deep.equal(['New question', 'New answer']);
  });

  it('opens the entry picked last', async () => {
    const slow = gate();
    const store = memoryStore([summary('stored-1', 'hosted'), summary('stored-2', 'hosted')]);
    store.read = async id => {
      if (id === 'stored-1') await slow.opened;
      return [record(id)];
    };
    const element = await openHistory(store);
    for (const id of ['stored-1', 'stored-2']) shadow(element, `[data-conversation="${id}"]`)?.click();
    await waitUntil(() => transcript(element).length === 2, 'the second entry opens');
    slow.open();
    await settle();
    expect(transcript(element)).to.deep.equal(['Question stored-2', 'Answer stored-2']);
  });

  it('closes the dialog of an opened entry without asking for another update during that render', async () => {
    const store = memoryStore([summary('stored-1', 'hosted')]);
    store.read = async id => [record(id)];
    const element = await openHistory(store);
    const internals = element as unknown as { performUpdate(): void; requestUpdate(...args: unknown[]): void; isUpdatePending: boolean };
    const { performUpdate, requestUpdate } = internals;
    let rendering = false;
    let extra = 0;
    internals.performUpdate = () => {
      rendering = true;
      try { performUpdate.call(element); } finally { rendering = false; }
    };
    internals.requestUpdate = (...args) => {
      if (rendering && !internals.isUpdatePending) extra += 1;
      requestUpdate.apply(element, args);
    };
    shadow(element, '[part~="history-open"]')!.click();
    await waitUntil(() => transcript(element).length === 2);
    await waitUntil(() => !(shadow(element, '[part~="history"]') as HTMLElement & { open: boolean }).open);
    await settle();
    expect(extra).to.equal(0);
  });

  it('opens no entry whose dialog was closed, and reports no failed read over a new conversation', async () => {
    for (const ending of ['close', 'reset'] as const) {
      const slow = gate();
      const store = memoryStore([summary('stored-1', 'hosted')]);
      store.read = async id => {
        await slow.opened;
        if (ending === 'reset') throw new Error('store');
        return [record(id)];
      };
      const element = await openHistory(store);
      const codes: string[] = [];
      element.addEventListener('lr-live-error', event => codes.push((event as CustomEvent<{ code: string }>).detail.code));
      shadow(element, '[part~="history-open"]')!.click();
      if (ending === 'close') void (shadow(element, '[part~="history"]') as HTMLElement & { close(): Promise<void> }).close();
      else element.reset();
      slow.open();
      await settle();
      expect([transcript(element), codes], ending).to.deep.equal([[], []]);
      element.remove();
    }
  });
});
