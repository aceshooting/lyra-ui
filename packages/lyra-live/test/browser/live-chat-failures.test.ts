/** What the reader sees, and the page hears, when an answer, a store, a catalog or a scripted step does not come out as planned. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { HistoryRecord, HistorySummary } from '@aceshooting/lyra-live/history.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveTransport } from '@aceshooting/lyra-live/transports.js';
import type { LiveErrorCode, LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { sinkTexts } from '../../../lyra-ui/test/announcements.js';
import { composerOf, doneEvent, fakeTransport, gate, loadDeferredParts, memoryStore, sendAndWait, serverConfig, settle, submit, transcript, waitFor } from './fake-transport.js';

const MODELS = [{ id: 'model-a', label: 'Model A' }];
const answer: LiveWireEvent[] = [{ type: 'text', text: 'Fine.' }, doneEvent('Q', 'Fine.')];
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
const errorShown = (element: LyraLiveChatElement): string => shadow(element, '[part~="error"] p')?.textContent?.trim() ?? '';
const view = (text: string) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'live', revision: 1, root: { id: 'root', type: 'text', text } });
const dashboard = (text: string): LiveWireEvent => ({ type: 'dashboard', title: text, view: view(text) }) as LiveWireEvent;

async function mount(transport: LiveTransport, extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = document.createElement('lr-live-chat') as LyraLiveChatElement;
  Object.assign(element, { mode: transport.mode, catalog: initialCatalog, transport, ...extra });
  await fixture(html`<div>${element}</div>`);
  await elementUpdated(element);
  return element;
}
const server = (turns: LiveWireEvent[][] = [answer], extra: Partial<LyraLiveChatElement> = {}) => mount(fakeTransport({ config: serverConfig(MODELS), turns }), extra);

describe('lr-live-chat failures', () => {
  before(loadDeferredParts);

  it('says once that a control could not be loaded, and takes it back when it loads', async () => {
    const element = await server();
    const codes: string[] = [];
    element.addEventListener('lr-live-error', event => { codes.push(event.detail.code); });
    const parts = element as unknown as { partsSettled(loaded: boolean): void };
    parts.partsSettled(false);
    parts.partsSettled(false);
    await elementUpdated(element);
    expect(errorShown(element)).to.not.equal('');
    expect(codes).to.deep.equal(['failed']);
    parts.partsSettled(true);
    await elementUpdated(element);
    expect(errorShown(element)).to.equal('');
  });

  it('says so when the answer breaks off, and shows the host text for a code when there is one', async () => {
    const element = await server([[{ type: 'text', text: 'Half' }]], { errorText: code => (code === 'network' ? 'Our line dropped.' : undefined) });
    const failed = oneEvent(element, 'lr-live-error');
    await submit(element, 'Q');
    expect((await failed).detail.code).to.equal('network');
    await elementUpdated(element);
    expect(errorShown(element)).to.equal('Our line dropped.');
    expect(composerOf(element).value).to.equal('Q');
  });

  it('refuses a question over the limit, also one asked while the limit still loads', async () => {
    const loading = gate();
    const transport = fakeTransport({ turns: [answer] });
    transport.config = async () => { await loading.opened; return { ...serverConfig(MODELS), limits: { maxPromptChars: 5, maxContextBytes: 10 } } as never; };
    const element = await mount(transport);
    const errors: string[] = [];
    element.addEventListener('lr-live-error', event => errors.push((event as CustomEvent<{ code: string }>).detail.code));
    await submit(element, 'too long');
    loading.open();
    await waitUntil(() => errors.length === 1, 'refused after the limit arrived');
    await submit(element, 'too long');
    await waitUntil(() => errors.length === 2, 'refused at once');
    element.requestContext = 'more than ten bytes';
    await submit(element, 'Q');
    await waitUntil(() => errors.length === 3, 'context refused');
    expect(errors).to.deep.equal(['too-long', 'too-long', 'context-too-large']);
    expect(transport.requests.length).to.equal(0);
    element.endpoint = '/api';
    expect(await element.runTool('lookup', {})).to.deep.equal({ output: 'context-too-large', isError: true });
  });

  it('drops a question asked before a server turned out to answer none', async () => {
    const loading = gate();
    const transport = fakeTransport({ turns: [answer] });
    transport.config = async () => { await loading.opened; return { ...serverConfig(MODELS), providers: [] }; };
    const element = await mount(transport);
    await submit(element, 'Q');
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal(['Q']);
    loading.open();
    await waitUntil(() => transcript(element).length === 0, 'question dropped');
    expect(transport.requests.length).to.equal(0);
    expect(errorShown(element)).to.equal('');
  });

  it('keeps the result of a tool run when an lr-live-error listener starts over or fails again', async () => {
    const broken = defineTool({ name: 'lookup', description: 'Fails.', inputSchema: { type: 'object', properties: {} }, run: async () => { throw new Error('internal'); } });
    const element = await server([answer], { tools: [broken], endpoint: '' });
    const before = sinkTexts('assertive').length;
    element.addEventListener('lr-live-error', () => element.reset(), { once: true });
    expect(await element.runTool('lookup', {})).to.deep.equal({ output: 'tool-failed', isError: true });
    await elementUpdated(element);
    expect(errorShown(element), 'the new conversation has no error').to.equal('');
    expect(sinkTexts('assertive').length, 'nothing is said about the old one').to.be.at.most(before);

    element.addEventListener('lr-live-error', () => element.remove(), { once: true });
    expect(await element.runTool('lookup', {})).to.deep.equal({ output: 'tool-failed', isError: true });
    expect(sinkTexts('assertive').length, 'a removed element says nothing').to.be.at.most(before);
  });

  it('says nothing when a listener of lr-live-unauthorized removes the element', async () => {
    const element = await server([answer], { endpoint: '/api', fetch: (async () => Response.json({ error: 'unauthorized' }, { status: 401 })) as typeof fetch });
    const before = sinkTexts('assertive').length;
    element.addEventListener('lr-live-unauthorized', () => element.remove(), { once: true });
    expect((await element.runTool('lookup', {})).isError).to.equal(true);
    expect(sinkTexts('assertive').length).to.be.at.most(before);
  });

  it('sends no context when requestContext is false', async () => {
    const bodies: Record<string, unknown>[] = [];
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [answer] });
    const element = await mount(transport, {
      endpoint: '/api', requestContext: false,
      fetch: (async (_url: unknown, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>); return Response.json({ output: 'fine' }); }) as typeof fetch,
    });
    element.lang = 'en';
    expect(await element.runTool('lookup', {})).to.deep.equal({ output: 'fine', isError: false });
    element.requestContext = true;
    await element.runTool('lookup', {});
    expect(bodies).to.deep.equal([
      { name: 'lookup', input: {}, locale: 'en' },
      { name: 'lookup', input: {}, context: true, locale: 'en' },
    ]);
    element.requestContext = false;
    await sendAndWait(element, 'Q');
    expect(transport.requests.map(request => 'context' in request)).to.deep.equal([false]);
  });

  it('reports a configuration that fails without a code', async () => {
    const transport = fakeTransport({ turns: [answer] });
    transport.config = async () => { throw 'offline'; };
    const element = await mount(transport);
    await waitUntil(() => errorShown(element) !== '', 'error shown');
    expect(errorShown(element)).to.include('Something went wrong');
  });

  it('asks for sign-in when a tool run is not authorized', async () => {
    const element = await server([answer], { endpoint: '/api', fetch: (async () => Response.json({ error: 'unauthorized' }, { status: 401 })) as typeof fetch, tools: null as never });
    const asked = oneEvent(element, 'lr-live-unauthorized');
    expect(await element.runTool('lookup', {})).to.deep.equal({ output: 'unauthorized', isError: true });
    await asked;
  });

  it('announces and scrolls to a panel the dashboard added or changed, and nothing for a redraw without changes', async () => {
    const element = await server([[dashboard('Board'), ...answer]]);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[data-live-view]');
    const target = element.liveView as unknown as HTMLElement & { elementForNode(id: string): HTMLElement | null; updateComplete: Promise<unknown> };
    const updates = (): number => sinkTexts().filter(text => text === 'Panels updated').length;
    const asked: string[] = [], scrolls: unknown[] = [], spoken: number[] = [];
    target.elementForNode = id => { asked.push(id); return Object.assign(document.createElement('div'), { scrollIntoView: (options: unknown) => { scrolls.push([id, options]); } }); };
    for (const changes of [{ changed: [], added: ['new'], removed: [] }, { changed: ['old'], added: ['new'], removed: [] }, { changed: [], added: [], removed: ['gone'] }]) {
      const before = updates();
      target.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: { surfaceId: 'live', revision: 1, changes } }));
      if (changes.added.length || changes.changed.length) await waitUntil(() => updates() > before, 'the update is announced');
      else await settle(3);
      spoken.push(updates() - before);
    }
    expect(asked).to.deep.equal(['new', 'old']);
    const nearest = { block: 'nearest', inline: 'nearest' };
    expect(scrolls).to.deep.equal([['new', nearest], ['old', nearest]]);
    expect(spoken).to.deep.equal([1, 1, 0]);
  });

  it('a dashboard that is ready after another one replaced it reports nothing for the new one', async () => {
    const next = { type: 'dashboard', title: 'Second', view: { ...view('Second'), surfaceId: 'other' } } as LiveWireEvent;
    const element = await server([[dashboard('First'), ...answer], [next, ...answer]], { withMetrics: true });
    const spoken = (title: string): number => sinkTexts().filter(text => text === `Dashboard updated: ${title}`).length;
    await sendAndWait(element, 'Q');
    await waitUntil(() => spoken('First') === 1, 'the first dashboard is announced');
    let late = 0;
    element.addEventListener('lr-live-dashboard', () => {
      late += 1;
      element.liveView!.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: { surfaceId: 'live', revision: 1 }, bubbles: true, composed: true }));
    });
    const before = spoken('Second');
    await sendAndWait(element, 'Q');
    await waitUntil(() => spoken('Second') > before, 'the second dashboard is announced');
    await settle(3);
    expect([late, spoken('Second') - before]).to.deep.equal([1, 1]);
  });

  it('passes on what a turn cost', async () => {
    const element = await server([[{ ...doneEvent('Q', 'Fine.'), costUsd: 0.25 } as LiveWireEvent]]);
    expect((await sendAndWait(element, 'Q')).detail.costUsd).to.equal(0.25);
  });

  it('shows an error for a catalog loader that gives no catalog', async () => {
    const element = await server([[dashboard('Board'), ...answer]], { catalog: (async () => undefined) as never });
    await sendAndWait(element, 'Q');
    await waitUntil(() => errorShown(element) !== '', 'error shown');
    expect(shadow(element, '[data-live-view]') === null).to.equal(true);
  });

  it('shows the dashboard of a new conversation whose predecessor still waited for the catalog', async () => {
    const loading = gate();
    const element = await server([[dashboard('Old'), ...answer], [dashboard('New'), ...answer]], { catalog: async () => { await loading.opened; return initialCatalog; } });
    await sendAndWait(element, 'Q');
    element.reset();
    await sendAndWait(element, 'Q');
    loading.open();
    await waitFor(element, '[data-live-view]');
    expect(shadow(element, '.canvas-title')?.textContent).to.equal('New');
  });

  it('ignores the late configuration of a server that was replaced', async () => {
    const first = gate();
    const asked: string[] = [];
    const element = document.createElement('lr-live-chat') as LyraLiveChatElement;
    Object.assign(element, { mode: 'server', endpoint: '/first', catalog: initialCatalog, fetch: async (input: RequestInfo | URL) => {
      const late = String(input).includes('/first');
      asked.push(String(input));
      if (late) await first.opened;
      return Response.json({ ...serverConfig([{ id: late ? 'old' : 'new', label: late ? 'Old' : 'New' }, ...MODELS]), stateful: false });
    } });
    await fixture(html`<div>${element}</div>`);
    element.endpoint = '/second';
    const model = () => (shadow(element, '[data-control="model"]') as (HTMLElement & { value: string }) | null)?.value;
    await waitUntil(() => model() === 'new', 'model of the second server');
    first.open();
    await settle();
    expect(model()).to.equal('new');
    expect(new URL(asked.at(-1)!, location.href).pathname).to.equal('/second/config');
  });
});

/** The dashboards the page hears of from now on. */
function dashboardsOf(element: LyraLiveChatElement): string[] {
  const titles: string[] = [];
  element.addEventListener('lr-live-dashboard', event => {
    const { title, view: shown, provisional } = (event as CustomEvent<{ title: string; view: { root: { text: string } }; provisional: boolean }>).detail;
    titles.push(`${title}: ${shown.root.text}${provisional ? ' (provisional)' : ''}`);
  });
  return titles;
}

