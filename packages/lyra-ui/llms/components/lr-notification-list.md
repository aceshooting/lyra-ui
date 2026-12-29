<!-- GENERATED from llms/overlays/lr-notification-list.md -->

# `lr-notification-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-notification-list.js';` (stable alias, registers tag)
- **Class** `LyraNotificationList`, unregistered from `@aceshooting/lyra-ui/components/overlays/notification-list/notification-list.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-notification-list`

Displays a persistent inbox with readable unread markers, actor and excerpt text, localized
relative timestamps, and individual and bulk read actions. Rows follow caller order. The first
occurrence of each nonblank ID wins. Its entry point registers `lr-badge`, `lr-button`,
`lr-relative-time`, `lr-avatar` and `lr-icon` lazily once rendered items need them (import those entries alongside `lr-notification-list`
when server-rendering populated lists).

- `items: readonly LyraNotificationListItem[] = []` (property only) holds a snapshot of
  `LyraNotificationListItem { readonly id: string; readonly title: string; readonly actor?: string;
  readonly excerpt?: string; readonly createdAt: Date | string | number; readonly read: boolean;
  readonly href?: string; readonly variant?: LyraVariant;
  readonly avatarSrc?: string; readonly avatarInitials?: string; readonly iconName?: string;
  readonly iconLibrary?: string }`
  (deprecated name with the same fields: `NotificationListItem { readonly id: string; readonly title: string; readonly actor?: string;
  readonly excerpt?: string; readonly createdAt: Date | string | number; readonly read: boolean;
  readonly href?: string; readonly variant?: LyraVariant;
  readonly avatarSrc?: string; readonly avatarInitials?: string; readonly iconName?: string;
  readonly iconLibrary?: string }`) records. A timestamp can be a
  date string, epoch milliseconds, or a `Date`. Invalid timestamps are omitted. The optional
  variant applies to the unread badge, the Open action and an initials or icon avatar.
- `avatarSrc`, `iconName` (with an optional `iconLibrary`) and `avatarInitials` add an `lr-avatar` at
  the start of the row. A usable image wins, then the icon, then the initials, so supply initials or an
  icon as the fallback for an image that fails to load. An unsafe image URL is ignored. The avatar is
  decorative: the title and actor carry the meaning. Without any avatar no space is reserved; once
  one row has one, every row reserves its width so titles stay aligned, and rows without one leave it
  empty. Set `--lr-avatar-size` (default `var(--lr-size-2rem)`) to resize the avatars and that space.
- `row-activation` / `rowActivation: boolean = false` makes each whole row the target in place of the
  separate Open action: one link for an accepted `href`, otherwise one button. The title is its
  accessible name; unread state, actor and time are its description. Row text cannot be selected in
  this mode. The individual read action, when shown, stays a separate control and tab stop.
- `without-read-actions` / `withoutReadActions: boolean = false` leaves out the individual and bulk read
  actions. Unread markers and `unreadCount` are unchanged. With `row-activation`, each row is then
  exactly one tab stop.
- `label?: string` supplies the visible panel label and accessible name. The default is localized.
  A host `aria-label` names the panel instead, and a blank `label` keeps the localized name.
  Action names quote at most 80 characters of a title, after the visible action text.
- `unreadCount: number` is a read-only count of all unread items for an external badge.
- A list with more than 200 items shows the first 200, a localized note and a "Show more" button that
  adds 200 rows at a time. `unreadCount` and the bulk read action still cover every item, including
  those not shown yet.
- The `empty` slot replaces the default blank-state message.

**Events:**
- Non-cancelable `lr-notification-read-request` carries a frozen `LyraNotificationReadRequestDetail { readonly ids: readonly string[] }`
  (deprecated name with the same fields: `NotificationReadRequestDetail { readonly ids: readonly string[] }`) for one unread notification or all
  unread notifications, shown or not. Apply the change to your data and assign a new `items` array.
- Cancelable `lr-notification-open` carries `LyraNotificationOpenDetail { readonly id: string; readonly href?: string }`
  (deprecated name with the same fields: `NotificationOpenDetail { readonly id: string; readonly href?: string }`). An accepted `href` uses
  native link navigation. Call `preventDefault()` when using application routing. Rows without
  an accepted URL expose Open as a button for application-defined handling. With `row-activation`,
  modified and middle clicks on a link keep their browser behavior and do not emit the event, so a
  listener that always calls `preventDefault()` does not block opening a new tab.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `header`, `label`, `list`, `item`, `item-unread`, `item-action` (the link or
button covering a row with `row-activation`), `avatar`, `title`, `metadata`, `excerpt`,
`unread-marker`, `empty`, and `limit` (localized notice shown when `items` exceeds the collection input limit).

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

A compact inbox under a bell button:

```html
<lr-popover placement="bottom-end" aria-label="Notifications">
  <lr-button slot="trigger" aria-label="Notifications"><!-- bell icon --></lr-button>
  <lr-notification-list row-activation without-read-actions></lr-notification-list>
</lr-popover>
```
