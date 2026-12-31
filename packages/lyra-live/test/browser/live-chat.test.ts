import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog, liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { LyraGenViewElement } from '@aceshooting/lyra-gen/gen-view.js';
import type { LyraGenScriptedPath, LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import { scriptedTransport, type ScriptedStepResult } from '@aceshooting/lyra-live/scripted-transport.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, memoryStore, sendAndWait, serverConfig, submit, transcript, waitFor } from './fake-transport.js';

const tree: LyraGenScriptedTree<string> = {
  start: 'start',
  steps: {
    start: { id: 'start', copy: 'Pick a topic', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
    sales: { id: 'sales', choices: [{ id: 'region', next: 'region', copy: 'By region' }, { id: 'month', next: 'month', copy: 'By month' }] },
    costs: { id: 'costs', choices: [] },
    region: { id: 'region', choices: [] },
    month: { id: 'month', choices: [] },
  },
};

function scripted() {
  return scriptedTransport({
    tree,
    catalog: initialCatalog,
    thinkMs: 0,
    step: path => ({ reply: `Here is ${path.step}.`, title: `Title ${path.step}`, view: { root: { id: 'root', type: 'text', text: `View ${path.step}` } } }),
  });
}

const chipLabels = (element: LyraLiveChatElement): string[] =>
  [...(element.shadowRoot?.querySelector('.chips')?.shadowRoot?.querySelectorAll('[part~="chip-label"]') ?? [])].map(node => node.textContent ?? '');

async function clickChip(element: LyraLiveChatElement, label: string): Promise<void> {
  const chips = element.shadowRoot?.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('.chips');
  await chips?.updateComplete;
  const button = [...(chips?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="chip"]') ?? [])].find(node => node.textContent?.includes(label));
  if (!button) throw new Error(`chip ${label} missing`);
  button.click();
}

async function mountServer(transport: ReturnType<typeof fakeTransport>, extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .history=${extra.history} .examples=${extra.examples ?? []}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

const dashboard = (text: string, revision = 1): LiveWireEvent => ({
  type: 'dashboard',
  title: `Board ${text}`,
  view: { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision, root: { id: 'root', type: 'text', text } },
} as LiveWireEvent);

describe('lr-live-chat', () => {
  before(loadDeferredParts);
  it('scripted mode renders chips and walks two steps', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${scripted()} .catalog=${initialCatalog}></lr-live-chat>`);
    await waitFor(element, '.chips');
    await waitUntil(() => chipLabels(element).length === 2);
    expect(chipLabels(element)).to.deep.equal(['Show sales', 'Show costs']);

    let turn = oneEvent(element, 'lr-live-turn');
    await clickChip(element, 'Show sales');
    await turn;
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal(['Show sales', 'Here is sales.']);
    await waitFor(element, '[data-live-view]');
    expect(element.shadowRoot?.querySelector('.canvas-title')?.textContent).to.equal('Title sales');
    await waitUntil(() => chipLabels(element).join() === 'By region,By month');

    turn = oneEvent(element, 'lr-live-turn');
    await clickChip(element, 'By month');
    await turn;
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal(['Show sales', 'Here is sales.', 'By month', 'Here is month.']);
    expect(element.shadowRoot?.querySelector('.chips') === null).to.equal(true);
    // Scripted turns report no token usage line.
    expect(element.shadowRoot?.querySelector('[part~="usage"]') === null).to.equal(true);
  });

  it('server mode 401 fires lr-live-unauthorized, keeps the prompt, and retry() resends', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'error', code: 'unauthorized' }], [{ type: 'text', text: 'Hi' }, doneEvent('Hello', 'Hi')]] });
    const element = await mountServer(transport);
    const unauthorized = oneEvent(element, 'lr-live-unauthorized');
    await submit(element, 'Hello');
    await unauthorized;
    await elementUpdated(element);
    expect(composerOf(element).value).to.equal('Hello');
    expect(element.shadowRoot?.querySelector('[part~="auth"] slot[name="auth"]') !== null).to.equal(true);
    expect(transcript(element)).to.deep.equal([]);

    const turn = oneEvent(element, 'lr-live-turn');
    element.retry();
    const detail = (await turn).detail as { usage: { input: number }; model: string };
    expect(detail.usage.input).to.equal(12);
    expect(transport.requests.map(r => r.prompt)).to.deep.equal(['Hello', 'Hello']);
    expect(transport.requests[1]?.model).to.equal('model-a');
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal(['Hello', 'Hi']);
    expect(element.shadowRoot?.querySelector('[part~="auth"]') === null).to.equal(true);
  });

  it('a configuration 401 fires lr-live-unauthorized until retry() succeeds', async () => {
    let allowed = false;
    const transport = fakeTransport({ turns: [[]] });
    transport.config = async () => {
      if (!allowed) throw Object.assign(new Error('unauthorized'), { code: 'unauthorized' });
      return serverConfig([{ id: 'model-a', label: 'Model A' }]);
    };
    const unauthorized = new Promise(resolve => document.addEventListener('lr-live-unauthorized', resolve, { once: true }));
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    await unauthorized;
    await waitFor(element, '[part~="auth"]');
    allowed = true;
    element.retry();
    await waitUntil(() => element.shadowRoot?.querySelector('[part~="auth"]') === null);
  });

  it('reset clears the transcript, the canvas and the history sent next', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'One' }, dashboard('one'), doneEvent('First', 'One')]] });
    const element = await mountServer(transport);
    await sendAndWait(element, 'First');
    await waitFor(element, '[data-live-view]');
    element.reset();
    await elementUpdated(element);
    expect(transcript(element)).to.deep.equal([]);
    expect(element.shadowRoot?.querySelector('[data-live-view]') === null).to.equal(true);
    await sendAndWait(element, 'Second');
    expect(transport.requests[1]?.history).to.deep.equal([]);
    expect(transport.requests[1]?.conversationId).to.not.equal(transport.requests[0]?.conversationId);
  });

  it('mirrors the conversation and canvas columns under dir="rtl"', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[]] });
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size:1000px"><lr-live-chat mode="server" .transport=${transport}></lr-live-chat></div>`);
    const element = wrapper.firstElementChild as LyraLiveChatElement;
    await elementUpdated(element);
    const conversation = element.shadowRoot?.querySelector('[part~="conversation"]')?.getBoundingClientRect();
    const canvas = element.shadowRoot?.querySelector('[part~="canvas"]')?.getBoundingClientRect();
    expect((conversation?.left ?? 0) > (canvas?.left ?? 0)).to.equal(true);
  });

  it('shows unregistered English strings and a .strings override reaches the DOM', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[]] });
    const element = await mountServer(transport);
    const reset = (): string => element.shadowRoot?.querySelector('[data-action="reset"]')?.getAttribute('label') ?? '';
    expect(reset()).to.equal('New conversation');
    expect(composerOf(element).getAttribute('placeholder')).to.equal('Ask for a dashboard…');
    element.strings = { liveReset: 'Nouvelle conversation' };
    await elementUpdated(element);
    expect(reset()).to.equal('Nouvelle conversation');
  });

  it('an ask action fills the composer without sending', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[dashboard('one', 3), doneEvent('First', '')]] });
    const element = await mountServer(transport);
    await sendAndWait(element, 'First');
    await waitFor(element, '[data-live-view]');
    const view = element.shadowRoot?.querySelector('[data-live-view]');
    const action = (revision: number, question: string) => new CustomEvent('lr-gen-action', { detail: { surfaceId: 'lyra-live', nodeId: 'root', revision, name: 'ask', payload: { question } } });
    view?.dispatchEvent(action(2, 'Stale question?'));
    expect(composerOf(element).value).to.equal('');
    view?.dispatchEvent(action(3, 'Why did sales drop?'));
    expect(composerOf(element).value).to.equal('Why did sales drop?');
    expect(transport.requests.length).to.equal(1);
  });

  it('runTool shows a tabular result in the live dashboard', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat></lr-live-chat>`);
    element.tools = [defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: {} }, run: async () => ({ columns: ['city', 'people'], rows: [['Byblos', 40000]] }) })];
    const result = await element.runTool('lookup', {});
    expect(result.isError).to.equal(false);
    await elementUpdated(element);
    const cells = [...(element.shadowRoot?.querySelectorAll('[part~="data"] td') ?? [])].map(cell => cell.textContent);
    expect(cells).to.deep.equal(['Byblos', '40,000']);
  });

  it('is accessible empty, populated and with the history panel open', async () => {
    const store = memoryStore([{ conversationId: 'conversation-1', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: 'Earlier question', turns: 1 }]);
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'text', text: 'Answer' }, dashboard('one'), { type: 'tool', id: 't1', name: 'lookup', state: 'done' }, doneEvent('Question', 'Answer')]] });
    const element = await mountServer(transport, { history: store, examples: ['Show sales'] });
    await expect(element).to.be.accessible();
    await sendAndWait(element, 'Question');
    await waitFor(element, '[data-live-view]');
    await expect(element).to.be.accessible();
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await waitFor(element, '[part~="history-open"]');
    await expect(element).to.be.accessible();
  });

  it('keeps the whole delete label beside a long first question', async () => {
    const entry = { createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted' as const, provider: 'fake', model: 'model-a', turns: 1 };
    const store = memoryStore([{ ...entry, conversationId: 'conversation-1', firstPrompt: 'Sales?' }, { ...entry, conversationId: 'conversation-2', firstPrompt: 'How did the sales of every region change last year, and which products explain it? '.repeat(3) }]);
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[]] });
    const element = await mountServer(transport, { history: store });
    element.strings = { liveHistoryDelete: 'Supprimer la conversation' };
    await elementUpdated(element);
    element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]')?.click();
    await waitFor(element, '[data-delete="conversation-2"]');
    const width = (id: string): number => element.shadowRoot!.querySelector(`[data-delete="${id}"]`)!.getBoundingClientRect().width;
    await waitUntil(() => width('conversation-1') > 0);
    expect(width('conversation-2')).to.be.closeTo(width('conversation-1'), 1);
  });

  it('Escape closes the history panel and returns focus to its button', async () => {
    const store = memoryStore([]);
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[]] });
    const element = await mountServer(transport, { history: store });
    const trigger = element.shadowRoot?.querySelector<HTMLElement>('[data-action="history"]');
    if (!trigger) throw new Error('history button missing');
    await focusByKeyboard(trigger);
    await sendKeys({ press: 'Enter' });
    await waitFor(element, '[part~="history"]');
    const dialog = element.shadowRoot?.querySelector<HTMLElement & { open: boolean }>('[part~="history"]');
    await waitUntil(() => dialog?.open === true);
    await waitFor(element, '.history-empty');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => dialog?.open === false);
    await waitUntil(() => element.shadowRoot?.activeElement === trigger, 'focus returns to the history button');
  });

  it('the scripted starter demo renders sales and costs dashboards with no optional peer or network calls', async () => {
    const demoUrl = new URL('../../bin/templates/scripted/demo.js', import.meta.url).href;
    const demo = await import(demoUrl) as {
      tree: LyraGenScriptedTree<string>;
      step(path: LyraGenScriptedPath): ScriptedStepResult;
    };
    const requests: string[] = [];
    const transport = scriptedTransport({ tree: demo.tree, catalog: liveDashboardCatalog, step: demo.step, thinkMs: 0 });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="scripted" .transport=${transport} .catalog=${liveDashboardCatalog} .fetch=${(async (input: RequestInfo | URL) => {
      requests.push(String(input));
      throw new Error('unexpected network request');
    }) as typeof fetch}></lr-live-chat>`);
    await waitFor(element, '.chips');
    await waitUntil(() => chipLabels(element).join() === 'Show sales,Show costs');

    async function expectDashboard(topic: 'sales' | 'costs'): Promise<void> {
      await element.updateComplete;
      await waitFor(element, '[data-live-view]');
      const view = element.liveView;
      if (!(view instanceof LyraGenViewElement)) throw new Error(`Missing ${topic} dashboard`);
      const { outcome } = await view.whenSettled();
      expect(outcome, `${topic} dashboard settlement`).to.equal('ready');
      expect(view.elementForNode(`${topic}-total`)?.localName, `${topic} dashboard total`).to.equal('lr-stat');
      const root = view.shadowRoot;
      const rendersDashboard = ['lr-stat', 'lr-lite-chart', 'lr-table', 'lr-widget']
        .every(tag => root?.querySelector(tag));
      expect(rendersDashboard, `${topic} dashboard renders stat, lite-chart, table and panel`).to.equal(true);
      expect(root?.querySelector('lr-chart')).to.equal(null);
    }

    let turn = oneEvent(element, 'lr-live-turn');
    await clickChip(element, 'Show sales');
    await turn;
    await expectDashboard('sales');

    element.shadowRoot?.querySelector<HTMLElement>('[data-action="back"]')?.click();
    await waitUntil(() => chipLabels(element).join() === 'Show sales,Show costs');

    turn = oneEvent(element, 'lr-live-turn');
    await clickChip(element, 'Show costs');
    await turn;
    await expectDashboard('costs');

    element.shadowRoot?.querySelector<HTMLElement>('[data-action="restart"]')?.click();
    await waitUntil(() => chipLabels(element).join() === 'Show sales,Show costs');
    expect(requests).to.deep.equal([]);
  });
});
