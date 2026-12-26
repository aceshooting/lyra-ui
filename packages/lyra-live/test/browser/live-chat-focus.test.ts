/** Where keyboard focus goes when the control that holds it disappears, and what a screen reader hears of a reply. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../lyra-ui/test/announcements.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../lyra-ui/test/wtr-mouse.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { HistorySummary } from '@aceshooting/lyra-live/history.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, loadDeferredParts, memoryStore, providerFetch, sendAndWait, serverConfig, submit, textStream, toolStream, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-focus';
const MODELS = [{ id: 'model-a', label: 'Model A' }];
const answer: LiveWireEvent[] = [{ type: 'text', text: 'Revenue grew.' }, doneEvent('Q', 'Revenue grew.')];
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
/** What holds focus in the element: the control's `data-control`, `data-action`, `data-delete` or part. */
function focused(element: LyraLiveChatElement): string {
  const active = element.shadowRoot?.activeElement;
  return active ? active.getAttribute('data-control') ?? active.getAttribute('data-action') ?? active.getAttribute('data-delete') ?? active.getAttribute('part') ?? active.localName : 'none';
}
const focusGoesTo = (element: LyraLiveChatElement, name: string): Promise<void> => waitUntil(() => focused(element) === name, `focus goes to ${name}`, { timeout: 3000 });

/** Focus a control with the keyboard and press Enter on it. */
async function press(control: HTMLElement | null | undefined): Promise<void> {
  if (!control) throw new Error('control missing');
  await customElements.whenDefined('lr-button');
  await focusByKeyboard(control);
  await sendKeys({ press: 'Enter' });
}

async function mountServer(turns: LiveWireEvent[][], extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config: serverConfig(MODELS), turns })} .examples=${extra.examples ?? []} .history=${extra.history}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

/** Browser mode without a key, so the Settings dialog opens on the key field. */
async function mountBrowser(rememberKey = false): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" ?remember-key=${rememberKey} storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${providerFetch([textStream('Hi.')])}></lr-live-chat>`);
  await waitFor(element, '[data-control="key"]');
  return element;
}

async function exampleChip(element: LyraLiveChatElement): Promise<HTMLElement> {
  await waitFor(element, '.chips');
  await waitUntil(() => shadow(element, '.chips')?.shadowRoot?.querySelector('[part~="chip"]') !== null, 'chip rendered');
  return shadow(element, '.chips')!.shadowRoot!.querySelector<HTMLElement>('[part~="chip"]')!;
}

