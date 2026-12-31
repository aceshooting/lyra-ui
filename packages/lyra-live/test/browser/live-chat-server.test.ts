import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog, liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { defineTool, toolOutput } from '@aceshooting/lyra-live/tools.js';
import type { LiveToolStep, LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, loadDeferredParts, sendAndWait, submit, waitFor } from './fake-transport.js';

const BASE = '/api/assistant';

interface Seen { path: string; body: Record<string, unknown> | undefined }

const ndjson = (events: unknown[]): Response =>
  new Response(events.map(event => `${JSON.stringify(event)}\n`).join(''), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });

const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };

/** A `lyra-live/1` server behind the element's `fetch` property. */
function server(config: Record<string, unknown>, chat: (body: Record<string, unknown>) => Response, tool?: (body: Record<string, unknown>) => Response) {
  const seen: Seen[] = [];
  const fn = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const path = new URL(String(input), location.href).pathname.slice(BASE.length);
    const body = typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    seen.push({ path, body });
    if (path === '/config') return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', ...config });
    if (path === '/chat') return chat(body ?? {});
    if (path === '/tools' && tool) return tool(body ?? {});
    if (path.startsWith('/history')) return Response.json([]);
    return new Response(null, { status: 404 });
  };
  return Object.assign(fn, { seen });
}

const provider = { id: 'fixture', label: 'Fixture', models: [{ id: 'model-a', label: 'Model A' }], dataLeavesHost: true };