/** A scripted transport whose Back and Start over answer what the test says. */
function steps(navigate: { back?: () => Promise<unknown>; restart?: () => Promise<unknown> }): LiveTransport {
  return { ...fakeTransport({ mode: 'scripted', turns: [answer] }), choices: () => [{ id: 'a', label: 'A' }], canGoBack: () => true, ...navigate } as LiveTransport;
}
const goBack = (element: LyraLiveChatElement): void => shadow(element, '[data-action="back"]')?.click();

describe('lr-live-chat scripted navigation', () => {
  before(loadDeferredParts);

  it('keeps the transcript and names the error when a step cannot be shown', async () => {
    const outcomes: (() => Promise<unknown>)[] = [
      async () => ({ ok: false, code: 'aborted' }), async () => ({ ok: false, code: 'timeout' satisfies LiveErrorCode }), async () => undefined, async () => { throw new Error('tree'); },
    ];
    const element = await mount(steps({ back: () => outcomes.shift()!() }));
    await sendAndWait(element, 'Q');
    const codes: string[] = [];
    element.addEventListener('lr-live-error', event => codes.push((event as CustomEvent<{ code: string }>).detail.code));
    for (const expected of [[], ['timeout'], ['timeout', 'failed'], ['timeout', 'failed', 'failed']]) {
      goBack(element);
      await settle(2);
      await elementUpdated(element);
      expect(codes).to.deep.equal(expected);
      expect(transcript(element)).to.deep.equal(['Q', 'Fine.']);
    }
    expect(shadow(element, '[data-action="restart"]') === null, 'no Start over without a restart').to.equal(true);
  });

  it('reports the dashboard of the step that Back shows, and none for a step without one', async () => {
    const views = [view('Start'), null];
    const element = await mount(steps({ back: async () => ({ ok: true, reply: '', title: 'Step', view: views.shift() }) }));
    await sendAndWait(element, 'Q');
    const heard = dashboardsOf(element);
    for (let step = 0; step < 2; step++) {
      goBack(element);
      await settle(2);
      await elementUpdated(element);
      expect(heard).to.deep.equal(['Step: Start']);
    }
  });

  it('drops a step that arrives after a new conversation, and Back pressed as the transport changes', async () => {
    const step = gate();
    let calls = 0;
    const element = await mount(steps({ back: async () => { calls += 1; await step.opened; return { ok: true, reply: '', title: 'Late', view: view('Late') }; } }));
    await sendAndWait(element, 'Q');
    goBack(element);
    element.reset();
    step.open();
    await settle();
    expect(shadow(element, '[data-live-view]') === null).to.equal(true);
    element.transport = fakeTransport({ mode: 'scripted', turns: [answer] });
    goBack(element);
    await elementUpdated(element);
    expect(calls).to.equal(1);
  });
});

