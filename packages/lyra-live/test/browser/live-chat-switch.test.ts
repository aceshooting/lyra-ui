/** Changing where turns go while something loads or runs, and results that arrive after the conversation moved on. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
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

  it('asks the server after a switch from browser mode, even when the browser transport arrives later', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const { fetchFn, provider, chats } = backends(['/api/live']);
    const slow = gate();
    // A catalog that is still loading holds the browser transport's build open.
    const loading = { then: (done: (catalog: LyraGenCatalog) => void) => void slow.opened.then(() => done(initialCatalog)) } as unknown as LyraGenCatalog;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" endpoint="/api/live" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${loading} .fetch=${fetchFn}></lr-live-chat>`);
    await waitUntil(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/browser-transport.')), 'the browser transport loads');
    await settle();
    Object.assign(element, { mode: 'server', catalog: initialCatalog } as Partial<LyraLiveChatElement>);
    await waitFor(element, '[data-control="model"]');
    slow.open();
    await settle();
    const ended = new Promise(resolve => { for (const name of ['lr-live-turn', 'lr-live-error']) element.addEventListener(name, resolve, { once: true }); });
    await submit(element, 'Q');
    await ended;
    expect([chats.length, provider.seen.length]).to.deep.equal([1, 0]);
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
    await settle(3);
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
});
