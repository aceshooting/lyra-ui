import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-notification-list.js';
import type { LyraButton } from '../../forms/button/button.class.js';
import type { LyraRelativeTime } from '../../utility/format/relative-time.class.js';
import type { LyraNotificationList, NotificationListItem } from './notification-list.class.js';

const items: readonly NotificationListItem[] = [
  { id: 'one', title: 'Review complete', actor: 'Riley', excerpt: 'Ready to share.', createdAt: new Date('2025-01-02T03:04:05Z'), read: false, href: '#review', variant: 'success' },
  { id: 'two', title: 'Report published', createdAt: '2025-01-02T03:04:05Z', read: true },
  { id: 'three', title: 'A new comment', createdAt: 'invalid', read: false, href: 'javascript:void 0' },
];

function action(host: LyraNotificationList, selector: string): HTMLAnchorElement | HTMLButtonElement {
  return host.shadowRoot!.querySelector<LyraButton>(selector)!.shadowRoot!.querySelector('a, button')!;
}

describe('lr-notification-list', () => {
  it('renders an empty accessible panel with English fallback copy', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list></lr-notification-list>`);
    expect(host.unreadCount).to.equal(0);
    expect(host.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal('Notifications');
    expect(host.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No notifications.');
    expect(host.shadowRoot!.querySelectorAll('[data-read-all]').length).to.equal(0);
    expect(customElements.get('lr-button')).to.equal(undefined);
    expect(customElements.get('lr-badge')).to.equal(undefined);
    expect(customElements.get('lr-relative-time')).to.equal(undefined);
    await expect(host).to.be.accessible();
  });

  it('renders ordered, de-duplicated rows and owns the supplied timestamps', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${[
      ...items,
      { ...items[1], id: 'one' },
      { ...items[0], id: ' ' },
    ]}></lr-notification-list>`);
    const root = host.shadowRoot!;
    expect(host.unreadCount).to.equal(2);
    expect(Array.from(root.querySelectorAll('[part="title"]'), el => el.textContent)).to.deep.equal(items.map(item => item.title));
    expect(root.querySelector('[part="metadata"] bdi')!.textContent).to.equal('Riley');
    expect(root.querySelector('[part="excerpt"]')!.textContent).to.equal('Ready to share.');
    expect(root.querySelectorAll('[part="unread-marker"]').length).to.equal(2);
    expect(root.querySelector('[part="unread-marker"]')!.textContent).to.equal('Unread');
    const times = Array.from(root.querySelectorAll<LyraRelativeTime>('lr-relative-time'));
    expect(times.length).to.equal(2);
    await times[0]!.updateComplete;
    expect(times[0]!.shadowRoot!.querySelector('time')!.dateTime).to.equal('2025-01-02T03:04:05.000Z');
    await expect(host).to.be.accessible();
  });

  it('requests individual and bulk changes while the host owns read state', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const one = oneEvent(host, 'lr-notification-read-request');
    action(host, '[data-read-one]').click();
    expect((await one).detail.ids).to.deep.equal(['one']);
    const all = oneEvent(host, 'lr-notification-read-request');
    action(host, '[data-read-all]').click();
    const detail = (await all).detail;
    expect(detail.ids).to.deep.equal(['one', 'three']);
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail.ids)).to.equal(true);
    expect(host.unreadCount).to.equal(2);

    await focusByKeyboard(action(host, '[data-read-one]'));
    host.items = items.map(item => ({ ...item, read: true }));
    await host.updateComplete;
    expect(host.unreadCount).to.equal(0);
    expect(host.shadowRoot!.activeElement?.hasAttribute('data-open')).to.equal(true);
    expect(host.shadowRoot!.querySelectorAll('[data-read-all]').length).to.equal(0);
  });

  it('preserves native links and lets the application veto navigation', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const link = action(host, '[data-open]');
    expect(link.getAttribute('href')).to.equal('#review');
    expect(link.getAttribute('aria-label')).to.equal('Open Review complete');
    const request = oneEvent(host, 'lr-notification-open');
    host.addEventListener('lr-notification-open', event => event.preventDefault(), { once: true });
    const activation = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    expect(link.dispatchEvent(activation)).to.equal(false);
    expect((await request).detail).to.deep.equal({ id: 'one', href: '#review' });

    const unsafe = action(host, '[data-notification-id="three"] [data-open]');
    expect(unsafe.localName).to.equal('button');
    const fallback = oneEvent(host, 'lr-notification-open');
    unsafe.click();
    expect((await fallback).detail).to.deep.equal({ id: 'three' });
  });

  it('prevents native navigation when the open listener replaces the destination', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const link = action(host, '[data-open]');
    host.addEventListener('lr-notification-open', () => {
      host.items = items.map(item => item.id === 'one' ? { ...item, href: '#replacement' } : item);
    }, { once: true });
    const activation = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    expect(link.dispatchEvent(activation)).to.equal(false);
    await host.updateComplete;
    expect(action(host, '[data-open]').getAttribute('href')).to.equal('#replacement');
  });

  it('repairs focus to the heading when either the focused row or bulk action disappears', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const root = host.shadowRoot!;
    await focusByKeyboard(action(host, '[data-open]'));
    host.items = items.slice(1);
    await host.updateComplete;
    expect(root.activeElement?.getAttribute('part')).to.equal('label');

    await focusByKeyboard(action(host, '[data-read-all]'));
    host.items = host.items.map(item => ({ ...item, read: true }));
    await host.updateComplete;
    expect(root.activeElement?.getAttribute('part')).to.equal('label');
    expect(host.unreadCount).to.equal(0);
    const label = root.querySelector<HTMLElement>('[part="label"]')!;
    if (label.matches(':focus-visible')) expect(getComputedStyle(label).outlineStyle).to.equal('solid');
  });

  it('moves focus from a slotted empty-state action to the heading when rows arrive', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list>
      <button slot="empty">Reload</button>
    </lr-notification-list>`);
    await focusByKeyboard(host.querySelector('button')!);
    host.items = items;
    await host.updateComplete;
    expect(host.shadowRoot!.activeElement?.getAttribute('part')).to.equal('label');
  });

  it('bounds caller titles in action names and keeps the visible action text first', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list
      .strings=${{ mediaCardOpenName: 'View {name}' }}
      .items=${[
        { ...items[0], title: 'x'.repeat(300) },
        { ...items[1], id: 'untitled', title: undefined as unknown as string },
      ]}></lr-notification-list>`);
    const open = action(host, '[data-open]').getAttribute('aria-label')!;
    expect(open.startsWith('Open View x')).to.equal(true);
    expect(open.length).to.be.below(120);
    expect(action(host, '[data-read-one]').getAttribute('aria-label')!.length).to.be.below(120);
    expect(action(host, '[data-notification-id="untitled"] [data-open]').getAttribute('aria-label'))
      .to.equal('Open View untitled');
  });

  it('names the region from a host aria-label, else the localized name for a blank label', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list label="" .items=${items}></lr-notification-list>`);
    const base = host.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal('Notifications');
    expect(base.hasAttribute('aria-labelledby')).to.equal(false);
    host.setAttribute('aria-label', 'Team inbox');
    await host.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Team inbox');
    host.removeAttribute('aria-label');
    host.label = 'Inbox';
    await host.updateComplete;
    expect(base.getAttribute('aria-labelledby')).to.equal('notification-label');
    expect(base.hasAttribute('aria-label')).to.equal(false);
    await expect(host).to.be.accessible();
  });

  it('rejects a stale link before rendering a newer controlled destination', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const link = action(host, '[data-open]');
    const activations: string[] = [];
    host.addEventListener('lr-notification-open', event => activations.push(event.detail.id));
    host.items = items.map(item => item.id === 'one' ? { ...item, href: '#replacement' } : item);
    const staleClick = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    expect(link.dispatchEvent(staleClick)).to.equal(false);
    expect(activations).to.deep.equal([]);
    await host.updateComplete;
    expect(action(host, '[data-open]').getAttribute('href')).to.equal('#replacement');
  });

  it('ignores a read action still in the DOM after its item has been marked read', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const readOne = action(host, '[data-notification-id="one"] [data-read-one]');
    const requests: (readonly string[])[] = [];
    host.addEventListener('lr-notification-read-request', event => requests.push(event.detail.ids));

    host.items = items.map(item => item.id === 'one' ? { ...item, read: true } : item);
    readOne.click();
    action(host, '[data-read-all]').click();

    expect(requests).to.deep.equal([['three']]);
    await host.updateComplete;
    expect(host.unreadCount).to.equal(1);
    expect(host.shadowRoot!.querySelectorAll('[data-notification-id="one"] [data-read-one]').length).to.equal(0);
  });

  it('ignores read actions still in the DOM after they were switched off', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const requests: (readonly string[])[] = [];
    host.addEventListener('lr-notification-read-request', event => requests.push(event.detail.ids));
    host.withoutReadActions = true;
    action(host, '[data-notification-id="one"] [data-read-one]').click();
    host.items = [{ ...items[0]!, id: 'other', read: false }];
    action(host, '[data-read-all]').click();
    expect(requests).to.deep.equal([]);
  });

  it('does not navigate on a row removed before activation or when an open listener detaches the list', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-notification-list .items=${items}></lr-notification-list>
    </div>`);
    const host = wrapper.querySelector('lr-notification-list')!;
    await host.updateComplete;
    const link = action(host, '[data-open]');
    const click = () => new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    const requests: string[] = [];
    host.addEventListener('lr-notification-open', event => requests.push(event.detail.id));

    host.items = items.slice(1);
    expect(link.dispatchEvent(click())).to.equal(false);
    expect(requests).to.deep.equal([]);

    host.items = items;
    await host.updateComplete;
    host.addEventListener('lr-notification-open', () => host.remove(), { once: true });
    expect(action(host, '[data-open]').dispatchEvent(click())).to.equal(false);
    expect(requests).to.deep.equal(['one']);
    expect(host.isConnected).to.equal(false);
  });

  it('offers the native middle-button link action but ignores secondary clicks and canceled activation', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    const link = action(host, '[data-open]');
    const button = action(host, '[data-notification-id="two"] [data-open]');
    const activations: string[] = [];
    host.addEventListener('lr-notification-open', event => {
      activations.push(event.detail.id);
      event.preventDefault();
    });
    const auxiliary = (button: number) => new MouseEvent('auxclick', {
      button, bubbles: true, composed: true, cancelable: true,
    });
    link.dispatchEvent(auxiliary(2));
    button.dispatchEvent(auxiliary(1));
    const canceled = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    canceled.preventDefault();
    link.dispatchEvent(canceled);
    expect(activations).to.deep.equal([]);
    expect(link.dispatchEvent(auxiliary(1))).to.equal(false);
    expect(activations).to.deep.equal(['one']);
  });

  it('retains actor metadata when owned date data cannot produce a timestamp', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${[
      { ...items[0], createdAt: new Date(Number.NaN) },
      { ...items[0], id: 'plain-record', createdAt: Object.create(null) as Date },
    ]}></lr-notification-list>`);
    const root = host.shadowRoot!;
    expect(Array.from(root.querySelectorAll('[part="metadata"] bdi'), actor => actor.textContent))
      .to.deep.equal(['Riley', 'Riley']);
    expect(root.querySelectorAll('lr-relative-time').length).to.equal(0);
  });

  it('wraps long content in narrow RTL layouts and displays localized labels', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl" style="inline-size: 320px">
      <lr-notification-list
        label="الإشعارات"
        .strings=${{ notificationListUnread: 'غير مقروء' }}
        .items=${[{ ...items[0], title: 'س'.repeat(100), excerpt: 'long'.repeat(100) }]}
      ></lr-notification-list>
    </div>`);
    const host = wrapper.querySelector('lr-notification-list')!;
    await host.updateComplete;
    const root = host.shadowRoot!;
    expect(root.querySelector('[part="unread-marker"]')!.textContent).to.equal('غير مقروء');
    const panel = root.querySelector<HTMLElement>('[part="base"]')!;
    expect(panel.scrollWidth).to.be.at.most(panel.clientWidth);
  });
});