describe('lr-live-chat dashboards from tools and history', () => {
  before(loadDeferredParts);

  it('reports the dashboard a tool shows', async () => {
    const lookup = defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: {} }, run: async () => 'Byblos' });
    const element = await server([answer], { tools: [lookup], toolResultView: step => view(String(step.result)) as never });
    const heard = dashboardsOf(element);
    await element.runTool('lookup', {});
    expect(heard).to.deep.equal(['lookup: Byblos']);
  });

  it('reports the dashboard of a conversation opened from the history', async () => {
    const summary: HistorySummary = { conversationId: 'stored-1', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Stored', turns: 1 };
    const record = { ...summary, prompt: 'Stored', reply: 'Answer', dashboards: [{ title: 'Costs', view: view('Stored board') }], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider' } as unknown as HistoryRecord;
    const element = await server([answer], { history: memoryStore([summary], [record]) });
    const heard = dashboardsOf(element);
    await waitFor(element, '[data-action="history"]');
    shadow(element, '[data-action="history"]')?.click();
    await waitFor(element, '[part~="history-open"]');
    shadow(element, '[part~="history-open"]')?.click();
    await waitUntil(() => transcript(element).includes('Answer'), 'the conversation opens');
    expect(heard).to.deep.equal(['Costs: Stored board']);
  });
});

