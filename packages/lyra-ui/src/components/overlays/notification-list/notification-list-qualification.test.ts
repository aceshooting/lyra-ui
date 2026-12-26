import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraNotificationList, NotificationListItem } from './notification-list.class.js';
import '../../lr-notification-list.js';

const ITEMS: readonly NotificationListItem[] = [
  { id: 'n1', title: 'Build succeeded', read: false, createdAt: '2026-04-12T10:00:00Z' },
  { id: 'n2', title: 'New comment on PR', read: true, createdAt: '2026-04-12T09:30:00Z' },
];

describe('<lr-notification-list> keyboard qualification', () => {
  it('activates row open and mark-as-read actions via keyboard navigation', async () => {
    const el = await fixture<LyraNotificationList>(html`
      <lr-notification-list label="Alerts" row-activation .items=${ITEMS}></lr-notification-list>
    `);
    await el.updateComplete;

    const firstOpen = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-notification-id="n1"] [data-open]')!;
    await focusByKeyboard(firstOpen);
    const opened = oneEvent(el, 'lr-notification-open');
    await sendKeys({ press: 'Enter' });
    const openDetail = ((await opened) as CustomEvent<{ id: string }>).detail;
    expect(openDetail.id).to.equal('n1');

    const markRead = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-notification-id="n1"] [data-read-one]')!;
    await focusByKeyboard(markRead);
    const readReq = oneEvent(el, 'lr-notification-read-request');
    await sendKeys({ press: 'Space' });
    const readDetail = ((await readReq) as CustomEvent<{ ids: readonly string[] }>).detail;
    expect(readDetail.ids).to.deep.equal(['n1']);
  });
});
