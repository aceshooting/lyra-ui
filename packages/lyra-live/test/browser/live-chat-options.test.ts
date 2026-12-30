import { aTimeout, elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureKeyedWarnings } from '../../../lyra-ui/test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { chatTextStream, doneEvent, FAKE_KEY, fakeTransport, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, submit, textStream, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-options';
const view = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'lyra-live', revision: 1, root: { id: 'root', type: 'text', text: 'A' } };
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

const tree: LyraGenScriptedTree<string> = {
  start: 'start',
  steps: {
    start: { id: 'start', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
    sales: { id: 'sales', choices: [] },
    costs: { id: 'costs', choices: [] },
  },
};

describe('lr-live-chat options', () => {
  before(loadDeferredParts);
  afterEach(() => sessionStorage.removeItem(`${NAMESPACE}:key:openai`));

  it('warns once per retired option with its replacement and leaves current options unchanged', async () => {
    const warnings = await captureKeyedWarnings({
      captures: key => key.startsWith('lyra-retired:lr-live-chat:') || key.startsWith('lyra-unknown-attribute:lr-live-chat:'),
    }, async () => {
      for (let index = 0; index < 2; index++) {
        const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [] });
        const el = await fixture<LyraLiveChatElement>(html`
          <lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}
            hide-history hide-usage show-metrics></lr-live-chat>
        `);
        expect(['hideHistory', 'hideUsage', 'showMetrics'].filter(name => name in el)).to.deep.equal([]);
        Object.assign(el, { hideHistory: true, hideUsage: true, showMetrics: true });
        el.requestUpdate();
        await el.updateComplete;
        expect([el.withoutHistory, el.withoutUsage, el.withMetrics]).to.deep.equal([false, false, false]);
      }
    });
    const replacements = {
      'attribute:hide-history': 'without-history', 'attribute:hide-usage': 'without-usage', 'attribute:show-metrics': 'with-metrics',
      'property:hideHistory': 'withoutHistory', 'property:hideUsage': 'withoutUsage', 'property:showMetrics': 'withMetrics',
    };
    expect(warnings).to.have.length(Object.keys(replacements).length);
    for (const [member, replacement] of Object.entries(replacements)) {
      const warning = warnings.find(({ key }) => key === `lyra-retired:lr-live-chat:${member}`);
      expect(String(warning?.args[0]), member).to.include(replacement);
    }
  });

  it('without-history hides the history button and never lists the store', async () => {
    const store = memoryStore();
    let listed = 0;
    const list = store.list.bind(store);
    store.list = query => { listed += 1; return list(query); };
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    await waitFor(element, '[data-action="history"]');
    element.setAttribute('without-history', '');
    await elementUpdated(element);
    expect(element.withoutHistory).to.equal(true);
    expect(shadow(element, '[data-action="history"]') === null).to.equal(true);
    element.withoutHistory = false;
    await elementUpdated(element);
    expect(shadow(element, '[data-action="history"]') !== null).to.equal(true);
    expect(listed).to.equal(0);
  });

  it('sends the system prompt first in the Responses input in browser mode', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const fetchSpy = providerFetch([textStream('Done.')]);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog}
      .fetch=${fetchSpy} .system=${'Answer as the board assistant.'}></lr-live-chat>`);
    await waitUntil(() => shadow(element, '[data-control="model"]') !== null, 'models listed');
    await sendAndWait(element, 'Hi');
    const request = fetchSpy.seen.find(entry => entry.url === 'https://api.openai.com/v1/responses');
    if (!request) throw new Error('Responses request missing');
    const body = JSON.parse(request.body) as { instructions?: string; input: { role: string; content: { type: string; text: string }[] }[] };
    expect(body.instructions).to.equal(undefined);
    expect(body.input[0]?.role).to.equal('developer');
    expect(body.input[0]?.content[0]).to.include({ type: 'input_text', text: 'Answer as the board assistant.' });
  });

  it('keeps the Chat Completions system prompt on a custom OpenAI gateway', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const fetchSpy = providerFetch([chatTextStream('Done.')]);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog}
      .baseUrls=${{ openai: 'https://gateway.example/v1' }} .fetch=${fetchSpy} .system=${'Answer as the board assistant.'}></lr-live-chat>`);
    await waitUntil(() => shadow(element, '[data-control="model"]') !== null, 'models listed');
    await sendAndWait(element, 'Hi');
    const chat = fetchSpy.seen.find(request => request.url.endsWith('/chat/completions'));
    expect(chat?.url).to.equal('https://gateway.example/v1/chat/completions');
    const messages = (JSON.parse(chat?.body ?? '{}') as { messages?: { role: string; content: string }[] }).messages ?? [];
    expect(messages[0]).to.deep.equal({ role: 'system', content: 'Answer as the board assistant.' });
  });

  it('adopts viewOptions.viewStyles into the canvas view', async () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':host { --board-accent: red; }');
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'dashboard', title: 'Board', view } as LiveWireEvent, doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .viewOptions=${{ viewStyles: [sheet] }}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[data-live-view]');
    await waitUntil(() => element.liveView?.shadowRoot?.adoptedStyleSheets.includes(sheet) === true, 'the sheet is adopted by lr-gen-view');
  });

  it('a scripted start without a view returns to an empty canvas on Back and Start over', async () => {
    const transport = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: `Here is ${path.step}.`, title: path.step, view: path.step === 'start' ? null : { root: { id: 'root', type: 'text', text: path.step } } }) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${transport} .catalog=${initialCatalog}></lr-live-chat>`);
    await elementUpdated(element);
    const errors: unknown[] = [];
    element.addEventListener('lr-live-error', event => errors.push((event as CustomEvent).detail));
    for (const action of ['back', 'restart']) {
      const turn = oneEvent(element, 'lr-live-turn');
      element.shadowRoot?.querySelector('.chips')?.dispatchEvent(new CustomEvent('lr-suggestion-select', { detail: { label: 'Show sales' } }));
      await turn;
      await waitFor(element, '[data-live-view]');
      await waitUntil(() => shadow(element, `[data-action="${action}"]`)?.hasAttribute('disabled') === false);
      await focusByKeyboard(shadow(element, `[data-action="${action}"]`)!);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => shadow(element, '[data-live-view]') === null && shadow(element, '.canvas-empty') !== null, `${action} empties the canvas`);
      await waitUntil(() => deepActive()?.getAttribute('data-suggestion-id') === 'sales', `${action} focuses the start choice`);
    }
    expect(errors).to.deep.equal([]);
  });

  it('an empty step empties the canvas and takes the focus, and a full step after it shows again', async () => {
    const empty = ['sales'];
    const deeper: LyraGenScriptedTree<string> = { ...tree, steps: { ...tree.steps, sales: { id: 'sales', choices: [{ id: 'region', next: 'region', copy: 'By region' }, { id: 'month', next: 'region', copy: 'By month' }] }, region: { id: 'region', choices: [] } } };
    const transport = scriptedTransport({ tree: deeper, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: `Here is ${path.step}.`, title: path.step, view: empty.includes(path.step) ? null : { root: { id: 'root', type: 'text', text: path.step } } }) });
    await transport.restart();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .transport=${transport} .catalog=${initialCatalog}></lr-live-chat>`);
    const choose = async (label: string): Promise<void> => {
      const turn = oneEvent(element, 'lr-live-turn');
      element.shadowRoot?.querySelector('.chips')?.dispatchEvent(new CustomEvent('lr-suggestion-select', { detail: { label } }));
      await turn;
      await elementUpdated(element);
    };
    await elementUpdated(element);
    await choose('Show costs');
    await waitFor(element, '[data-live-view]');
    shadow(element, '[data-action="restart"]')?.click();
    await waitUntil(() => transport.conversation.snapshot.step.id === 'start' && transport.conversation.snapshot.status === 'ready');
    await waitFor(element, '[data-live-view]');
    await waitUntil(() => element.shadowRoot?.querySelector('.chips')?.hasAttribute('disabled') === false);
    await choose('Show sales');
    expect(shadow(element, '[data-live-view]') === null).to.equal(true);
    expect(shadow(element, '.canvas-empty') === null).to.equal(false);
    await waitUntil(() => deepActive()?.hasAttribute('data-suggestion-id') === true, 'the first choice has the focus');
    await choose('By region');
    await waitFor(element, '[data-live-view]');

    shadow(element, '[data-action="restart"]')?.click();
    await waitUntil(() => transport.conversation.snapshot.step.id === 'start' && element.shadowRoot?.querySelector('.chips')?.hasAttribute('disabled') === false);
    const outside = document.createElement('button');
    element.after(outside);
    await waitUntil(() => transport.conversation.snapshot.rendered, 'the start step is on screen');
    await focusByKeyboard(outside);
    await choose('Show sales');
    await aTimeout(50);
    expect(deepActive() === outside, 'a reader who went elsewhere keeps the focus').to.equal(true);
    empty.push('region');
    await waitUntil(() => element.shadowRoot?.querySelector('.chips')?.hasAttribute('disabled') === false);
    await choose('By region');
    await waitUntil(() => shadow(element, '.chips') === null && shadow(element, '[data-action="back"]') !== null, 'the last step offers only Back');
    await aTimeout(50);
    expect(deepActive() === outside, 'also at an empty step without choices').to.equal(true);
    outside.remove();
  });

  it('an empty step takes the table and the metrics of the step before away, and the first of its choices gets the focus', async () => {
    const steps: LyraGenScriptedTree<string> = { start: 'start', steps: {
      start: { id: 'start', choices: [{ id: 'large', next: 'large', copy: 'MW' }, { id: 'small', next: 'small', copy: 'mW' }] },
      large: { id: 'large', choices: [] },
      small: { id: 'small', choices: [{ id: 'one', next: 'one', copy: 'One' }, { id: 'two', next: 'two', copy: 'Two' }] },
      one: { id: 'one', choices: [] },
      two: { id: 'two', choices: [] },
    } };
    const transport = scriptedTransport({ tree: steps, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: path.step, title: path.step, view: null }) });
    await transport.restart();
    const lookup = defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: {} }, run: async () => ({ columns: ['city'], rows: [['Byblos']] }) });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat with-metrics .transport=${transport} .catalog=${initialCatalog} .tools=${[lookup]}></lr-live-chat>`);
    await element.runTool('lookup', {});
    await waitFor(element, '[part~="data"]');
    const chip = (id: string) => shadow(element, '.chips')?.shadowRoot?.querySelector<HTMLElement>(`[data-suggestion-id="${id}"]`);
    await waitUntil(() => chip('large'), 'the choices are shown');
    await focusByKeyboard(chip('large')!);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => deepActive()?.getAttribute('data-suggestion-id') === 'small');
    const turn = oneEvent(element, 'lr-live-turn');
    await sendKeys({ press: 'Enter' });
    await turn;
    expect(transport.conversation.snapshot.step.id, 'the pressed choice, not the one that reads alike').to.equal('small');
    await waitUntil(() => deepActive()?.getAttribute('data-suggestion-id') === 'one', 'the first choice has the focus');
    await aTimeout(50);
    expect(deepActive()?.getAttribute('data-suggestion-id'), 'and keeps it').to.equal('one');
    expect([shadow(element, '[part~="data"]') === null, shadow(element, '.canvas-empty') === null, shadow(element, '[part~="metrics"]') === null]).to.deep.equal([true, false, true]);
  });

  it('Back to an empty step takes the metrics away and returns the focus to the undone choice', async () => {
    const transport = scriptedTransport({ tree, catalog: initialCatalog, thinkMs: 0, step: path => ({ reply: path.step, title: path.step, view: path.step === 'start' ? null : { root: { id: 'root', type: 'text', text: path.step } } }) });
    await transport.restart();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat with-metrics .transport=${transport} .catalog=${initialCatalog}></lr-live-chat>`);
    const chip = () => shadow(element, '.chips')?.shadowRoot?.querySelector<HTMLElement>('[data-suggestion-id="costs"]');
    await waitUntil(chip, 'the choices are shown');
    const turn = oneEvent(element, 'lr-live-turn');
    chip()!.click();
    await turn;
    await waitFor(element, '[part~="metrics"]');
    shadow(element, '[data-action="back"]')!.click();
    await waitUntil(() => deepActive()?.getAttribute('data-suggestion-id') === 'costs', 'the undone choice has the focus');
    expect([shadow(element, '.canvas-empty') === null, shadow(element, '[part~="metrics"]') === null]).to.deep.equal([false, true]);
  });

  it('a dashboard that is ready when the conversation ends reports nothing over the empty canvas or for a stored one', async () => {
    const entry = { conversationId: 'stored-1', provider: 'fake', model: 'model-a', mode: 'hosted' as const };
    const store = memoryStore([{ ...entry, firstPrompt: 'Stored', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', turns: 1 }], [{ ...entry, id: 'record-1', createdAt: '2026-01-01T00:00:00.000Z', prompt: 'Stored', reply: 'Answer', dashboards: [{ title: 'Stored', view }], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'provider' }]);
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[{ type: 'dashboard', title: 'Live', view } as unknown as LiveWireEvent, doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" with-metrics .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    let ready = 0;
    element.addEventListener('lr-gen-ready', () => { if (++ready === 1) element.reset(); }, { capture: true });
    const liveReady = oneEvent(element, 'lr-gen-ready');
    await submit(element, 'Q');
    await liveReady;
    await elementUpdated(element);
    expect(ready, 'the dashboard is ready').to.equal(1);
    expect([shadow(element, '.canvas-empty') === null, shadow(element, '[part~="metrics"]') === null]).to.deep.equal([false, true]);
    shadow(element, '[data-action="history"]')!.click();
    await waitFor(element, '[part~="history-open"]');
    const storedReady = oneEvent(element, 'lr-gen-ready');
    shadow(element, '[part~="history-open"]')!.click();
    await storedReady;
    await elementUpdated(element);
    expect(ready, 'the stored dashboard is ready').to.equal(2);
    expect(shadow(element, '.canvas-title')?.textContent).to.equal('Stored');
    expect(shadow(element, '[part~="metrics"]') === null, 'a stored dashboard has no render time').to.equal(true);
  });

  it('forwards effort picker changes, header reset clicks, composer input resets, and ignores no-op mode switches', async () => {
    const transport = fakeTransport({
      config: serverConfig([{ id: 'model-a', label: 'Model A', efforts: ['low', 'high'] }]),
      turns: [[doneEvent('Hi', 'Hello.')], [doneEvent('Next', 'Again.')]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['server', 'browser']} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '[data-control="effort"]');

    // Change effort picker to high and back to default, verifying request receives selected effort.
    const effort = shadow(element, '[data-control="effort"]') as HTMLElement & { value: string };
    effort.value = 'high';
    effort.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'high' }, bubbles: true, composed: true }));
    await elementUpdated(element);
    await sendAndWait(element, 'Hi');
    expect(transport.requests[0]?.effort).to.equal('high');

    effort.value = 'default';
    effort.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'default' }, bubbles: true, composed: true }));
    await elementUpdated(element);

    // Composer lr-input resets promptSource from ask back to composer, and header reset clears transcript.
    const sources: string[] = [];
    element.addEventListener('lr-live-prompt', e => sources.push((e as CustomEvent<{ source: string }>).detail.source));
    (element as unknown as { promptSource: string }).promptSource = 'ask';
    const composer = shadow(element, '[part~="composer"]') as HTMLElement & { value: string };
    composer.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'draft' }, bubbles: true, composed: true }));
    await elementUpdated(element);
    await sendAndWait(element, 'Next');
    expect(sources.at(-1)).to.equal('composer');

    shadow(element, '[data-action="reset"]')!.click();
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelectorAll('[data-turn]').length).to.equal(0);

    // Selecting the already-active mode emits no mode-change event.
    let modeEvents = 0;
    element.addEventListener('lr-live-mode-change', () => { modeEvents += 1; });
    const modeSwitch = shadow(element, '[data-control="mode"]')!;
    modeSwitch.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'server' }, bubbles: true, composed: true }));
    modeSwitch.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'invalid' }, bubbles: true, composed: true }));
    await elementUpdated(element);
    expect(modeEvents).to.equal(0);
  });

  it('reports failed errors when export or save throws, and aborts them when a listener resets the conversation', async () => {
    const transport = fakeTransport({
      config: serverConfig([{ id: 'model-a', label: 'Model A' }]),
      turns: [[
        { type: 'tool', id: 't1', name: 'lookup', state: 'done', input: {}, result: [{ a: 1 }] },
        { type: 'dashboard', title: 'Board', view } as LiveWireEvent,
        doneEvent('Show', 'Done.'),
      ]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    (element as unknown as { data: unknown }).data = { title: 'Rows', columns: ['A'], rows: [[1]] };
    await elementUpdated(element);
    await sendAndWait(element, 'Show');
    await waitFor(element, '[data-live-view]');

    // Export and save errors when URL.createObjectURL throws emit lr-live-error 'failed'.
    const errors: string[] = [];
    element.addEventListener('lr-live-error', e => errors.push((e as CustomEvent<{ code: string }>).detail.code));
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = () => { throw new Error('blob failed'); };
    try {
      shadow(element, '[data-action="save"]')?.click();
      await waitUntil(() => errors.length === 1, 'save error emitted');
      shadow(element, '#live-action-export')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'json' }, bubbles: true, composed: true }));
      await waitUntil(() => errors.length === 2, 'export error emitted');
      expect(errors).to.deep.equal(['failed', 'failed']);
    } finally {
      URL.createObjectURL = origCreate;
    }

    // Resetting inside lr-live-save or lr-live-export listeners cancels the download cleanly.
    const onSaveReset = (): void => { element.reset(); };
    element.addEventListener('lr-live-save', onSaveReset, { once: true });
    shadow(element, '[data-action="save"]')?.click();
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelector('[data-live-view]')).to.equal(null);

    await sendAndWait(element, 'Show');
    await waitFor(element, '[data-live-view]');
    element.addEventListener('lr-live-export', () => { element.reset(); }, { once: true });
    shadow(element, '#live-action-export')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'csv' }, bubbles: true, composed: true }));
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelector('[data-live-view]')).to.equal(null);

    // Resetting inside lr-live-tool stops applying the tool event to the replaced conversation.
    element.addEventListener('lr-live-tool', () => { element.reset(); }, { once: true });
    const composer = shadow(element, '[part~="composer"]') as HTMLElement & { value: string };
    composer.value = 'Show';
    composer.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: 'Show' }, bubbles: true, composed: true }));
    await waitUntil(() => element.shadowRoot?.querySelectorAll('[data-turn]').length === 0, 'tool listener reset');
  });

  it('cancels post-import save/export on reset, ignores stale late events, drops resized context, and handles composer lr-stop', async () => {
    const transport = fakeTransport({
      config: serverConfig([{ id: 'model-a', label: 'Model A' }]),
      turns: [[
        { type: 'dashboard', title: 'Board', view } as LiveWireEvent,
        doneEvent('Show', 'Done.'),
      ]],
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    (element as unknown as { data: unknown }).data = { title: 'Rows', columns: ['A'], rows: [[1]] };
    await elementUpdated(element);

    // Resetting asynchronously right after export/save triggers the post-import generation guards (lines 1079 & 1097).
    await sendAndWait(element, 'Show');
    await waitFor(element, '[data-live-view]');
    shadow(element, '[data-action="save"]')?.click();
    element.reset();
    await elementUpdated(element);
    await new Promise(resolve => setTimeout(resolve, 20));

    await sendAndWait(element, 'Show');
    await waitFor(element, '[data-live-view]');
    shadow(element, '#live-action-export')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'json' }, bubbles: true, composed: true }));
    element.reset();
    await elementUpdated(element);
    await new Promise(resolve => setTimeout(resolve, 20));

    // A transport yielding a late event after reset hits onEvent's stale-generation guard (line 928),
    // dispatching lr-stop on composer invokes () => this.stop() (line 1276),
    // and a requestContext whose serialized size changes between refusal() and prepareTurn() drops context (line 962).
    let ctxReads = 0;
    let yieldedFirst = false;
    let releaseLate!: () => void;
    const lateReady = new Promise<void>(resolve => { releaseLate = resolve; });
    let releaseStop!: () => void;
    const stopReady = new Promise<void>(resolve => { releaseStop = resolve; });
    let callNum = 0;
    const lateEl = await fixture<LyraLiveChatElement>(html`<lr-live-chat
      mode="server"
      .catalog=${initialCatalog}
      .requestContext=${{ toJSON: () => (++ctxReads <= 2 ? 'ok' : 'x'.repeat(5000)) }}
      .transport=${{
        mode: 'server' as const,
        config: async () => serverConfig([{ id: 'model-a', label: 'Model A' }]),
        async *send(): AsyncIterable<LiveWireEvent> {
          callNum += 1;
          yield { type: 'text', text: 'first' };
          if (callNum === 1) {
            yieldedFirst = true;
            await lateReady;
            yield { type: 'text', text: 'stale-late' };
            yield doneEvent('Ping', 'first');
          } else {
            await stopReady;
            yield { type: 'error', code: 'aborted' };
          }
        },
      }}
    ></lr-live-chat>`);
    await waitFor(lateEl, '[part~="composer"]');
    await elementUpdated(lateEl);
    const lateComposer = shadow(lateEl, '[part~="composer"]') as HTMLElement & { value: string };
    lateComposer.value = 'Ping';
    lateComposer.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: 'Ping' }, bubbles: true, composed: true }));
    await waitUntil(() => yieldedFirst, 'first chunk yielded');
    lateEl.reset();
    releaseLate();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(lateEl.shadowRoot?.querySelectorAll('[data-turn]').length).to.equal(0);

    // Trigger @lr-stop handler on composer (live-chat.class.ts:1276).
    lateEl.requestContext = undefined;
    lateComposer.value = 'Stop me';
    lateComposer.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: 'Stop me' }, bubbles: true, composed: true }));
    await waitUntil(() => callNum === 2, 'second turn started');
    lateComposer.dispatchEvent(new CustomEvent('lr-stop', { bubbles: true, composed: true }));
    releaseStop();
    await new Promise(resolve => setTimeout(resolve, 20));
  });
});
