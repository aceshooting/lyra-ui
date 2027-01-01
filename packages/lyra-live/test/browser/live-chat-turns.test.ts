/** The life of a turn: one per question from the moment it is sent, how it is cancelled, retried and finished. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LiveErrorCode, LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, gate, loadDeferredParts, sendAndWait, serverConfig, settle, submit, transcript, waitFor } from './fake-transport.js';

const MODELS = [{ id: 'model-a', label: 'Model A' }];
const answer = [{ type: 'text' as const, text: 'Answer' }, doneEvent('Q', 'Answer')];
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

async function mount(transport: ReturnType<typeof fakeTransport>, examples: string[] = []): Promise<LyraLiveChatElement> {
  const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .modes=${['scripted', 'server']} .examples=${examples} .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
  await elementUpdated(element);
  return element;
}

/** An element whose configuration answers only once `open()` is called. */
async function mountWaiting(): Promise<{ element: LyraLiveChatElement; transport: ReturnType<typeof fakeTransport>; open(): void }> {
  const { opened, open } = gate();
  const transport = fakeTransport({ turns: [answer] });
  transport.config = async () => {
    await opened;
    return serverConfig(MODELS);
  };
  return { element: await mount(transport), transport, open };
}

async function clickExample(element: LyraLiveChatElement): Promise<void> {
  const chips = shadow(element, '.chips') as (HTMLElement & { updateComplete: Promise<unknown> }) | null;
  await chips?.updateComplete;
  chips?.shadowRoot?.querySelector<HTMLElement>('[part~="chip"]')?.click();
}

