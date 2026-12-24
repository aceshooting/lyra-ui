import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';
import type { LyraNotificationList } from '../../src/components/lr-notification-list.js';

it('renders unread notifications on the server and requests reads after hydration', async () => {
  const template = html`<lr-notification-list .items=${[
    { id: 'report', title: 'Report published', createdAt: '2021-01-03T20:00:00Z', read: false, href: '#report' },
  ]}></lr-notification-list>`;

  const server = await ssrStaticDocument(template);
  const host = await ssrFixture<LyraNotificationList>(template);
  for (const root of [server.querySelector('lr-notification-list')!.shadowRoot!, host.shadowRoot!]) {
    expect(root.querySelector('[part="unread-marker"]')!.textContent).to.equal('Unread');
    const link = root.querySelector('[data-open]')!.shadowRoot!.querySelector('a');
    expect(link?.getAttribute('href')).to.equal('#report');
  }

  const request = oneEvent(host, 'lr-notification-read-request');
  host.shadowRoot!.querySelector('[data-read-all]')!.shadowRoot!.querySelector('button')!.click();
  expect((await request).detail.ids).to.deep.equal(['report']);
  expect(host.unreadCount).to.equal(1);
});

it('renders a row link with its avatar on the server and opens it after hydration', async () => {
  const template = html`<lr-notification-list row-activation without-read-actions .items=${[
    { id: 'report', title: 'Report published', createdAt: '2021-01-03T20:00:00Z', read: false, href: '#report', avatarInitials: 'RP' },
  ]}></lr-notification-list>`;

  const server = await ssrStaticDocument(template);
  const host = await ssrFixture<LyraNotificationList>(template);
  for (const root of [server.querySelector('lr-notification-list')!.shadowRoot!, host.shadowRoot!]) {
    expect(root.querySelector('a[part="item-action"]')!.getAttribute('href')).to.equal('#report');
    expect(root.querySelector('lr-avatar')!.getAttribute('initials')).to.equal('RP');
    expect(root.querySelectorAll('lr-button').length).to.equal(0);
  }

  host.addEventListener('lr-notification-open', event => event.preventDefault());
  const request = oneEvent(host, 'lr-notification-open');
  host.shadowRoot!.querySelector<HTMLElement>('a[part="item-action"]')!.click();
  expect((await request).detail).to.deep.equal({ id: 'report', href: '#report' });
});
