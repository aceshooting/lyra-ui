import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-notification-list.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { LyraRelativeTime } from '../../utility/format/relative-time.class.js';
import type { LyraNotificationList } from './notification-list.class.js';

it('hands a custom catalog locale to its relative times unchanged', async () => {
  registerLyraLocale('x-notifications', { ...LYRA_DEFAULT_STRINGS });
  const host = await fixture<LyraNotificationList>(html`<lr-notification-list locale="x-notifications"
    .items=${[{ id: 'one', title: 'Review complete', createdAt: new Date('2025-01-02T03:04:05Z'), read: false }]}></lr-notification-list>`);
  expect(host.shadowRoot!.querySelector<LyraRelativeTime>('lr-relative-time')!.locale).to.equal('x-notifications');
});
