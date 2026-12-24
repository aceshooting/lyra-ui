import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-button.js';
import '../../lr-icon.js';
import '../../lr-notification-list.js';
import '../../lr-popover.js';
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

const mixed: readonly NotificationListItem[] = [
  { ...items[0]!, avatarInitials: 'AC' },
  { id: 'renewal', title: 'Contract renewal due tomorrow', createdAt: Date.now() - 7_200_000, read: false, iconName: 'calendar', variant: 'warning' },
  { ...items[1]!, avatarInitials: 'SR' },
];

/** Whole-row links with avatars, for a compact inbox under a bell button. */
export const PopoverInbox: StoryObj = {
  render: (_args, context) => html`
    <lr-popover placement="bottom-end" aria-label="Notifications" .open=${context.viewMode !== 'docs'}>
      <lr-button slot="trigger" appearance="plain" aria-label="Notifications">
        <lr-icon aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M6 17V10a6 6 0 0 1 12 0v7l2 2H4ZM10 22h4"></path></svg></lr-icon>
      </lr-button>
      <lr-notification-list row-activation without-read-actions style="inline-size: 22rem; max-inline-size: 100%"
        .items=${mixed}></lr-notification-list>
    </lr-popover>`,
};

/** The individual read action stays separate from the link that covers the row. */
export const RowActivation: StoryObj = {
  render: () => html`<lr-notification-list row-activation style="max-inline-size: 28rem" .items=${mixed}></lr-notification-list>`,
};