describe('lr-live-chat focus', () => {
  before(loadDeferredParts);
  afterEach(async () => {
    createKeyStorage({ namespace: NAMESPACE }).forget('openai');
    await resetMouse();
  });

  it('moves to the composer after an example question sent with the keyboard', async () => {
    const element = await mountServer([answer], { examples: ['Revenue this year?'] });
    const turn = oneEvent(element, 'lr-live-turn');
    await press(await exampleChip(element));
    await turn;
    await focusGoesTo(element, 'composer');
  });

  it('stays out of the composer after an example question sent with a pointer, so no on-screen keyboard opens', async () => {
    const element = await mountServer([answer], { examples: ['Revenue this year?'] });
    const box = (await exampleChip(element)).getBoundingClientRect();
    const turn = oneEvent(element, 'lr-live-turn');
    await sendMouse({ type: 'click', position: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)] });
    await turn;
    await elementUpdated(element);
    expect(focused(element)).to.equal('none');
  });

  it('moves to the composer after Try again', async () => {
    const element = await mountServer([[{ type: 'error', code: 'provider-unavailable' }], answer]);
    await submit(element, 'Q');
    await waitFor(element, '[data-action="retry"]');
    const turn = oneEvent(element, 'lr-live-turn');
    await press(shadow(element, '[data-action="retry"]'));
    await turn;
    await focusGoesTo(element, 'composer');
  });

  it('moves between the key field and Forget key as each replaces the other', async () => {
    const element = await mountBrowser();
    await focusGoesTo(element, 'key');
    await sendKeys({ type: 'test-key-not-real' });
    await sendKeys({ press: 'Enter' });
    await waitFor(element, '[data-control="forget"]');
    await focusGoesTo(element, 'forget');
    expect(createKeyStorage({ namespace: NAMESPACE }).get('openai')).to.equal('test-key-not-real');
    await sendKeys({ press: 'Enter' });
    await waitFor(element, '[data-control="key"]');
    await focusGoesTo(element, 'key');
  });

  it('moves to Forget key when leaving the key field saves the key and removes the next control', async () => {
    const element = await mountBrowser();
    await focusGoesTo(element, 'key');
    await sendKeys({ type: 'test-key-not-real' });
    await sendKeys({ press: 'Tab' });
    await focusGoesTo(element, 'forget');
  });

  it('leaves focus where the reader put it when leaving the key field saves the key', async () => {
    const element = await mountBrowser(true);
    await focusGoesTo(element, 'key');
    await sendKeys({ type: 'test-key-not-real' });
    shadow(element, '[data-control="remember"]')!.focus();
    await waitFor(element, '[data-control="forget"]');
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(focused(element)).to.equal('remember');
  });

  it('moves to the next stored conversation after a delete, and to the filter after the last one', async () => {
    let items: HistorySummary[] = ['one', 'two', 'three'].map(id => ({ conversationId: id, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:05:00Z', mode: 'hosted', provider: 'fake', model: 'model-a', firstPrompt: id, turns: 1 }));
    const store = memoryStore();
    store.list = async () => items;
    store.delete = async id => { items = items.filter(item => item.conversationId !== id); };
    const element = await mountServer([answer], { history: store });
    shadow(element, '[data-action="history"]')?.click();
    const confirmed = async (id: string): Promise<void> => {
      await waitFor(element, `[data-delete="${id}"]`);
      await press(shadow(element, `[data-delete="${id}"]`));
      await waitUntil(() => document.querySelector('[data-lr-confirm-action="confirm"]') !== null, 'confirmation shown', { timeout: 3000 });
      document.querySelector<HTMLElement>('[data-lr-confirm-action="confirm"]')!.click();
      await waitUntil(() => shadow(element, `[data-delete="${id}"]`) === null && document.querySelector('[data-lr-confirm-action]') === null, `${id} deleted`, { timeout: 3000 });
    };
    await confirmed('one');
    await focusGoesTo(element, 'two');
    await confirmed('three');
    await focusGoesTo(element, 'two');
    await confirmed('two');
    await focusGoesTo(element, 'history-filter');
  });

  it('returns from a reopened sign-in dialog to Sign in, and to the composer once signed in', async () => {
    let allowed = false;
    const transport = fakeTransport({ turns: [answer] });
    transport.config = async () => {
      if (!allowed) throw Object.assign(new Error('unauthorized'), { code: 'unauthorized' });
      return serverConfig(MODELS);
    };
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .transport=${transport}></lr-live-chat>`);
    const dialogIs = (open: boolean): Promise<void> => waitUntil(() => (shadow(element, '[part~="auth-dialog"]') as (HTMLElement & { open: boolean }) | null)?.open === open, `dialog ${open ? 'open' : 'closed'}`, { timeout: 3000 });
    await dialogIs(true);
    await sendKeys({ press: 'Escape' });
    await focusGoesTo(element, 'sign-in');
    await sendKeys({ press: 'Enter' });
    await dialogIs(true);
    await sendKeys({ press: 'Escape' });
    await focusGoesTo(element, 'sign-in');
    await sendKeys({ press: 'Enter' });
    await dialogIs(true);
    allowed = true;
    element.retry();
    await dialogIs(false);
    await focusGoesTo(element, 'composer');
  });

  it('rescues keyboard focus to the composer when approving or denying a tool call unmounts the approval bar', async () => {
    createKeyStorage({ namespace: NAMESPACE }).set('openai', 'test-key-not-real', false);
    const danger = defineTool({
      name: 'publish_report',
      description: 'Publish.',
      inputSchema: { type: 'object', properties: {} },
      requiresApproval: true,
      run: async () => 'ok',
    });
    const element = await fixture<LyraLiveChatElement>(html`
      <lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[danger]}
        .fetch=${providerFetch([toolStream('publish_report', {}), textStream('Approved.'), toolStream('publish_report', {}), textStream('Denied.')])}></lr-live-chat>
    `);
    await waitFor(element, '[data-control="model"]');

    const first = oneEvent(element, 'lr-live-turn');
    await submit(element, 'First');
    await waitFor(element, '[data-action="approve-tool"]');
    await press(shadow(element, '[data-action="approve-tool"]'));
    await first;
    await focusGoesTo(element, 'composer');

    const second = oneEvent(element, 'lr-live-turn');
    await submit(element, 'Second');
    await waitFor(element, '[data-action="deny-tool"]');
    await press(shadow(element, '[data-action="deny-tool"]'));
    await second;
    await focusGoesTo(element, 'composer');
  });
});

describe('lr-live-chat reply announcements', () => {
  before(loadDeferredParts);

  it('says the finished reply, not only that it is complete', async () => {
    const element = await mountServer([[{ type: 'text', text: 'Revenue ' }, { type: 'text', text: 'grew.' }, doneEvent('Q', 'Revenue grew.')]]);
    await sendAndWait(element, 'Q');
    await waitUntil(() => sinkTexts().includes('Revenue grew.'), 'the reply is announced');
    expect(sinkTexts().filter(text => /complete/iu.test(text))).to.deep.equal([]);
  });

  it('shortens a long reply at a word', async () => {
    const long = 'word '.repeat(600);
    const element = await mountServer([[{ type: 'text', text: long }, doneEvent('Q', long)]]);
    await sendAndWait(element, 'Q');
    await waitUntil(() => sinkTexts().some(text => text.startsWith('word word')), 'the reply is announced');
    const said = sinkTexts().find(text => text.startsWith('word word')) ?? '';
    expect(said.length <= 1001).to.equal(true);
    expect(said.endsWith('word…')).to.equal(true);
  });
});
