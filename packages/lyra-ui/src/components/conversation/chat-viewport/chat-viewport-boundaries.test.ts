import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chat-viewport.js';
import '../../lr-virtual-list.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('chat viewport composed and directional boundaries', () => {
  it('places a named-slot unread boundary beside forwarded messages while retaining direct transcript content', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <div id="forwarded-first" slot="messages">First forwarded message</div>
      <div id="forwarded-second" slot="messages">Second forwarded message</div>
    </div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<lr-chat-viewport unread-start-index="1" style="height:120px">' +
      '<div>Transcript header</div><slot name="messages"></slot></lr-chat-viewport>';
    const viewport = root.querySelector<LyraChatViewport>('lr-chat-viewport')!;
    await viewport.updateComplete;
    await aTimeout(0);
    const boundary = host.querySelector<HTMLElement>('[data-lr-chat-viewport-unread-boundary]');
    expect(boundary?.getAttribute('slot')).to.equal('messages');
    expect(boundary?.getAttribute('role')).to.equal('separator');
    expect(boundary?.nextElementSibling?.id).to.equal('forwarded-first');
    expect(viewport.scrollToUnread({ behavior: 'auto' })).to.equal(true);
    viewport.unreadStartIndex = 2;
    await viewport.updateComplete;
    expect(boundary?.nextElementSibling?.id).to.equal('forwarded-second');
  });

  it('forces unread navigation to use immediate scrolling with reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const viewport = await fixture<LyraChatViewport>(html`<lr-chat-viewport unread-start-index="1" style="height:100px">
        <div style="height:100px">Read message</div><div style="height:100px">Unread message</div>
      </lr-chat-viewport>`);
      const scroll = viewport.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
      const originalScrollTo = scroll.scrollTo;
      const behaviors: Array<ScrollBehavior | undefined> = [];
      scroll.scrollTo = ((options: ScrollToOptions) => { behaviors.push(options.behavior); }) as typeof scroll.scrollTo;
      try {
        expect(viewport.scrollToUnread({ behavior: 'smooth' })).to.equal(true);
        expect(behaviors.at(-1)).to.equal('instant');
      } finally {
        scroll.scrollTo = originalScrollTo;
      }
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('attributes RTL left-gutter scrollbar gestures to user scrolling and releases follow', async () => {
    const viewport = await fixture<LyraChatViewport>(html`<lr-chat-viewport dir="rtl" style="height:100px">
      ${Array.from({ length: 8 }, (_, index) => html`<div style="height:80px">Message ${index}</div>`)}
    </lr-chat-viewport>`);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const scroll = viewport.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    const rect = scroll.getBoundingClientRect();
    const width = Math.max(100, rect.width);
    Object.defineProperty(scroll, 'offsetWidth', { configurable: true, value: width });
    Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: width - 16 });
    try {
      scroll.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, composed: true, button: 0, clientX: rect.left + 1,
      }));
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event('scroll'));
      expect(viewport.follow).to.equal(false);
      window.dispatchEvent(new PointerEvent('pointercancel'));
      await viewport.updateComplete;
      expect(viewport.shadowRoot!.querySelectorAll('[part="jump-pill"]').length).to.equal(1);
    } finally {
      window.dispatchEvent(new PointerEvent('pointercancel'));
      Reflect.deleteProperty(scroll, 'offsetWidth');
      Reflect.deleteProperty(scroll, 'clientWidth');
    }
  });

  it('keeps following when a scroll gesture reaches a viewport adopted into a window-less document', async () => {
    const viewport = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="height:100px">
      <div style="height:300px">Message</div>
    </lr-chat-viewport>`);
    const windowless = document.implementation.createHTMLDocument('windowless');
    const changes: boolean[] = [];
    viewport.addEventListener('lr-follow-change', (event) => changes.push((event as CustomEvent<{ following: boolean }>).detail.following));

    viewport.remove();
    windowless.body.append(windowless.adoptNode(viewport));
    await viewport.updateComplete;
    const scroll = viewport.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;

    expect(() => scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }))).not.to.throw();
    // `TouchEvent` does not exist in every engine; the viewport listens by event name only.
    scroll.dispatchEvent(new Event('touchmove'));
    await aTimeout(0);

    expect(viewport.follow).to.equal(true);
    expect(changes).to.deep.equal([]);
    viewport.remove();
  });

  it('clears the unread divider and boundary when unreadStartIndex clears, and strips slot when moving to a direct child', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <div id="f1" slot="messages">First forwarded</div>
    </div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<lr-chat-viewport unread-start-index="1" style="height:120px">' +
      '<div id="direct">Direct message</div><slot name="messages"></slot></lr-chat-viewport>';
    const viewport = root.querySelector<LyraChatViewport>('lr-chat-viewport')!;
    await viewport.updateComplete;
    await aTimeout(0);
    const boundary = host.querySelector<HTMLElement>('[data-lr-chat-viewport-unread-boundary]')!;
    expect(boundary.getAttribute('slot')).to.equal('messages');

    // Move unread boundary to index 0 (direct child without slot attribute) -> strips slot attribute.
    viewport.unreadStartIndex = 0;
    await viewport.updateComplete;
    expect(boundary.hasAttribute('slot')).to.equal(false);

    // Clear unreadStartIndex -> clears unreadDividerTop and removes semantic unread boundary.
    viewport.unreadStartIndex = null;
    await viewport.updateComplete;
    expect(viewport.shadowRoot!.querySelector('[part="unread-divider"]') === null).to.equal(true);
    expect(boundary.isConnected).to.equal(false);
  });

  it('handles inert virtual-list focus owner, non-array virtual source, and lr-virtual-scroll before scrollContainer mounts', async () => {
    // Virtual list with non-array source lacking count, inert focus owner, and scroll before scrollContainer mounts.
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const vList = document.createElement('lr-virtual-list') as LyraVirtualList;
    (vList as unknown as { source: Record<string, unknown> }).source = {};
    const vp = document.createElement('lr-chat-viewport') as LyraChatViewport;
    vp.style.height = '120px';
    vp.unreadStartIndex = 0;
    vp.append(vList);
    host.append(vp);
    await vp.updateComplete;
    // Dispatch lr-virtual-scroll while scrollContainer is stubbed null to hit onScroll's !el guard.
    const origScrollContainer = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(vList), 'scrollContainer');
    Object.defineProperty(vList, 'scrollContainer', { configurable: true, get: () => null });
    vList.dispatchEvent(new Event('lr-virtual-scroll'));
    delete (vList as unknown as Record<string, unknown>)['scrollContainer'];
    expect(origScrollContainer !== undefined).to.equal(true);
    await vList.updateComplete;
    expect(vp.scrollToUnread()).to.equal(false);

    // Inert virtual list exposes no programmatic focus target for transcriptFocusOwner().
    vp.follow = false;
    await vp.updateComplete;
    vList.inert = true;
    vp.follow = true;
    await vp.updateComplete;
    vList.inert = false;
    expect(vp.follow).to.equal(true);
  });

  it('handles keyboard scrollend settlement, late relayed scroll, hidden keepReadingPosition, liveSettle cancel, windowless settle, and quick disconnect', async () => {
    // Disconnect right after synchronous performUpdate/armObservers before the queued microtask updates unread divider position.
    const quickHost = await fixture<HTMLDivElement>(html`<div></div>`);
    const quick = document.createElement('lr-chat-viewport') as LyraChatViewport;
    quickHost.append(quick);
    (quick as unknown as { performUpdate(): void }).performUpdate();
    quick.remove();

    // Real trusted keyboard PageUp followed by scrollend + relayed scroll events exercises keyboard settlement paths.
    const vp = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="height:120px">
      ${Array.from({ length: 12 }, (_, i) => html`<div style="height:60px">Row ${i}</div>`)}
    </lr-chat-viewport>`);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const scroll = vp.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    await focusByKeyboard(scroll);
    await sendKeys({ press: 'PageUp' });
    // Early scrollend before any upward movement returns early (!intent.moved && scrollTop >= start).
    const initialTop = scroll.scrollTop;
    scroll.dispatchEvent(new Event('scrollend'));
    // Simulate scrollend arriving at a moved position before the relayed scroll event at that same position.
    const pos1 = Math.max(0, initialTop - 40);
    scroll.scrollTop = pos1;
    scroll.dispatchEvent(new Event('scrollend'));
    // Same position relayed scroll hits settlement !== undefined && settlingAt === position.
    scroll.dispatchEvent(new Event('scroll'));
    // Different position relayed scroll cancels prior settlement rAF (cancelSettlement with active handle).
    scroll.scrollTop = Math.max(0, pos1 - 20);
    scroll.dispatchEvent(new Event('scroll'));
    scroll.dispatchEvent(new Event('scrollend'));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(vp.follow).to.equal(false);

    // keepReadingPosition when contentHeight becomes 0 (display: none) and when rows above exist during shift.
    vp.style.display = 'none';
    const extra = document.createElement('div');
    extra.style.height = '80px';
    extra.textContent = 'Inserted while hidden';
    vp.prepend(extra);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    vp.style.display = '';
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    // liveSettle: cancel inside sampleSettlingNode (clearing liveSettle synchronously before reschedule hits delay === null).
    const liveVp = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite" .liveSettle=${50} style="height:100px">
      <div>Initial</div>
    </lr-chat-viewport>`);
    const dynamicMsg = document.createElement('div');
    dynamicMsg.textContent = 'Streaming chunk';
    let clearOnce = true;
    const origMatches = Element.prototype.matches;
    Object.defineProperty(dynamicMsg, 'matches', {
      configurable: true,
      value(this: Element, selector: string) {
        if (clearOnce) {
          clearOnce = false;
          liveVp.liveSettle = null;
        }
        return origMatches.call(this, selector);
      },
    });
    liveVp.append(dynamicMsg);
    await waitUntil(() => !clearOnce, 'settle sample did not run', { timeout: 2000 });
    expect(liveVp.liveSettle).to.equal(null);

    // Windowless adoption with liveSettle enabled hits !owner in trackSettlingNode.
    const windowless = document.implementation.createHTMLDocument('windowless');
    const winVp = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite" .liveSettle=${50}></lr-chat-viewport>`);
    winVp.remove();
    windowless.body.append(windowless.adoptNode(winVp));
    const orphanMsg = windowless.createElement('div');
    orphanMsg.textContent = 'Windowless message';
    winVp.append(orphanMsg);
    await aTimeout(0);
    winVp.remove();
  });
});
