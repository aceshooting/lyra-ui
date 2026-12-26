import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-notification-list.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { LyraRelativeTime } from '../../utility/format/relative-time.class.js';
import type { LyraNotificationList } from './notification-list.class.js';

it('hands a custom catalog locale and instance strings to all composed children', async () => {
  registerLyraLocale('x-notifications', { ...LYRA_DEFAULT_STRINGS });
  const strings = { open: 'Ouvrir', iconLoadError: 'Icône indisponible' };
  const host = await fixture<LyraNotificationList>(html`<lr-notification-list locale="x-notifications" .strings=${strings}
    .items=${[{
      id: 'one',
      title: 'Review complete',
      iconName: 'check',
      createdAt: new Date('2025-01-02T03:04:05Z'),
      read: false,
    }]}></lr-notification-list>`);
  type LocalizedChild = HTMLElement & { locale?: string; strings?: Record<string, unknown> };
  const root = host.shadowRoot!;
  const relativeTime = root.querySelector<LyraRelativeTime & LocalizedChild>('lr-relative-time')!;
  const avatar = root.querySelector<LocalizedChild>('lr-avatar')!;
  const icon = root.querySelector<LocalizedChild>('lr-icon')!;
  const badge = root.querySelector<LocalizedChild>('lr-badge')!;
  const buttons = [...root.querySelectorAll<LocalizedChild>('lr-button')];
  expect(buttons.length).to.equal(3);
  for (const child of [relativeTime, avatar, icon, badge, ...buttons]) {
    expect(child.locale, child.localName).to.equal('x-notifications');
    expect(child.strings, child.localName).to.deep.equal(strings);
  }
});
