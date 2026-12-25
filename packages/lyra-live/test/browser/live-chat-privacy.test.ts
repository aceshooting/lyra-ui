/** What the reader types stays inside the element: no event that reaches the page carries key or question text. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { withClipboard } from '../../../lyra-ui/test/clipboard.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, providerFetch, serverConfig, textStream, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-privacy';
/** Fake secrets whose letters appear in no event name or option. */
const TYPED = 'zqx7vkw9';
const PASTED = 'zqpasted7';

interface Heard { type: string; typed: string; detail: string }

/** Records every event that reaches `document`, whatever its name, until `stop()`. */
function listenToThePage(): { heard: Heard[]; leaked(text: string): string[]; stop(): void } {
  const heard: Heard[] = [];
  const types = new Set<string>();
  const record = (event: Event): void => {
    const { data, key, clipboardData, dataTransfer, detail } = event as Event & { data?: unknown; key?: unknown; clipboardData?: DataTransfer | null; dataTransfer?: DataTransfer | null; detail?: unknown };
    const typed = [typeof data === 'string' ? data : '', typeof key === 'string' && key.length === 1 ? key : '', clipboardData?.getData('text/plain') ?? '', dataTransfer?.getData('text/plain') ?? ''].join('');
    const values = typeof detail === 'object' && detail !== null ? Object.values(detail) : [detail];
    heard.push({ type: event.type, typed, detail: values.filter(value => typeof value === 'string').join(' ') });
  };
  const listen = (type: string): void => {
    if (types.has(type)) return;
    types.add(type);
    document.addEventListener(type, record);
  };
  for (const name in HTMLElement.prototype) if (name.startsWith('on')) listen(name.slice(2));
  for (const type of ['beforeinput', 'compositionstart', 'compositionupdate', 'compositionend', 'focusin', 'focusout']) listen(type);
  // A scripted event is listened for under its own name before it is dispatched.
  const dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (this: EventTarget, event: Event): boolean {
    listen(event.type);
    return dispatch.call(this, event);
  };
  return {
    heard,
    leaked: text => heard.filter(event => event.typed !== '' || event.detail.includes(text)).map(event => event.type),
    stop() {
      EventTarget.prototype.dispatchEvent = dispatch;
      for (const type of types) document.removeEventListener(type, record);
    },
  };
}

/** Paste `text` into a native field, as the browser reports it. */
function paste(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', text);
  field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, composed: true, cancelable: true }));
  field.value += text;
  field.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertFromPaste', bubbles: true, composed: true }));
}

describe('lr-live-chat privacy', () => {
  before(loadDeferredParts);
  afterEach(() => createKeyStorage({ namespace: NAMESPACE }).forget('openai'));

  it('lets no key text reach the page while a key is typed, pasted and saved', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .fetch=${providerFetch([textStream('Hi.')])}></lr-live-chat>`);
    await waitFor(element, '[data-control="key"]');
    const field = element.shadowRoot!.querySelector<HTMLElement>('[data-control="key"]')!;
    await waitUntil(() => element.shadowRoot!.activeElement === field && field.shadowRoot?.querySelector('input') !== null, 'key field focused', { timeout: 5000 });
    const page = listenToThePage();
    try {
      await sendKeys({ type: TYPED });
      paste(field.shadowRoot!.querySelector('input')!, PASTED);
      await sendKeys({ press: 'Enter' });
      await waitFor(element, '[data-control="forget"]');
    } finally {
      page.stop();
    }
    expect(createKeyStorage({ namespace: NAMESPACE }).get('openai')).to.equal(TYPED + PASTED);
    expect(page.leaked('zq')).to.deep.equal([]);
    // Keys that carry no text still reach the page, so its shortcuts and dialogs keep working.
    expect(page.heard.some(event => event.type === 'keydown')).to.equal(true);
  });

  it('lets no question text reach the page while it is typed, sent and copied', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }, { id: 'model-b', label: 'Model B' }]), turns: [[{ type: 'text', text: 'zq answer' }, doneEvent(TYPED, 'zq answer')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog} .transport=${transport}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    const composer = composerOf(element);
    await elementUpdated(composer);
    await focusByKeyboard(composer);
    const page = listenToThePage();
    try {
      await sendKeys({ type: TYPED });
      // AltGr types a character; a page shortcut and a dropped file carry no text.
      const field = composer.shadowRoot!.querySelector('textarea')!;
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, altKey: true, bubbles: true, composed: true }));
      field.dispatchEvent(new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, composed: true }));
      paste(composer.shadowRoot!.querySelector('textarea')!, PASTED);
      const turn = oneEvent(element, 'lr-live-turn');
      await sendKeys({ press: 'Enter' });
      await turn;
      await elementUpdated(element);
      const copy = element.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-chat-message[message-role="user"] > lr-copy-button')!;
      await copy.updateComplete;
      await withClipboard({ async writeText() {} }, async () => {
        const copied = oneEvent(copy, 'lr-copy');
        copy.click();
        await copied;
      });
      element.shadowRoot!.querySelector('[data-control="model"]')!.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'model-b' }, bubbles: true, composed: true }));
    } finally {
      page.stop();
    }
    expect(transport.requests.map(request => request.prompt)).to.deep.equal([TYPED + PASTED]);
    expect(page.leaked('zq')).to.deep.equal([]);
    // The element's own events and the pickers' still reach the page.
    const types = new Set(page.heard.map(event => event.type));
    expect(['lr-live-prompt', 'lr-live-turn', 'lr-change', 'drop'].filter(type => !types.has(type))).to.deep.equal([]);
  });
});
