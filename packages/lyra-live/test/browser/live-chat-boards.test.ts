/** Several boards in one conversation, read as rendered inside `lr-gen-view`, whatever revision each one arrives with. */
import { elementUpdated, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog, liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { HistoryRecord } from '@aceshooting/lyra-live/history.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { createConnector } from '@aceshooting/lyra-live/providers.js';
import { createLiveChatHandler } from '@aceshooting/lyra-live/server.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, deepMarkup, doneEvent, FAKE_KEY, fakeTransport, gate, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, submit, textStream, toolStream, transcript, waitFor } from './fake-transport.js';

const BASE = '/api/assistant';
const NAMESPACE = 'lyra-live-boards';
const MODELS = [{ id: 'model-a', label: 'Model A' }];

const view = (text: string, revision = 1) => ({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision, root: { id: 'root', type: 'text', text } });
const dashboard = (text: string, revision = 1): LiveWireEvent => ({ type: 'dashboard', title: text, view: view(text, revision) } as LiveWireEvent);
/** A model-written board whose first tile is labelled `label`. */
const board = (label: string) => ({ id: 'board', type: 'board', children: [{ id: 'kpis', type: 'metric-row', children: [
  { id: 's1', type: 'stat', props: { label, value: 8 } },
  { id: 's2', type: 'stat', props: { label: 'Total', value: 4 } },
] }] });
/** The provider streams of one turn: the model draws `label`, then says `Done.` */
const drawTurn = (label: string): string[] => [toolStream('render_dashboard', { title: label, board: board(label) }), textStream('Done.')];

/** Wait until the canvas view renders `text`; a refused view renders its error instead. */
const shows = (element: LyraLiveChatElement, text: string): Promise<void> =>
  waitUntil(() => element.liveView !== null && deepMarkup(element.liveView).includes(text), `the canvas shows ${text}`, { timeout: 5000 });
const revisionOf = (element: LyraLiveChatElement): number => (element.liveView as unknown as { document: { revision: number } }).document.revision;

describe('lr-live-chat boards', () => {
  before(loadDeferredParts);
  afterEach(() => createKeyStorage({ namespace: NAMESPACE }).forget('openai'));

  it('shows the second board of a stateless server, which numbers each turn from 1', async () => {
    const handler = createLiveChatHandler({
      basePath: BASE,
      providers: { openai: { connector: createConnector('openai', { apiKey: FAKE_KEY, fetch: providerFetch([...drawTurn('Northern sales'), ...drawTurn('Southern costs')]) }), preset: 'openai', models: MODELS } },
      catalog: liveDashboardCatalog,
      authorize: async () => true,
    });
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => handler(new Request(new URL(String(input), location.href), init))) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint=${BASE} .catalog=${liveDashboardCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    const shown: number[] = [];
    element.addEventListener('lr-live-dashboard', event => shown.push((event as CustomEvent<{ view: { revision: number } }>).detail.view.revision));
    await sendAndWait(element, 'Sales?');
    await shows(element, 'Northern sales');
    await sendAndWait(element, 'And costs?');
    await shows(element, 'Southern costs');
    expect(shown).to.deep.equal([1, 2]);
    expect(revisionOf(element)).to.equal(2);
    // The question of an ask action still belongs to the board on screen.
    element.liveView?.dispatchEvent(new CustomEvent('lr-gen-action', { detail: { surfaceId: 'live', nodeId: 'board', revision: 2, name: 'ask', payload: { question: 'Why?' } } }));
    expect(composerOf(element).value).to.equal('Why?');
  });

  it('shows the second board the page validates itself', async () => {
    let turn = 0;
    const lines = (events: unknown[]): Response => new Response(events.map(event => `${JSON.stringify(event)}\n`).join(''), { headers: { 'content-type': 'application/x-ndjson' } });
    const fetchFn = (async (input: RequestInfo | URL) => {
      const path = new URL(String(input), location.href).pathname.slice(BASE.length);
      if (path === '/config') return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'client', providers: [{ id: 'fake', label: 'Fake AI', models: MODELS, dataLeavesHost: false }] });
      if (path !== '/chat') return new Response(null, { status: 204 });
      const label = (turn += 1) === 1 ? 'Northern sales' : 'Southern costs';
      const turnId = `turn-000${turn}-fixture`;
      return lines([
        { type: 'start', conversationId: 'conversation-1', turnId },
        { type: 'dashboard-candidate', turnId, callId: 'call-1', title: label, board: board(label), revision: 1 },
        { type: 'tool', id: 'call-1', name: 'render_dashboard', state: 'done', input: {} },
        doneEvent('Q', 'A'),
      ]);
    }) as typeof fetch;
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint=${BASE} .catalog=${liveDashboardCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await sendAndWait(element, 'Sales?');
    await shows(element, 'Northern sales');
    await sendAndWait(element, 'And costs?');
    await shows(element, 'Southern costs');
  });

  it('shows a stored board opened over a later one, and the next board after it', async () => {
    const record = { conversationId: 'conversation-1', createdAt: '2026-12-01T10:00:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', prompt: 'Earlier question', reply: 'Earlier answer', dashboards: [{ title: 'Stored', view: view('Stored board', 2) }], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider' } as unknown as HistoryRecord;
    const store = memoryStore([{ conversationId: 'conversation-1', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Earlier question', turns: 1 }], [record]);
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[dashboard('Board five', 5), doneEvent('Q', 'A')], [dashboard('Board after', 1), doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await shows(element, 'Board five');
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await waitFor(element, '[part~="history-open"]');
    element.shadowRoot?.querySelector<HTMLElement>('[part~="history-open"]')?.click();
    await shows(element, 'Stored board');
    await sendAndWait(element, 'Next');
    await shows(element, 'Board after');
  });

  it('shows the board of a browser transport rebuilt after an input changed', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const fetchFn = providerFetch([...drawTurn('Northern sales'), ...drawTurn('Southern costs')]);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${liveDashboardCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    await sendAndWait(element, 'Sales?');
    await shows(element, 'Northern sales');
    element.tools = [];
    await elementUpdated(element);
    await sendAndWait(element, 'And costs?');
    await shows(element, 'Southern costs');
  });

  it('shows each view toolResultView returns, also with a constant revision', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .catalog=${initialCatalog} .toolResultView=${(step: { result: unknown }) => view(`City ${String(step.result)}`)}></lr-live-chat>`);
    element.tools = [defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: { city: { type: 'string' } } }, run: async input => (input as { city: string }).city })];
    await element.runTool('lookup', { city: 'Byblos' });
    await shows(element, 'City Byblos');
    await element.runTool('lookup', { city: 'Tyre' });
    await shows(element, 'City Tyre');
  });
});

describe('lr-live-chat streaming', () => {
  before(loadDeferredParts);
  const idle = (element: LyraLiveChatElement): boolean => element.liveView?.getAttribute('aria-busy') === 'false';

  it('never renders the board again for text that streams after it', async () => {
    const text = gate();
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [] });
    transport.send = async function* () {
      yield dashboard('Board');
      await text.opened;
      for (let i = 0; i < 12; i += 1) {
        yield { type: 'text', text: `word${i} ` };
        await nextFrame();
      }
      yield doneEvent('Q', 'words');
    };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await submit(element, 'Q');
    await shows(element, 'Board');
    await waitUntil(() => idle(element), 'the board is ready');
    let restarts = 0;
    const observer = new MutationObserver(records => { restarts += records.length; });
    observer.observe(element.liveView!, { attributes: true, attributeFilter: ['aria-busy'] });
    const turn = oneEvent(element, 'lr-live-turn');
    text.open();
    await turn;
    await nextFrame();
    observer.disconnect();
    expect(restarts).to.equal(0);
    expect(idle(element)).to.equal(true);
  });

  it('adds streamed text to the transcript at most once per frame, and all of it before the turn ends', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [] });
    const words = Array.from({ length: 60 }, (_, i) => `word${i} `);
    transport.send = async function* () {
      for (const word of words) yield { type: 'text', text: word };
      yield doneEvent('Q', words.join(''));
    };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await elementUpdated(element);
    const seen = new Set<string>();
    let frames = 0;
    let counting = true;
    const count = (): void => { frames += 1; if (counting) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    const observer = new MutationObserver(() => { const reply = transcript(element)[1]; if (reply) seen.add(reply); });
    observer.observe(element.shadowRoot!, { subtree: true, childList: true, characterData: true });
    await sendAndWait(element, 'Q');
    counting = false;
    observer.disconnect();
    expect(transcript(element)[1]).to.equal(words.join(''));
    // One change per frame, plus the flush that ends the turn.
    expect(seen.size <= frames + 1, `${seen.size} changes in ${frames} frames`).to.equal(true);
    expect(seen.size < 20, `${seen.size} changes`).to.equal(true);
  });

  it('hands the same lists to its controls while nothing in them changed', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'tool', id: 't1', name: 'lookup', state: 'done', input: {}, result: { columns: ['city'], rows: [['Byblos']] } }, dashboard('Board'), doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .quickTools=${[{ name: 'lookup', input: {} }]} .exportFormats=${['csv', 'png']} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    await shows(element, 'Board');
    const lists = (): unknown[] => {
      const read = (selector: string, name: string): unknown => (element.shadowRoot?.querySelector(selector) as unknown as Record<string, unknown> | null)?.[name];
      return [read('.quick-tools', 'suggestions'), read('[data-control="mode"]', 'items'), read('lr-export-button', 'formats'), read('[data-live-view]', 'viewStyles'), element.shadowRoot?.querySelector('[part~="data"] td')?.firstChild];
    };
    const before = lists();
    element.requestUpdate();
    await elementUpdated(element);
    expect(before.map(list => list !== undefined)).to.deep.equal([true, true, true, true, true]);
    expect(lists().map((list, i) => list === before[i])).to.deep.equal([true, true, true, true, true]);
  });

  it('shows a late translation in lists it keeps between renders', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'text', text: 'A' }, doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    element.strings = { liveModeServer: 'Hébergé', liveUsage: '{input} / {output}' };
    await elementUpdated(element);
    const modes = element.shadowRoot!.querySelector('[data-control="mode"]') as unknown as { items: { label: string }[] };
    expect(modes.items.map(item => item.label)).to.deep.equal(['Demo', 'Hébergé']);
    expect(element.shadowRoot!.querySelector('[part~="usage"]')?.textContent).to.include('12 / 34');
  });
});
