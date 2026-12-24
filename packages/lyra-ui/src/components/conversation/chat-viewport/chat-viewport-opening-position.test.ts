import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chat-message.js';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import { twoFrames } from '../../../../test/frames.js';

function message(text: string): HTMLElement {
  const el = document.createElement('lr-chat-message');
  el.textContent = text;
  return el;
}

const messages = (count: number, prefix = 'Message') => Array.from({ length: count }, (_, i) => message(`${prefix} ${i}`));

const scrollOf = (el: LyraChatViewport) => el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
const distanceFromEnd = (scroll: HTMLElement) => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
const offsetIn = (scroll: HTMLElement, child: Element) =>
  child.getBoundingClientRect().top - scroll.getBoundingClientRect().top;

async function frames(): Promise<void> {
  for (let i = 0; i < 4; i++) await twoFrames();
}

/** Builds the whole transcript before it enters the document. */
async function mountFilled(count: number, setup: (el: LyraChatViewport) => void = () => {}): Promise<LyraChatViewport> {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-chat-viewport');
  el.style.blockSize = '400px';
  setup(el);
  el.append(...messages(count));
  parent.append(el);
  await frames();
  return el;
}

describe('opening position of a transcript filled before it is connected', () => {
  it('ends at the last message and follows later growth', async () => {
    const el = await mountFilled(40);
    const scroll = scrollOf(el);
    expect(scroll.scrollTop).to.be.greaterThan(400);
    expect(distanceFromEnd(scroll)).to.be.at.most(1);

    (el.lastElementChild as HTMLElement).style.minBlockSize = '300px';
    await frames();
    expect(distanceFromEnd(scroll)).to.be.at.most(1);
    expect(el.follow).to.equal(true);
  });

  it('opens at the unread divider, keeps it while messages settle, and follows a new message', async () => {
    const el = await mountFilled(40, (viewport) => { viewport.unreadStartIndex = 20; });
    const scroll = scrollOf(el);
    const unread = Array.from(el.querySelectorAll('lr-chat-message'))[20]!;
    const opened = offsetIn(scroll, unread);
    expect(opened).to.be.within(0, 40);
    expect(el.follow).to.equal(true);

    (el.querySelector('lr-chat-message') as HTMLElement).style.minBlockSize = '300px';
    await frames();
    expect(offsetIn(scroll, unread)).to.be.closeTo(opened, 1);

    el.append(message('Newest'));
    await frames();
    expect(distanceFromEnd(scroll)).to.be.at.most(1);
  });

  it('releases follow when the reader scrolls while the messages are still settling', async () => {
    const el = await mountFilled(40);
    const scroll = scrollOf(el);
    scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
    scroll.scrollTop = 200;
    // Grows in the same frame, before the scroll event is delivered.
    (el.lastElementChild as HTMLElement).style.minBlockSize = '300px';
    await frames();
    expect(el.follow).to.equal(false);
    expect(scroll.scrollTop).to.be.closeTo(200, 1);
  });

  it('releases follow when the reader leaves the divider it opened at', async () => {
    const el = await mountFilled(40, (viewport) => { viewport.unreadStartIndex = 20; });
    const scroll = scrollOf(el);
    const top = scroll.scrollTop + 100;
    scroll.scrollTop = top;
    await waitUntil(() => !el.follow, 'follow was not released');
    (el.lastElementChild as HTMLElement).style.minBlockSize = '300px';
    await frames();
    expect(scroll.scrollTop).to.be.closeTo(top, 1);
  });
});

describe('reading position while follow is released', () => {
  for (const start of [0, 300]) {
    it(`keeps the first visible message in place at offset ${start} when history arrives above it and grows later`, async () => {
      const el = await mountFilled(40);
      const scroll = scrollOf(el);
      scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
      scroll.scrollTop = start;
      await waitUntil(() => !el.follow, 'follow was not released');
      await frames();
      const edge = scroll.getBoundingClientRect().top + 1;
      const reading = Array.from(el.children).find((child) => child.getBoundingClientRect().bottom > edge)!;
      const before = offsetIn(scroll, reading);

      const older = messages(10, 'Older');
      el.prepend(...older);
      await frames();
      expect(scroll.scrollTop).to.be.greaterThan(start + 100);
      expect(offsetIn(scroll, reading)).to.be.closeTo(before, 1.5);

      older[2]!.style.minBlockSize = '200px';
      older[9]!.style.minBlockSize = '200px';
      await frames();
      expect(offsetIn(scroll, reading)).to.be.closeTo(before, 1.5);
      expect(el.follow).to.equal(false);
    });
  }

  it('keeps history prepended by an lr-reach-start listener above the reader', async () => {
    const el = await mountFilled(40);
    const scroll = scrollOf(el);
    const first = el.querySelector('lr-chat-message')!;
    let requests = 0;
    el.addEventListener('lr-reach-start', () => {
      requests++;
      el.prepend(...messages(10, 'Older'));
    });
    scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
    scroll.scrollTop = 0;
    await waitUntil(() => requests > 0, 'the start was not reached');
    await frames();
    expect(offsetIn(scroll, first)).to.be.within(0, 40);
    expect(scroll.scrollTop).to.be.greaterThan(100);
    expect(requests).to.equal(1);
  });

  it('does not re-engage follow when keeping the position ends near the bottom', async () => {
    const el = await mountFilled(1, (viewport) => { viewport.follow = false; });
    const scroll = scrollOf(el);
    el.prepend(...messages(20, 'Older'));
    await frames();
    expect(scroll.scrollTop).to.be.greaterThan(0);
    expect(el.follow).to.equal(false);
  });
});
