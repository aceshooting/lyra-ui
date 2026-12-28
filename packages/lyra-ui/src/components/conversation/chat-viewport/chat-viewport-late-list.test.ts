import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraChatViewport } from '../../lr-chat-viewport.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { twoFrames } from '../../../../test/frames.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';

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

it('enters virtual mode when the scoped list definition arrives', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-chat-viewport': LyraChatViewport });
  const root = scope.attachShadow(await fixture<HTMLElement>(html`<div></div>`));
  root.innerHTML = '<lr-chat-viewport><lr-virtual-list></lr-virtual-list></lr-chat-viewport>';
  const el = root.querySelector<LyraChatViewport>('lr-chat-viewport')!;
  await el.updateComplete;
  await twoFrames();
  expect(el.firstElementChild!.matches(':defined')).to.equal(false);
  scope.define('lr-virtual-list', LyraVirtualList);
  await waitUntil(() => el.shadowRoot!.querySelector('[data-virtual]'), 'the scoped list controls scrolling');
});

it('announces a new message after its scoped definition renders', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-chat-viewport': LyraChatViewport });
  const root = scope.attachShadow(await fixture<HTMLElement>(html`<div></div>`));
  root.innerHTML = '<lr-chat-viewport live="polite"></lr-chat-viewport><scoped-reply></scoped-reply>';
  const el = root.querySelector<LyraChatViewport>('lr-chat-viewport')!;
  await el.updateComplete;
  el.append(root.lastElementChild!);
  await twoFrames();
  scope.registry.define('scoped-reply', class extends HTMLElement {
    readonly updateComplete = Promise.resolve().then(() => { this.attachShadow({ mode: 'open' }).textContent = 'Scoped reply'; });
  });
  await waitUntil(() => sinkTexts().includes('Scoped reply'), 'the new reply is announced');
});

it('keeps following new rows when a replaced placeholder upgrades after unread positioning', async () => {
  await import('../../lr-virtual-list.js');
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-chat-viewport');
  el.unreadStartIndex = 5;
  el.style.blockSize = '120px';
  el.append(document.createElement('late-chat-placeholder'));
  wrapper.append(el);
  await el.updateComplete;
  const list = document.createElement('lr-virtual-list');
  list.style.setProperty('--lr-virtual-list-height', '120px');
  list.rowHeight = 40;
  list.items = Array.from({ length: 20 }, (_, i) => i);
  list.renderItem = item => html`row ${item}`;
  list.keyFunction = (_, index) => index;
  el.replaceChildren(list);
  await waitUntil(() => list.scrollContainer?.scrollTop === 200, 'the unread row opens');
  customElements.define('late-chat-placeholder', class extends HTMLElement {});
  await Promise.resolve();
  list.items = [...list.items, 20];
  await waitUntil(() => list.scrollContainer!.scrollTop > 650, 'the replacement follows the new row');
});
