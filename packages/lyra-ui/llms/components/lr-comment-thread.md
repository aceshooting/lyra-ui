<!-- GENERATED from llms/conversation/lr-comment-thread.md -->

# `lr-comment-thread`

- **Import** `import '@aceshooting/lyra-ui/components/lr-comment-thread.js';` (stable alias, registers tag)
- **Class** `LyraCommentThread`, unregistered from `@aceshooting/lyra-ui/components/conversation/comment-thread/comment-thread.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `allowReply` / `allow-reply` since `unreleased`; use property `without-reply`; removal not before `41.0.0` — Parts that are on by default are turned off with a without- member.
- **Optional peers** none
- **Themeable via** 16 parts, 41 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-comment-thread`

Peer-free collaboration and review comment thread for pull requests, documents, tickets, and
dashboards. Renders a flat `comments` array linked by `parentId` as a cycle-safe reply hierarchy,
flattening visual indentation past `maxDepth` so deeply nested threads remain readable on narrow
viewports.

**Properties:**

- `comments: readonly LyraComment[] = []` (attribute: false) — flat list of comments (`{ id,
  parentId?, author, authorBadge?, avatarSrc?, avatarInitials?, timestamp?, body, edited?,
  reactions?, editable?, deletable? }`). Stored as a bounded, detached readonly snapshot. Duplicate
  ids keep the first valid entry; orphaned or cyclic `parentId` links are promoted cleanly without
  dropping comments; `avatarSrc` is checked through the document-aware media URL guard and falls
  back to initials on invalid or failing images. The first 64 `reactions` of a comment are shown, with a
  notice when there are more.
- `resolved: boolean = false` (reflected) — displays `[part="resolved-banner"]` with a localized
  summary, a collapse/expand toggle, and a Reopen button (when not `readonly`).
- `withoutReply: boolean = false` (attribute `without-reply`, reflected) — removes the Reply buttons
  on comments and the bottom composer. `allowReply: boolean = true` (`allow-reply`) is its deprecated
  alias with the opposite meaning.
- `allowResolve: boolean = false` (attribute `allow-resolve`, reflected) — renders a Resolve button
  in `[part="header"]` while the thread is unresolved and not `readonly`.
- `maxDepth: number = 3` (attribute `max-depth`) — maximum visual nesting depth (`0..10`; defaults
  to `3`). Replies deeper than `maxDepth` stay indented at `maxDepth` and show a `"Replying to …"`
  context cue.
- `placeholder?: string` — custom placeholder text for `[part="composer-input"]`; defaults to the
  localized `"Write a comment…"`.
- `disabled: boolean = false` (reflected) — disables all controls in the thread.
- `readonly: boolean = false` (reflected) — hides mutating controls (composer, Reply, Edit, Delete,
  Resolve, Reopen) and disables reaction toggling while keeping the resolved banner's
  expand/collapse control usable.
- `label?: string` — accessible name for the thread region; a host `aria-label` attribute takes
  precedence.

**Events:**

- `lr-comment-submit-request`, `lr-comment-edit-request`, `lr-comment-delete-request` — cancelable, with the
  details of the three events below, fired before each of them. After `preventDefault()` the event below
  does not fire and nothing is announced; the text stays in the composer or in the open editor. Use them
  to check a text or to ask before a comment is deleted.
- `lr-comment-submit` — `detail: { body: string; parentId: string | null }` (`LyraCommentSubmitDetail`),
  not cancelable, fired when the user submitted the composer (via `[part="submit-button"]` or `Ctrl`/`Cmd`+`Enter`).
- `lr-comment-edit` — `detail: { commentId: string; body: string }` (`LyraCommentEditDetail`), not
  cancelable, fired when the user saved an inline edit (via Save or `Ctrl`/`Cmd`+`Enter`).
- `lr-comment-delete` — `detail: { commentId: string }` (`LyraCommentDeleteDetail`), not
  cancelable, fired after the user activated Delete on a `deletable` comment.
- `lr-comment-react` — `detail: { commentId: string; emoji: string; reacted: boolean }`
  (`LyraCommentReactDetail`), fired when the user toggles a reaction pill, carrying the requested
  next reacted state.
- `lr-thread-resolve-request` — cancelable `detail: { resolved: boolean }`
  (`LyraThreadResolveDetail`), fired before Resolve or Reopen updates `resolved`. Call
  `preventDefault()` to keep `resolved` as it is and set it later, for example after a save.
- `lr-thread-resolve` — the same detail, fired after Resolve or Reopen updated `resolved`. It is not
  cancelable, and does not fire when the host sets `resolved`.

**Slots:**

- `anchor` — optional quoted excerpt or file/line badge displayed at the top of `[part="header"]`.
- `empty` — replaces the built-in empty state when `comments` has no valid entries.
- `header-actions` — additional controls placed at the end of `[part="header"]`.

