import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-notification-list.js';
import type { LyraNotificationList, NotificationListItem, NotificationReadRequestDetail } from './notification-list.class.js';

const meta: Meta = {
  title: 'Feedback/NotificationList',
  component: 'lr-notification-list',
  tags: ['autodocs'],
};
export default meta;

const items: readonly NotificationListItem[] = [
  { id: 'review', title: 'Design review completed', actor: 'Alex Chen', excerpt: 'The reviewers left two comments on the prototype.', createdAt: Date.now() - 3_600_000, read: false, href: '#review' },
  { id: 'report', title: 'Weekly report published', actor: 'Sam Rivera', excerpt: 'The report is available to the workspace.', createdAt: Date.now() - 86_400_000, read: true, href: '#report' },
];

export const Inbox: StoryObj = {
  render: () => html`
    <lr-notification-list style="max-inline-size: 44rem" .items=${items}
      @lr-notification-read-request=${(event: CustomEvent<NotificationReadRequestDetail>) => {
        const list = event.currentTarget as LyraNotificationList;
        const ids = new Set(event.detail.ids);
        list.items = list.items.map(item => ids.has(item.id) ? { ...item, read: true } : item);
      }}
    ></lr-notification-list>`,
};

export const Empty: StoryObj = {
  render: () => html`<lr-notification-list></lr-notification-list>`,
};

export const Narrow: StoryObj = {
  render: () => html`
    <lr-notification-list dir="rtl" style="inline-size: 320px; max-inline-size: 100%"
      .items=${[{ ...items[0]!, title: 'اكتملت مراجعة التصاميم والمستندات الخاصة بإصدار هذا الأسبوع' }]}
    ></lr-notification-list>`,
};