describe('lr-live-chat history failures', () => {
  before(loadDeferredParts);
  const item: HistorySummary = { conversationId: 'stored-1', createdAt: '2026-12-01T10:00:00Z', updatedAt: 'no date', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Stored', turns: 1 };
  const refuse = async (): Promise<never> => { throw new Error('store'); };

  async function open(store: ReturnType<typeof memoryStore>, transport?: LiveTransport): Promise<{ element: LyraLiveChatElement; codes: string[] }> {
    const element = await mount(transport ?? fakeTransport({ config: serverConfig(MODELS), turns: [answer] }), { history: store });
    const codes: string[] = [];
    element.addEventListener('lr-live-error', event => codes.push((event as CustomEvent<{ code: string }>).detail.code));
    await waitFor(element, '[data-action="history"]');
    shadow(element, '[data-action="history"]')?.click();
    return { element, codes };
  }

  it('shows an empty list and an error when the store cannot be listed', async () => {
    const store = memoryStore();
    store.list = refuse;
    const { element, codes } = await open(store);
    await waitFor(element, '.history-empty');
    expect(codes).to.deep.equal(['failed']);
  });

  it('does not report a late list failure over a new conversation after history closes', async () => {
    const store = memoryStore();
    const slow = gate();
    const started = gate();
    store.list = async () => {
      started.open();
      await slow.opened;
      return refuse();
    };
    const { element, codes } = await open(store);
    await started.opened;
    await waitFor(element, '[part~="history"]');
    const history = shadow(element, '[part~="history"]') as HTMLElement & { close(): Promise<void> };
    await history.close();
    element.reset();
    await sendAndWait(element, 'New question');
    slow.open();
    await settle();
    expect(transcript(element)).to.deep.equal(['New question', 'Fine.']);
    expect(codes).to.deep.equal([]);
    expect(errorShown(element)).to.equal('');
  });

  it('asks nothing when the host takes the store away right after Delete, and deletes nothing', async () => {
    const store = memoryStore([item]);
    let deleted = 0;
    store.delete = async () => { deleted += 1; };
    const { element, codes } = await open(store);
    await waitFor(element, '[data-delete]');
    shadow(element, '[data-delete]')!.click();
    element.history = memoryStore();
    await elementUpdated(element);
    await settle(20);
    expect(document.querySelector('[data-lr-confirm-action="confirm"]') === null).to.equal(true);
    expect([deleted, codes]).to.deep.equal([0, []]);
  });

  it('keeps the conversation when an entry cannot be read or deleted, or a turn runs', async () => {
    const running = gate();
    const store = memoryStore([item]);
    let reads = 0;
    store.read = async () => { reads += 1; return refuse(); };
    store.delete = refuse;
    const { element, codes } = await open(store, fakeTransport({ config: serverConfig(MODELS), turns: [answer], before: () => running.opened }));
    await waitFor(element, '[part~="history-open"]');
    expect(shadow(element, '.history-meta')?.textContent, 'an unreadable date is left out').to.equal(' · fake');
    shadow(element, '[part~="history-open"]')?.click();
    await waitUntil(() => codes.length === 1, 'read failure reported');
    shadow(element, '[data-delete]')?.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action="confirm"]') !== null, 'confirmation shown', { timeout: 3000 });
    document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]')!.click();
    await waitUntil(() => codes.length === 2, 'delete failure reported');
    expect(shadow(element, '[data-delete]') === null).to.equal(false);
    const done = oneEvent(element, 'lr-live-turn');
    await submit(element, 'Q');
    shadow(element, '[part~="history-open"]')?.click();
    running.open();
    await done;
    expect([reads, codes]).to.deep.equal([1, ['failed', 'failed']]);
  });

  it('says when the list leaves conversations out, and when the history kept only a part of a turn', async () => {
    const items = Array.from({ length: 51 }, (_, index): HistorySummary => ({ ...item, conversationId: `stored-${index}` }));
    const record: HistoryRecord = { ...item, id: 'r', prompt: 'Long question', reply: '', dashboards: [], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider', truncated: true };
    const store = memoryStore(items, [record, { ...record, id: 's', reply: 'All of it', truncated: false }]);
    store.list = async query => items.slice(0, query.limit);
    const { element } = await open(store);
    await waitFor(element, '[data-notice="limit"]');
    expect(shadow(element, '[data-notice="limit"]')?.textContent).to.equal('Only the first 50 items are shown.');
    expect(element.shadowRoot?.querySelectorAll('[part~="history-open"]').length).to.equal(50);
    shadow(element, '[part~="history-open"]')?.click();
    await waitFor(element, '[data-truncated]');
    expect([...element.shadowRoot!.querySelectorAll('[data-truncated]')].map(note => note.textContent)).to.deep.equal(['Some output was omitted because it exceeded the size limit.']);
    items.pop();
    shadow(element, '[data-action="history"]')?.click();
    await waitUntil(() => shadow(element, '[data-notice="limit"]') === null, 'the list is complete');
  });

  it('lists every conversation again after a filter', async () => {
    const asked: unknown[] = [];
    const store = memoryStore([item]);
    store.list = async query => { asked.push(query?.mode); return [item]; };
    const { element } = await open(store);
    await waitFor(element, '[part~="history-open"]');
    const filter = shadow(element, '[data-control="history-filter"]') as HTMLElement & { value: string };
    for (const value of ['byok', 'all']) {
      filter.value = value;
      filter.dispatchEvent(new CustomEvent('lr-change', { detail: { value } }));
      await settle(1);
    }
    expect(asked).to.deep.equal([undefined, 'byok', undefined]);
  });

  it('shows a stored conversation whose turn failed without its missing answer', async () => {
    const record = { conversationId: 'stored-1', createdAt: '2026-12-01T10:00:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', prompt: 'Lost', reply: '', dashboards: [], toolCalls: [], usage: { input: 0, output: 0 }, usageSource: 'provider', outcome: 'error' } as unknown as HistoryRecord;
    const { element } = await open(memoryStore([item], [record]));
    await waitFor(element, '[part~="history-open"]');
    shadow(element, '[part~="history-open"]')?.click();
    await waitUntil(() => transcript(element).includes('Lost'), 'restored');
    await elementUpdated(element);
    expect(['user', 'assistant'].map(role => element.shadowRoot!.querySelectorAll(`lr-chat-message[message-role="${role}"]`).length)).to.deep.equal([1, 0]);
  });

  it('shows the chat when the host sets no list of examples, no quick tools and no view options', async () => {
    const element = await server([[dashboard('Shown'), ...answer]], { examples: null as never, quickTools: 'none' as never, viewOptions: null as never });
    expect(shadow(element, 'lr-suggestion-chips') === null).to.equal(true);
    await sendAndWait(element, 'Q');
    await waitUntil(() => shadow(element, 'lr-gen-view')?.shadowRoot?.textContent?.includes('Shown'), 'dashboard shown');
  });

  it('ignores unrelated body nodes during delete confirmation and reports failed when observer setup throws', async () => {
    const store = memoryStore([item]);
    const { element, codes } = await open(store);
    await waitFor(element, '[data-delete]');
    const decoy = document.createElement('span');
    // Append an unrelated node right after MutationObserver starts observing doc.body so it skips non-matching nodes (live-chat-history.ts:214).
    const origObserve = MutationObserver.prototype.observe;
    let appended = false;
    MutationObserver.prototype.observe = function (target: Node, options?: MutationObserverInit) {
      origObserve.call(this, target, options);
      if (!appended && target === document.body) {
        appended = true;
        document.body.append(decoy);
      }
    };
    try {
      shadow(element, '[data-delete]')!.click();
      await waitUntil(() => document.querySelector('lr-dialog[open] [data-lr-confirm-action="cancel"]') !== null, 'confirmation shown', { timeout: 3000 });
      const dialog = document.querySelector<HTMLElement & { open: boolean; updateComplete?: Promise<unknown> }>('lr-dialog[open]')!;
      const cancelBtn = dialog.querySelector<HTMLElement>('[data-lr-confirm-action="cancel"]')!;
      if (dialog.updateComplete) await dialog.updateComplete;
      await elementUpdated(cancelBtn);
      decoy.remove();
      cancelBtn.click();
      await waitUntil(() => !dialog.open, 'confirmation closed', { timeout: 3000 });
    } finally {
      decoy.remove();
      MutationObserver.prototype.observe = origObserve;
    }

    // When MutationObserver.observe throws during delete confirmation, live-chat-history catches and reports 'failed' (lines 226-229).
    MutationObserver.prototype.observe = function () { throw new Error('observe boom'); };
    try {
      shadow(element, '[data-delete]')!.click();
      await waitUntil(() => codes.includes('failed'), 'failed error reported from catch');
    } finally {
      MutationObserver.prototype.observe = origObserve;
    }
  });
});
