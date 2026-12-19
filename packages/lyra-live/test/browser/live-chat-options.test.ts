import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenScriptedTree } from '@aceshooting/lyra-gen/scripted-conversation.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, FAKE_KEY, fakeTransport, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, textStream, waitFor } from './fake-transport.js';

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

  it('hide-history hides the history button and never lists the store', async () => {
    const store = memoryStore();
    let listed = 0;
    const list = store.list.bind(store);
    store.list = query => { listed += 1; return list(query); };
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport} .history=${store}></lr-live-chat>`);
    await waitFor(element, '[data-action="history"]');
    element.setAttribute('hide-history', '');
    await elementUpdated(element);
    expect(element.hideHistory).to.equal(true);
    expect(shadow(element, '[data-action="history"]') === null).to.equal(true);
    element.hideHistory = false;
    await elementUpdated(element);
    expect(shadow(element, '[data-action="history"]') !== null).to.equal(true);
    expect(listed).to.equal(0);
  });

  it('sends the system prompt in browser mode', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', FAKE_KEY, false);
    const fetchSpy = providerFetch([textStream('Done.')]);
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog}
      .fetch=${fetchSpy} .system=${'Answer as the board assistant.'}></lr-live-chat>`);
    await waitUntil(() => shadow(element, '[data-control="model"]') !== null, 'models listed');
    await sendAndWait(element, 'Hi');
    const chat = fetchSpy.seen.find(request => request.url.endsWith('/chat/completions'));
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
});
