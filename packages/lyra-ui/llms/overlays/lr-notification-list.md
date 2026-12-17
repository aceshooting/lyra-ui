## `lr-notification-list`

Displays a persistent inbox with readable unread markers, actor and excerpt text, localized
relative timestamps, and individual and bulk read actions. Rows follow caller order. The first
occurrence of each nonblank ID wins. Its entry point registers `lr-badge`, `lr-button`, and
`lr-relative-time` lazily once items render (import those entries alongside `lr-notification-list`
when server-rendering populated lists).

- `items: readonly NotificationListItem[] = []` (property only) holds a snapshot of
  `NotificationListItem { readonly id: string; readonly title: string; readonly actor?: string;
  readonly excerpt?: string; readonly createdAt: Date | string | number; readonly read: boolean;
  readonly href?: string; readonly variant?: LyraVariant }` records. A timestamp can be a
  date string, epoch milliseconds, or a `Date`. Invalid timestamps are omitted. The optional
  variant applies to the unread badge and Open action.
- `label?: string` supplies the visible panel label and accessible name. The default is localized.
  A host `aria-label` names the panel instead, and a blank `label` keeps the localized name.
  Action names quote at most 80 characters of a title, after the visible action text.
- `unreadCount: number` is a read-only count of displayed unread items for an external badge.
- The `empty` slot replaces the default blank-state message.

**Events:**
- Non-cancelable `lr-notification-read-request` carries a frozen `NotificationReadRequestDetail { readonly ids: readonly string[] }` for one unread notification or all
  displayed unread notifications. Apply the change to your data and assign a new `items` array.
- Cancelable `lr-notification-open` carries `NotificationOpenDetail { readonly id: string; readonly href?: string }`. An accepted `href` uses
  native link navigation. Call `preventDefault()` when using application routing. Rows without
  an accepted URL expose Open as a button for application-defined handling.

**CSS parts:** `base`, `header`, `label`, `list`, `item`, `item-unread`, `title`,
`metadata`, `excerpt`, `unread-marker`, and `empty`.

```ts
import '@aceshooting/lyra-ui/components/lr-notification-list.js';

const inbox = document.querySelector('lr-notification-list')!;
inbox.items = [
  {
    id: 'review',
    title: 'Design review completed',
    actor: 'Alex Chen',
    createdAt: Date.now(),
    read: false,
    href: '/reviews/design',
  },
];
inbox.addEventListener('lr-notification-read-request', ({ detail: { ids } }) => {
  const readIds = new Set(ids);
  inbox.items = inbox.items.map(item => readIds.has(item.id) ? { ...item, read: true } : item);
});
```