**CSS parts:** `base`, `header`, `resolved-banner`, `list`, `comment`, `avatar`, `author`,
`timestamp`, `body`, `reactions`, `reaction`, `actions`, `edit-form`, `composer`, `composer-input`,
`submit-button`.

**Themeable custom properties:**

- `--lr-comment-thread-bg` (default `var(--lr-color-surface)`)
- `--lr-comment-thread-border-color` (default `var(--lr-color-border-subtle)`)
- `--lr-comment-thread-radius` (default `var(--lr-radius-container)`)
- `--lr-comment-thread-padding` (default `var(--lr-space-m)`)
- `--lr-comment-thread-gap` (default `var(--lr-space-m)`)
- `--lr-comment-thread-item-gap` (default `var(--lr-space-m)`)
- `--lr-comment-thread-indent` (default `var(--lr-space-l)`)
- `--lr-comment-thread-rail-color` (default `var(--lr-color-border-subtle)`)
- `--lr-comment-thread-avatar-size` (default `var(--lr-size-1-75rem)`)
- `--lr-comment-thread-avatar-bg` (default `var(--lr-color-surface-raised)`)
- `--lr-comment-thread-avatar-color` (default `var(--lr-color-text)`)
- `--lr-comment-thread-resolved-bg` (default `var(--lr-color-surface-raised)`)
- `--lr-comment-thread-resolved-border-color` (default `var(--lr-color-border-subtle)`)
- `--lr-comment-thread-resolved-color` (default `var(--lr-color-text)`)
- `--lr-comment-thread-reaction-bg` (default `var(--lr-color-surface-raised)`)
- `--lr-comment-thread-reaction-color` (default `var(--lr-color-text)`)
- `--lr-comment-thread-reaction-border-color` (default `var(--lr-color-border)`)
- `--lr-comment-thread-reaction-hover-bg`
- `--lr-comment-thread-reaction-active-bg`
- `--lr-comment-thread-reaction-reacted-bg` (default `var(--lr-color-brand-quiet)`)
- `--lr-comment-thread-reaction-reacted-color` (default `var(--lr-color-brand)`)
- `--lr-comment-thread-reaction-reacted-border-color` (default `var(--lr-color-brand)`)
- `--lr-comment-thread-input-bg` (default `var(--lr-color-surface)`)
- `--lr-comment-thread-input-color` (default `var(--lr-color-text)`)
- `--lr-comment-thread-input-border-color` (default `var(--lr-color-border)`)
- `--lr-comment-thread-input-hover-border-color` (default `var(--lr-color-brand)`)
- `--lr-comment-thread-submit-bg` (default `var(--lr-color-brand)`)
- `--lr-comment-thread-submit-color` (default `var(--lr-color-on-brand)`)
- `--lr-comment-thread-submit-border-color` (default `var(--lr-color-border)`)
- `--lr-comment-thread-submit-hover-bg`
- `--lr-comment-thread-submit-active-bg`

The cancel-reply icon button reads `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`,
`--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`,
`--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`,
`--lr-icon-button-active-color`, and `--lr-icon-button-radius`.

**Optional peer deps:** none.

**TypeScript contracts:**

`LyraCommentReaction {
  readonly emoji: string;
  readonly label?: string;
  readonly count: number;
  readonly reacted?: boolean;
}`

`LyraComment {
  readonly id: string;
  readonly parentId?: string | null;
  readonly author: string;
  readonly authorBadge?: string;
  readonly avatarSrc?: string;
  readonly avatarInitials?: string;
  readonly timestamp?: LyraTimestamp;
  readonly body: string;
  readonly edited?: boolean;
  readonly reactions?: readonly LyraCommentReaction[];
  readonly editable?: boolean;
  readonly deletable?: boolean;
}`

`LyraCommentSubmitDetail {
  readonly body: string;
  readonly parentId: string | null;
}`

`LyraCommentEditDetail {
  readonly commentId: string;
  readonly body: string;
}`

`LyraCommentDeleteDetail {
  readonly commentId: string;
}`

`LyraCommentReactDetail {
  readonly commentId: string;
  readonly emoji: string;
  readonly reacted: boolean;
}`

`LyraThreadResolveDetail {
  readonly resolved: boolean;
}`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-comment-thread.js';

  const thread = document.querySelector('lr-comment-thread');
  thread.comments = [
    {
      id: 'c1',
      author: 'Ada Lovelace',
      timestamp: '2026-04-12T10:15:00Z',
      body: 'Should we guard the cache eviction path?',
      editable: true,
      reactions: [{ emoji: '👍', label: 'Thumbs up', count: 2, reacted: true }],
    },
    {
      id: 'c2',
      parentId: 'c1',
      author: 'Grace Hopper',
      body: 'Added a monotonic generation guard.',
    },
  ];
  thread.addEventListener('lr-comment-submit', (e) => {
    console.log(e.detail.parentId, e.detail.body);
  });
</script>

<lr-comment-thread allow-resolve>
  <code slot="anchor">src/cache/store.ts:142</code>
</lr-comment-thread>
```