describe('lr-live-chat turns', () => {
  before(loadDeferredParts);

  it('sends a question once, however often it is submitted while the configuration loads', async () => {
    const { element, transport, open } = await mountWaiting();
    await submit(element, 'Q');
    await elementUpdated(element);
    expect(composerOf(element).status).to.equal('streaming');
    expect(transcript(element)).to.deep.equal(['Q']);
    await submit(element, 'Q');
    const turn = oneEvent(element, 'lr-live-turn');
    open();
    await turn;
    await settle();
    expect(transport.requests.length).to.equal(1);
    expect(transcript(element)).to.deep.equal(['Q', 'Answer']);
  });

  const leave: Record<string, (element: LyraLiveChatElement) => void> = {
    'New conversation': element => element.reset(),
    'a mode switch': element => void shadow(element, '[data-control="mode"]')?.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'scripted' } })),
    'removing the element': element => element.remove(),
  };
  for (const [name, act] of Object.entries(leave)) {
    it(`${name} cancels a question that waits for the configuration`, async () => {
      const { element, transport, open } = await mountWaiting();
      await submit(element, 'Q');
      await settle(2);
      act(element);
      const codes: string[] = [];
      element.addEventListener('lr-live-error', event => codes.push((event as CustomEvent<{ code: string }>).detail.code));
      open();
      await settle();
      expect(transport.requests.length).to.equal(0);
      expect(codes.filter(code => code !== 'aborted')).to.deep.equal([]);
      expect(composerOf(element).status).to.equal('idle');
      expect(transcript(element)).to.deep.equal([]);
    });
  }

  it('Stop ends a question that waits for the configuration and returns it to the composer', async () => {
    const { element, transport, open } = await mountWaiting();
    await submit(element, 'Q');
    await settle(2);
    const error = oneEvent(element, 'lr-live-error');
    element.stop();
    expect((await error).detail.code).to.equal('aborted');
    await elementUpdated(element);
    expect([composerOf(element).status, composerOf(element).value]).to.deep.equal(['idle', 'Q']);
    open();
    await settle();
    expect(transport.requests.length).to.equal(0);
    await sendAndWait(element, 'Q');
    expect(transport.requests.length).to.equal(1);
  });

  it('keeps a stopped question editable when the chat is immediately reattached', async () => {
    const waiting = gate();
    const transport = fakeTransport({
      config: serverConfig(MODELS), turns: [answer],
      before: request => request.prompt === 'Follow up' ? waiting.opened : undefined,
    });
    const element = await mount(transport);
    await sendAndWait(element, 'Q');
    await submit(element, 'Follow up');
    await waitUntil(() => transport.requests.length === 2, 'the second request is in flight');
    const parent = element.parentNode!;
    element.stop();
    element.remove();
    parent.appendChild(element);
    waiting.open();
    await elementUpdated(element);
    await settle();
    expect(transcript(element)).to.deep.equal(['Q', 'Answer']);
    expect(composerOf(element).value).to.equal('Follow up');
    await sendAndWait(element, 'Edited follow up');
    expect(transport.requests.map(request => request.prompt)).to.deep.equal(['Q', 'Follow up', 'Edited follow up']);
    expect(transport.requests[2]?.history).to.deep.equal(transport.requests[1]?.history);
  });

  it('finishes the turn on done while the answer is still being stored', async () => {
    const stored = gate();
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [] });
    transport.send = async function* () {
      yield* answer;
      await stored.opened;
      yield { type: 'status', tool: 'history-failed' };
    };
    const element = await mount(transport);
    await submit(element, 'Q');
    await waitUntil(() => transcript(element).length === 2 && composerOf(element).status === 'idle', 'the turn ends with its answer', { timeout: 2000 });
    element.stop();
    await settle(2);
    expect(transcript(element)).to.deep.equal(['Q', 'Answer']);
    expect(shadow(element, '[part~="error"]') === null).to.equal(true);
    stored.open();
    await waitFor(element, '[data-notice="not-saved"]');
  });

  it('says nothing about an answer that was not stored once its conversation is gone', async () => {
    const stored = gate();
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [] });
    transport.send = async function* () {
      yield* answer;
      await stored.opened;
      yield { type: 'status', tool: 'history-failed' };
    };
    const element = await mount(transport);
    await submit(element, 'Q');
    await waitUntil(() => transcript(element).length === 2 && composerOf(element).status === 'idle', 'the turn ends with its answer', { timeout: 2000 });
    element.reset();
    stored.open();
    await settle();
    expect(shadow(element, '[data-notice="not-saved"]') === null).to.equal(true);
  });

  it('offers a new conversation instead of Try again when the conversation is full', async () => {
    for (const code of ['conversation-full', 'context-full', 'too-large'] satisfies LiveErrorCode[]) {
      const transport = fakeTransport({ config: serverConfig(MODELS), turns: [answer, [{ type: 'error', code }], answer] });
      const element = await mount(transport);
      await sendAndWait(element, 'First');
      await submit(element, 'One more');
      await waitFor(element, `[part~="error"][data-code="${code}"]`);
      expect(shadow(element, '[data-action="retry"]') === null).to.equal(true);
      const fresh = shadow(element, '[part~="error"] lr-button');
      expect(fresh?.textContent?.trim()).to.equal('New conversation');
      fresh?.click();
      await elementUpdated(element);
      expect(transcript(element)).to.deep.equal([]);
      expect(shadow(element, '[part~="error"]') === null).to.equal(true);
      // The question that did not fit stays ready to send.
      expect(composerOf(element).value).to.equal('One more');
      await sendAndWait(element, 'One more');
      expect(transport.requests[2]?.history).to.deep.equal([]);
    }
  });

  it('marks a reply cut at the output limit, and offers Try again when nothing usable was left of it', async () => {
    const cut = { ...doneEvent('Q', 'Answer'), stopReason: 'max-tokens' } as LiveWireEvent;
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'text', text: 'Answer' }, cut], [{ type: 'error', code: 'too-long' }], answer] });
    const element = await mount(transport);
    await sendAndWait(element, 'Q');
    const note = 'The reply reached its length limit.';
    expect([...element.shadowRoot?.querySelectorAll('[data-cut]') ?? []].map(found => found.textContent)).to.deep.equal([note]);
    await submit(element, 'Q');
    await waitFor(element, '[part~="error"][data-code="too-long"]');
    expect(shadow(element, '[part~="error"] p')?.textContent).to.equal(note);
    const turn = oneEvent(element, 'lr-live-turn');
    shadow(element, '[data-action="retry"]')?.click();
    await turn;
    await elementUpdated(element);
    expect(element.shadowRoot?.querySelectorAll('[data-cut]').length).to.equal(1);
  });

  it('Try again sends the question as the reader edited it', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'error', code: 'provider-unavailable' }], answer] });
    const element = await mount(transport);
    await submit(element, 'Sales in 2025?');
    await waitFor(element, '[data-action="retry"]');
    composerOf(element).value = 'Sales in 2026?';
    const turn = oneEvent(element, 'lr-live-turn');
    shadow(element, '[data-action="retry"]')?.click();
    await turn;
    expect(transport.requests.map(request => request.prompt)).to.deep.equal(['Sales in 2025?', 'Sales in 2026?']);
    expect(composerOf(element).value).to.equal('');
  });

  it('Try again dismisses a cleared question and focuses the composer for a new one', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'error', code: 'network' }], answer] });
    const element = await mount(transport);
    await submit(element, 'Original question');
    await waitFor(element, '[data-action="retry"]');
    expect(composerOf(element).value).to.equal('Original question');
    composerOf(element).value = '';
    shadow(element, '[data-action="retry"]')?.click();
    await settle();
    expect(transport.requests.map(request => request.prompt)).to.deep.equal(['Original question']);
    expect(transcript(element)).to.deep.equal([]);
    expect(shadow(element, '[part~="error"]') === null).to.equal(true);
    expect(element.shadowRoot?.activeElement === composerOf(element)).to.equal(true);
    await sendKeys({ type: 'New question' });
    element.retry();
    await settle();
    expect(transport.requests.length).to.equal(1);
    const turn = oneEvent(element, 'lr-live-turn');
    await sendKeys({ press: 'Enter' });
    await turn;
    expect(transport.requests.map(request => request.prompt)).to.deep.equal(['Original question', 'New question']);
  });

  it('an example question leaves a half-typed one alone, also when it fails and is sent again', async () => {
    const transport = fakeTransport({ config: serverConfig(MODELS), turns: [[{ type: 'error', code: 'provider-unavailable' }], answer] });
    const element = await mount(transport, ['Weather in Paris?']);
    await waitFor(element, '.chips');
    composerOf(element).value = 'Half a ques';
    await clickExample(element);
    await waitFor(element, '[data-action="retry"]');
    expect(composerOf(element).value).to.equal('Half a ques');
    composerOf(element).value = 'Edited draft';
    const turn = oneEvent(element, 'lr-live-turn');
    shadow(element, '[data-action="retry"]')?.click();
    await turn;
    expect(transport.requests.map(request => request.prompt)).to.deep.equal(['Weather in Paris?', 'Weather in Paris?']);
    expect(composerOf(element).value).to.equal('Edited draft');
  });
});
