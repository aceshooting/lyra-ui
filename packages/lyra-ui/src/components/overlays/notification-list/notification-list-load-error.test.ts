import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import '../../lr-notification-list.js';
import type { LyraNotificationList } from './notification-list.class.js';

// Keep this in its own file so no other fixture registers lr-button first.
it('shows a notification action load failure once and retries on a later update', async () => {
  let attempts = 0;
  let online = false;
  defineLazyChildren('notification-list', {
    button: () => {
      attempts += 1;
      return online ? import('../../lr-button.js') : Promise.reject(new Error('offline'));
    },
  });
  let host!: LyraNotificationList;
  await captureConsoleWarnings(async () => {
    host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${[
      { id: 'one', title: 'Review complete', createdAt: '', read: true },
    ]}></lr-notification-list>`);
    await waitUntil(() => host.shadowRoot!.querySelector('[part="load-error"]') !== null, 'the load notice');
    await host.updateComplete;
    expect(attempts).to.equal(1);
  });
  online = true;
  host.label = 'Inbox';
  await host.updateComplete;
  await waitUntil(() => host.shadowRoot!.querySelector('[part="load-error"]') === null, 'the notice clears');
  expect(host.shadowRoot!.querySelector('[data-open]')!.matches(':defined')).to.equal(true);
  expect(attempts).to.equal(2);
});
