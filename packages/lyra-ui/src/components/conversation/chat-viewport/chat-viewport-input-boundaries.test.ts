import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';

const SETTLE = 60;
const scrollPart = (el: LyraChatViewport): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;

async function transcript(): Promise<LyraChatViewport> {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="height:100px">
    ${Array.from({ length: 8 }, (_, index) => html`<div style="height:80px">Message ${index}</div>`)}
  </lr-chat-viewport>`);
  await nextFrame();
  await nextFrame();
  return el;
}

describe('lr-chat-viewport input boundaries', () => {
  it('answers scroll requests made before its first render without scrolling', async () => {
    const el = document.createElement('lr-chat-viewport') as LyraChatViewport;
    el.unreadStartIndex = 0;
    document.body.append(el);
    try {
      expect(el.scrollToUnread()).to.equal(false);
      expect(() => el.scrollToBottom()).to.not.throw();
      await el.updateComplete;
      expect(el.follow).to.equal(true);
    } finally {
      el.remove();
    }
  });

  for (const [name, gutter] of [['inside the transcript', 16], ['with overlay scrollbars', 0]] as const) {
    it(`keeps following when a press ${name} precedes a scroll`, async () => {
      const el = await transcript();
      const scroll = scrollPart(el);
      const rect = scroll.getBoundingClientRect();
      Object.defineProperty(scroll, 'offsetWidth', { configurable: true, value: rect.width });
      Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: rect.width - gutter });
      const changes: boolean[] = [];
      el.addEventListener('lr-follow-change', event => changes.push(event.detail.following));
      try {
        scroll.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, composed: true, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + 5,
        }));
        window.dispatchEvent(new PointerEvent('pointerup'));
        await nextFrame();
        await nextFrame();
        expect(changes).to.deep.equal([]);
      } finally {
        Reflect.deleteProperty(scroll, 'offsetWidth');
        Reflect.deleteProperty(scroll, 'clientWidth');
      }
    });
  }

  it('releases follow once for a scrollbar drag pressed twice, and survives being moved at once', async () => {
    const el = await transcript();
    const parent = el.parentNode!;
    el.remove();
    parent.append(el);
    await nextFrame();
    const scroll = scrollPart(el);
    const rect = scroll.getBoundingClientRect();
    Object.defineProperty(scroll, 'offsetWidth', { configurable: true, value: rect.width });
    Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: rect.width - 16 });
    const changes: boolean[] = [];
    el.addEventListener('lr-follow-change', event => changes.push(event.detail.following));
    const press = (): boolean => scroll.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, button: 0, clientX: rect.right - 1, clientY: rect.top + 5,
    }));
    try {
      press();
      press();
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event('scroll'));
      await waitUntil(() => changes.length > 0);
      expect([el.follow, changes]).to.deep.equal([false, [false]]);
    } finally {
      window.dispatchEvent(new PointerEvent('pointerup'));
      Reflect.deleteProperty(scroll, 'offsetWidth');
      Reflect.deleteProperty(scroll, 'clientWidth');
    }
  });

  it('leaves a scroll key at the very top to the browser', async () => {
    const el = await transcript();
    const scroll = scrollPart(el);
    scroll.scrollTop = 0;
    await nextFrame();
    await nextFrame();
    const changes: boolean[] = [];
    el.addEventListener('lr-follow-change', event => changes.push(event.detail.following));
    await focusByKeyboard(scroll);
    await sendKeys({ press: 'ArrowUp' });
    await nextFrame();
    await nextFrame();
    expect(scroll.scrollTop).to.equal(0);
    expect(changes).to.deep.equal([]);
  });

  it('announces shadow content together with light content the message never renders', async () => {
    class SenderMessage extends HTMLElement {
      constructor() { super(); this.attachShadow({ mode: 'open' }).textContent = 'Ada'; }
    }
    customElements.define('chat-viewport-unslotted-message', SenderMessage);
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite"></lr-chat-viewport>`);
    const message = new SenderMessage();
    message.textContent = 'Hello there';
    el.append(message);
    await waitUntil(() => sinkTexts('polite').length > 0);
    expect(sinkTexts('polite')).to.deep.equal(['Ada Hello there']);
    const unsigned = new SenderMessage();
    unsigned.shadowRoot!.textContent = '';
    unsigned.textContent = 'No sender';
    el.append(unsigned);
    await waitUntil(() => sinkTexts('polite').includes('No sender'));
  });

  it('drops a pending settled announcement when settling is turned off', async () => {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite" live-settle=${SETTLE}></lr-chat-viewport>`);
    const row = document.createElement('div');
    row.textContent = 'Half a sentence';
    el.append(row);
    await aTimeout(0);
    el.liveSettle = null;
    // wait-reason: several settle windows prove that the dropped message is never announced
    await aTimeout(SETTLE * 5);
    expect(sinkTexts('polite')).to.deep.equal([]);
    const next = document.createElement('div');
    next.textContent = 'Complete sentence';
    el.append(next);
    await waitUntil(() => sinkTexts('polite').includes('Complete sentence'), 'append-time announcements resume');
  });
});
