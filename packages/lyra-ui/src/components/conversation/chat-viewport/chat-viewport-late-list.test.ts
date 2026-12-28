import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';

it('follows a virtual list whose element is defined after the viewport rendered', async () => {
  expect(customElements.get('lr-virtual-list') === undefined, 'the list is not defined yet').to.equal(true);
  const items = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size: 120px">
    <lr-virtual-list style="--lr-virtual-list-height: 120px" row-height="40"></lr-virtual-list></lr-chat-viewport>`);
  const row = (item: unknown) => html`row ${item}`;
  const unread = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size: 120px" unread-start-index="10">
    <lr-virtual-list style="--lr-virtual-list-height: 120px" row-height="40" .items=${items(60)} .renderItem=${row}
      .keyFunction=${(item: unknown) => item}></lr-virtual-list></lr-chat-viewport>`);
  await twoFrames();
  await import('../../lr-virtual-list.js');
  const unreadList = unread.querySelector<LyraVirtualList>('lr-virtual-list')!;
  await waitUntil(() => unreadList.scrollContainer?.scrollTop, 'the list with unread messages has opened');
  await twoFrames();
  expect(unreadList.scrollContainer!.scrollTop, 'at the first unread message').to.be.closeTo(400, 40);
  const list = el.querySelector<LyraVirtualList>('lr-virtual-list')!;
  list.renderItem = row;
  list.keyFunction = (item: unknown) => item as number;
  list.items = items(60);
  const atEnd = (): boolean => {
    const scroll = list.scrollContainer;
    return !!scroll && scroll.scrollTop > 0 && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 2;
  };
  await waitUntil(() => atEnd() && list.scrollContainer!.scrollTop > 2000, 'the list opens at its end');
  expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-virtual')).to.equal(true);
  list.items = items(80);
  await waitUntil(() => atEnd() && list.scrollContainer!.scrollTop > 2900, 'new rows are followed');
  list.scrollContainer!.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, bubbles: true, composed: true }));
  list.scrollContainer!.scrollTop = 400;
  await waitUntil(() => !el.follow, 'scrolling up in the list releases the tail');
});