async function mount(fetchFn: typeof fetch, extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint=${BASE} .catalog=${extra.catalog ?? initialCatalog} .fetch=${fetchFn}
    .requestContext=${extra.requestContext} .quickTools=${extra.quickTools ?? []} .toolLabel=${extra.toolLabel}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

describe('lr-live-chat with a server', () => {
  before(loadDeferredParts);
  it('sends no conversationId to a stateful server until start supplies one, even when sent before /config answers', async () => {
    const spy = server({ stateful: true, providers: [provider] }, () => ndjson([{ type: 'start', conversationId: 'server-conv-0001', turnId: 'turn-0001-fixture' }, { type: 'text', text: 'Hi.' }, { ...done, history: [] }]));
    let answer = (): void => {};
    const answered = new Promise<void>(resolve => { answer = resolve; });
    const element = await mount(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/config')) await answered;
      return spy(input, init);
    });
    const first = oneEvent(element, 'lr-live-turn');
    await submit(element, 'First question.');
    answer();
    await first;
    await sendAndWait(element, 'Second question.');
    const chats = spy.seen.filter(entry => entry.path === '/chat').map(entry => entry.body);
    expect(chats.length).to.equal(2);
    expect('conversationId' in (chats[0] ?? {})).to.equal(false);
    expect(chats[0]?.['history']).to.equal(undefined);
    expect(chats[1]?.['conversationId']).to.equal('server-conv-0001');
  });

  it('takes the conversationId of a stateful server only once a turn finished, so a failed first turn can be sent again', async () => {
    let turn = 0;
    const spy = server({ stateful: true, providers: [provider] }, () => {
      turn += 1;
      const start = { type: 'start', conversationId: `server-conv-000${turn}`, turnId: `turn-000${turn}-fixture` };
      return ndjson(turn === 1 ? [start, { type: 'error', code: 'provider-unavailable' }] : [start, { type: 'text', text: 'Hi.' }, { ...done, history: [] }]);
    });
    const element = await mount(spy);
    const failed = oneEvent(element, 'lr-live-error');
    await submit(element, 'First question.');
    await failed;
    const retried = oneEvent(element, 'lr-live-turn');
    element.retry();
    await retried;
    await sendAndWait(element, 'Second question.');
    const ids = spy.seen.filter(entry => entry.path === '/chat').map(entry => entry.body?.['conversationId']);
    expect(ids).to.deep.equal([undefined, undefined, 'server-conv-0002']);
  });

  it('stops at a server that speaks another protocol and asks it nothing else', async () => {
    for (const protocol of ['lyra-live/2', undefined]) {
      const spy = server({ protocol, history: true, providers: [provider] }, () => ndjson([{ type: 'text', text: 'Hi.' }, done]));
      const element = await mount(spy);
      await waitFor(element, '[part~="error"][data-code="failed"]');
      expect(element.shadowRoot?.querySelector('[data-control="model"], [data-action="history"]') === null).to.equal(true);
      const error = oneEvent(element, 'lr-live-error');
      await submit(element, 'Hello');
      expect((await error).detail.code).to.equal('failed');
      await elementUpdated(element);
      expect(composerOf(element).value).to.equal('Hello');
      expect([...new Set(spy.seen.map(entry => entry.path))]).to.deep.equal(['/config']);
    }
  });

  it('keeps one conversationId across the turns of a stateless server', async () => {
    const spy = server({ providers: [provider] }, body => ndjson([{ type: 'start', conversationId: body['conversationId'] }, { type: 'text', text: 'Hi.' }, done]));
    const element = await mount(spy);
    await sendAndWait(element, 'One');
    await sendAndWait(element, 'Two');
    const ids = spy.seen.filter(entry => entry.path === '/chat').map(entry => entry.body?.['conversationId']);
    expect(typeof ids[0]).to.equal('string');
    expect(ids[1]).to.equal(ids[0]);
  });

  it('fails visibly with context-too-large and keeps the prompt', async () => {
    const spy = server({ providers: [provider], limits: { maxContextBytes: 64 } }, () => ndjson([done]));
    const element = await mount(spy, { requestContext: { note: 'x'.repeat(80) } });
    await waitUntil(() => spy.seen.some(entry => entry.path === '/config'));
    const error = oneEvent(element, 'lr-live-error');
    await submit(element, 'Too much context');
    expect((await error).detail.code).to.equal('context-too-large');
    await elementUpdated(element);
    expect(spy.seen.some(entry => entry.path === '/chat')).to.equal(false);
    expect(composerOf(element).value).to.equal('Too much context');
    expect(element.shadowRoot?.querySelector('[part~="error"]')?.getAttribute('data-code')).to.equal('context-too-large');
  });

  it('runTool posts context and locale through the element fetch', async () => {
    const spy = server({ providers: [provider] }, () => ndjson([done]), () => Response.json({ output: { columns: ['city'], rows: [['Paris']] } }));
    const element = await mount(spy, { requestContext: { period: 'Q4' } });
    element.lang = 'en-GB';
    await elementUpdated(element);
    const result = await element.runTool('lookup_city', { city: 'Paris' });
    expect(result.isError).to.equal(false);
    const posted = spy.seen.find(entry => entry.path === '/tools');
    expect(posted?.body).to.deep.equal({ name: 'lookup_city', input: { city: 'Paris' }, context: { period: 'Q4' }, locale: 'en-GB' });
  });

  it('a tools-only server hides the pickers and the composer and offers quick tools', async () => {
    const spy = server({ providers: [] }, () => ndjson([done]), () => Response.json({ output: { columns: ['city', 'people'], rows: [['Paris', 2102650]] } }));
    const element = await mount(spy, { quickTools: [{ name: 'lookup_population', input: { city: 'Paris' } }], toolLabel: name => (name === 'lookup_population' ? 'Population' : undefined) });
    await waitFor(element, '.quick-tools');
    await waitUntil(() => element.shadowRoot?.querySelector('[part~="composer"]') === null, 'composer hidden');
    expect(element.shadowRoot?.querySelector('[data-control="provider"], [data-control="model"]') === null).to.equal(true);
    const chips = element.shadowRoot?.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('.quick-tools');
    await chips?.updateComplete;
    expect(chips?.getAttribute('label')).to.equal('Quick tools');
    const chip = chips?.shadowRoot?.querySelector<HTMLElement>('[part~="chip"]');
    expect(chip?.textContent).to.include('Population');
    const ran = oneEvent(element, 'lr-live-tool');
    chip?.click();
    expect((await ran).detail).to.deep.equal({ name: 'lookup_population', input: { city: 'Paris' }, result: { columns: ['city', 'people'], rows: [['Paris', 2102650]] } });
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelector('[part~="data"] caption')?.textContent).to.equal('Population');
    expect(spy.seen.some(entry => entry.path === '/chat')).to.equal(false);
  });

  it('reads the history routes through the element fetch', async () => {
    const spy = server({ providers: [provider], history: true }, () => ndjson([done]));
    const element = await mount(spy);
    await waitFor(element, '[data-action="history"]');
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await waitUntil(() => spy.seen.some(entry => entry.path === '/history'), 'history listed through the element fetch');
  });

  it('deletes a conversation from History in server mode without an explicit .history store', async () => {
    let items = [{
      conversationId: 'conv-server-01',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:05:00Z',
      mode: 'hosted',
      provider: 'fixture',
      model: 'model-a',
      firstPrompt: 'Server conversation to delete',
      turns: 1,
    }];
    const deletes: Array<{ path: string; header: string | null }> = [];
    const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const path = new URL(String(input), location.href).pathname.slice(BASE.length);
      if (path === '/config') return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', history: true, providers: [provider] });
      if (path === '/history') return Response.json(items);
      if (path === '/history/conv-server-01' && init.method === 'DELETE') {
        deletes.push({ path, header: new Headers(init.headers).get('x-lyra-live') });
        items = [];
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const element = await mount(fetchFn);
    await waitFor(element, '[data-action="history"]');
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await waitFor(element, '[data-delete="conv-server-01"]');
    element.shadowRoot?.querySelector<HTMLElement>('[data-delete="conv-server-01"]')?.click();
    await waitUntil(() => document.querySelector('[data-lr-confirm-action="confirm"]') !== null, 'confirmation dialog opened', { timeout: 3000 });
    document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]')!.click();
    await waitUntil(() => deletes.length === 1 && element.shadowRoot?.querySelector('[data-delete="conv-server-01"]') === null, 'DELETE sent and row removed', { timeout: 3000 });
    expect(deletes).to.deep.equal([{ path: '/history/conv-server-01', header: '1' }]);
  });

  it('renders tabular tool.result and summary emitted on a server closing tool event', async () => {
    const spy = server({ providers: [provider] }, () => ndjson([
      { type: 'start', conversationId: 'conv-tool-res-1', turnId: 'turn-tool-res-1' },
      { type: 'tool', id: 'c1', name: 'run_query', state: 'running', input: { q: 'cities' } },
      { type: 'status', tool: 'run_query' },
      {
        type: 'tool',
        id: 'c1',
        name: 'run_query',
        state: 'done',
        input: { q: 'cities' },
        summary: '2 rows',
        result: { columns: ['city', 'score'], rows: [['Paris', 91], ['Lyon', 84]] },
        ms: 12,
      },
      { type: 'text', text: 'Here are the cities.' },
      done,
    ]));
    const element = await mount(spy, { toolLabel: name => (name === 'run_query' ? 'SQL Query' : undefined) });
    await sendAndWait(element, 'Show cities');
    await waitFor(element, '[part~="data"] caption');
    expect(element.shadowRoot?.querySelector('[part~="data"] caption')?.textContent).to.equal('SQL Query');
    expect(element.shadowRoot?.querySelector('[part~="data"]')?.textContent).to.include('Paris');
  });

  it('does not render a soft-failed host-tool candidate on 404 after tool done, and renders an accepted one on 204', async () => {
    const board = {
      id: 'board',
      type: 'board',
      children: [
        { id: 'kpis', type: 'metric-row', children: [{ id: 's1', type: 'stat', props: { label: 'Total', value: 12 } }, { id: 's2', type: 'stat', props: { label: 'Delta', value: 3 } }] },
        {
          id: 'p1',
          type: 'panel',
          props: { label: 'Trend', span: 'full' },
          children: [
            { id: 'c1', type: 'series-chart', props: { label: 'Weekly', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Total', data: [9, 12] }] } },
          ],
        },
      ],
    };
    const encoder = new TextEncoder();
    let turnCount = 0;
    const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const path = new URL(String(input), location.href).pathname.slice(BASE.length);
      if (path === '/config') {
        return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'client', providers: [provider] });
      }
      if (path === '/dashboard-result') {
        const body = JSON.parse(String(init.body)) as { callId: string };
        if (body.callId === 'sim-timeout') {
          await new Promise(resolve => setTimeout(resolve, 25));
          return new Response(null, { status: 404 });
        }
        return new Response(null, { status: 204 });
      }
      if (path === '/chat') {
        turnCount += 1;
        const callId = turnCount === 1 ? 'sim-timeout' : 'sim-ok';
        const title = turnCount === 1 ? 'Timed Out Board' : 'Accepted Host Board';
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode(
              `${JSON.stringify({ type: 'start', conversationId: 'conv-auto-01', turnId: `turn-auto-000${turnCount}` })}\n` +
              `${JSON.stringify({ type: 'tool', id: callId, name: 'simulate', state: 'running', input: {} })}\n` +
              `${JSON.stringify({ type: 'dashboard-candidate', turnId: `turn-auto-000${turnCount}`, callId, title, board, revision: 1 })}\n` +
              `${JSON.stringify({ type: 'tool', id: callId, name: 'simulate', state: 'done', input: {}, ms: 5 })}\n`,
            ));
            await new Promise(resolve => setTimeout(resolve, 80));
            controller.enqueue(encoder.encode(
              `${JSON.stringify({ type: 'text', text: turnCount === 1 ? 'Timed out.' : 'Rendered.' })}\n` +
              `${JSON.stringify(done)}\n`,
            ));
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const element = await mount(fetchFn, { catalog: liveDashboardCatalog });
    await sendAndWait(element, 'First run');
    expect(element.shadowRoot?.querySelector('lr-gen-view')).to.equal(null);
    await sendAndWait(element, 'Second run');
    await waitFor(element, 'lr-gen-view');
    expect(element.shadowRoot?.querySelector('[part~="canvas"]')?.textContent).to.include('Accepted Host Board');
  });

  it('delivers 820 KB direct /tools output whole, forwards directToolTimeoutMs from /config, and renders localized token-limit errors', async () => {
    const payload820k = 'z'.repeat(820_000);
    const spy = server(
      { providers: [provider], limits: { directToolTimeoutMs: 150_000 } },
      () => ndjson([
        { type: 'start', conversationId: 'conv-token-01', turnId: 'turn-token-01' },
        { type: 'error', code: 'token-limit' },
      ]),
      () => Response.json({ output: payload820k }),
    );

    const element = await mount(spy, { catalog: liveDashboardCatalog });
    const toolRes = await element.runTool('dump', {});
    expect(toolRes.isError).to.equal(false);
    expect(typeof toolRes.output).to.equal('string');
    expect((toolRes.output as string).length).to.equal(820_000);

    const failed = oneEvent(element, 'lr-live-error');
    await submit(element, 'Huge question');
    expect((await failed).detail.code).to.equal('token-limit');
    await elementUpdated(element);
    expect(element.shadowRoot?.textContent).to.include('This answer needed too many tokens. Try a narrower question.');
  });

  it('403 forbidden on /config, /chat and /history shows forbidden without opening sign-in, while unreadable 403 keeps sign-in', async () => {
    // 1. /config 403 {"error":"forbidden"}
    let unauthEvents = 0;
    const configErrors: string[] = [];
    const forbiddenConfigEl = await mount(
      (async () => Response.json({ error: 'forbidden' }, { status: 403 })) as typeof fetch,
    );
    forbiddenConfigEl.addEventListener('lr-live-unauthorized', () => { unauthEvents += 1; });
    forbiddenConfigEl.addEventListener('lr-live-error', event => { configErrors.push((event as CustomEvent<{ code: string }>).detail.code); });
    await waitFor(forbiddenConfigEl, '[part~="error"][data-code="forbidden"]');
    expect(unauthEvents).to.equal(0);
    expect(forbiddenConfigEl.shadowRoot?.querySelector('[part~="auth-dialog"]')).to.equal(null);
    expect(forbiddenConfigEl.shadowRoot?.querySelector('[part~="error"] p')?.textContent?.trim()).to.equal('You do not have access to this chat.');

    // 2. /chat 403 {"error":"forbidden"}
    let chatUnauth = 0;
    const chatSpy = server({ providers: [provider] }, () => Response.json({ error: 'forbidden' }, { status: 403 }));
    const forbiddenChatEl = await mount(chatSpy);
    forbiddenChatEl.addEventListener('lr-live-unauthorized', () => { chatUnauth += 1; });
    const chatErr = oneEvent(forbiddenChatEl, 'lr-live-error');
    await submit(forbiddenChatEl, 'Restricted question');
    expect((await chatErr).detail.code).to.equal('forbidden');
    await elementUpdated(forbiddenChatEl);
    expect(chatUnauth).to.equal(0);
    expect(forbiddenChatEl.shadowRoot?.querySelector('[part~="auth-dialog"]')).to.equal(null);
    expect(forbiddenChatEl.shadowRoot?.querySelector('[part~="error"][data-code="forbidden"] p')?.textContent?.trim()).to.equal('You do not have access to this chat.');

    // 3. /history 403 {"error":"forbidden"}
    const historyForbiddenFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const path = new URL(String(input), location.href).pathname.slice(BASE.length);
      if (path === '/config') return Response.json({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', history: true, providers: [provider] });
      if (path.startsWith('/history')) return Response.json({ error: 'forbidden' }, { status: 403 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const historyEl = await mount(historyForbiddenFetch);
    await waitFor(historyEl, '[data-action="history"]');
    const historyErr = oneEvent(historyEl, 'lr-live-error');
    historyEl.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    expect((await historyErr).detail.code).to.equal('forbidden');
    expect(historyEl.shadowRoot?.querySelector('[part~="auth-dialog"]')).to.equal(null);

    // 4. /config 403 with HTML body still opens the sign-in dialog.
    const html403El = await mount(
      (async () => new Response('<html>Sign in</html>', { status: 403, headers: { 'content-type': 'text/html' } })) as typeof fetch,
    );
    await waitFor(html403El, '[part~="auth-dialog"][data-open]');
    expect(html403El.shadowRoot?.querySelector('[part~="auth-dialog"]')?.hasAttribute('data-open')).to.equal(true);
  });

  it('renders successful step summary as plain text, forwards it to lr-live-tool and toolResultView, and omits it when absent', async () => {
    const seenToolEvents: LiveToolStep[] = [];
    const seenViewSteps: LiveToolStep[] = [];
    const spy = server({ providers: [provider] }, () => ndjson([
      { type: 'start', conversationId: 'conv-sum-1', turnId: 'turn-sum-1' },
      { type: 'tool', id: 'c1', name: 'run_query', state: 'running', input: { q: 'cities' } },
      {
        type: 'tool',
        id: 'c1',
        name: 'run_query',
        state: 'done',
        input: { q: 'cities' },
        summary: '<b>2 rows</b> returned',
        result: { columns: ['city'], rows: [['Paris'], ['Lyon']] },
        ms: 15,
      },
      { type: 'tool', id: 'c2', name: 'plain_step', state: 'running', input: {} },
      { type: 'tool', id: 'c2', name: 'plain_step', state: 'done', input: {}, ms: 5 },
      { type: 'tool', id: 'c3', name: 'bad_step', state: 'running', input: {} },
      { type: 'tool', id: 'c3', name: 'bad_step', state: 'error', input: {}, summary: 'secret error detail', ms: 5 },
      { type: 'text', text: 'Done.' },
      done,
    ]));
    const element = await mount(spy, { toolLabel: name => (name === 'run_query' ? 'SQL Query' : undefined) });
    element.activityAfter = 'open';
    element.toolResultView = step => {
      seenViewSteps.push(step);
      return undefined;
    };
    element.addEventListener('lr-live-tool', event => {
      seenToolEvents.push((event as CustomEvent<LiveToolStep>).detail);
    });
    await sendAndWait(element, 'Show cities');
    await waitFor(element, '[part~="steps"] li');

    expect(seenToolEvents).to.deep.equal([
      { name: 'run_query', input: { q: 'cities' }, result: { columns: ['city'], rows: [['Paris'], ['Lyon']] }, summary: '<b>2 rows</b> returned' },
      { name: 'plain_step', input: {}, result: undefined },
    ]);
    expect(seenViewSteps).to.deep.equal(seenToolEvents);
    expect('summary' in seenToolEvents[1]!).to.equal(false);

    const items = [...(element.shadowRoot?.querySelectorAll<HTMLElement>('[part~="steps"] li') ?? [])];
    expect(items.length).to.equal(3);
    const firstSummary = items[0]!.querySelector<HTMLElement>('.step-summary');
    expect(firstSummary?.textContent).to.equal('<b>2 rows</b> returned');
    expect(firstSummary?.querySelector('b')).to.equal(null, 'summary must render as plain text, never HTML');
    expect(items[1]!.querySelector('.step-summary')).to.equal(null);
    expect(items[2]!.querySelector('.step-summary')).to.equal(null);

    // Direct local runTool() with toolOutput({ output, summary }) also forwards summary.
    const localTool = defineTool({
      name: 'local_summary',
      description: 'Local summary.',
      inputSchema: { type: 'object', properties: {} },
      run: async () => toolOutput({ output: 'ok', summary: 'local ok' }),
    });
    const localEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" .catalog=${initialCatalog} .tools=${[localTool]}></lr-live-chat>`);
    await elementUpdated(localEl);
    const localStep = oneEvent(localEl, 'lr-live-tool');
    await localEl.runTool('local_summary', {});
    expect((await localStep).detail).to.deep.equal({ name: 'local_summary', input: {}, result: 'ok', summary: 'local ok' });
  });
});
