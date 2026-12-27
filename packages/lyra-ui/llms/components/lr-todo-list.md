<!-- GENERATED from llms/data/lr-todo-list.md -->

# `lr-todo-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-todo-list.js';` (stable alias, registers tag)
- **Class** `LyraTodoList`, unregistered from `@aceshooting/lyra-ui/components/data/todo-list/todo-list.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `33.9.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 11 parts, 27 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-todo-list`

Import the item type from the registration entry or the package root.
`LyraTodoItem { readonly text: string; readonly icon?: string; readonly iconPath?: string; readonly severity?: LyraTodoSeverity; readonly count?: number; readonly href?: string; readonly action?: string; readonly done?: boolean }`.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `items` | — | `readonly LyraTodoItem[]`, default `[]`. Assign a new array to update it. |
| `open` | `open` | Whether the disclosure is expanded. Defaults to `false`; reflects. |

**Events:** `lr-action` — an application command was activated. The detail contains `action` and `item`.
`lr-toggle` — the user opened or closed the disclosure; `detail: { expanded }`. Assigning `open` does not echo it.

**Slots:** `empty` — replaces the localized empty state.

**CSS parts:** `base`, `summary`, `list`, `row`, `action`, `text`, `severity`, `count`, `done` (the completed marker), `empty`, `limit`.
Each `row` carries `data-severity` (`urgent`, `normal`, or `info`) and sets `data-done` when completed for styling.

**CSS custom properties:** `--lr-todo-list-bg` (`transparent`), `--lr-todo-list-border` (`none`), `--lr-todo-list-radius` (`0`), `--lr-todo-list-padding` (`0`), `--lr-todo-list-summary-padding` (`var(--lr-space-xs)`), `--lr-todo-list-summary-color` (`inherit`), `--lr-todo-list-summary-font-weight` (`inherit`), `--lr-todo-list-summary-hover-bg` (`var(--lr-color-neutral-fill-quiet)`), `--lr-todo-list-summary-active-bg`, `--lr-todo-list-list-columns` (`auto`, CSS `columns` shorthand with `break-inside: avoid` on each `row`), `--lr-todo-list-list-column-gap` (`var(--lr-space-m)`), `--lr-todo-list-list-gap` (`0`), `--lr-todo-list-list-padding` (`0`), `--lr-todo-list-action-padding` (`var(--lr-space-xs)`), `--lr-todo-list-action-radius` (`0`), `--lr-todo-list-action-font-size` (`inherit`), `--lr-todo-list-action-hover-bg` (`var(--lr-color-neutral-fill-quiet)`), `--lr-todo-list-action-active-bg`, `--lr-todo-list-severity-padding` (`0`), `--lr-todo-list-severity-radius` (`0`), `--lr-todo-list-severity-font-weight` (`inherit`), `--lr-todo-list-urgent-bg` (`var(--lr-color-danger-fill-quiet)`), `--lr-todo-list-urgent-color` (`var(--lr-color-danger-on-quiet)`), `--lr-todo-list-normal-bg` (`transparent`), `--lr-todo-list-normal-color` (`inherit`), `--lr-todo-list-info-bg` (`transparent`), `--lr-todo-list-info-color` (`inherit`).

A native disclosure summarizes unfinished and total items. Set `open` to expand it. Assign
`items` as a JavaScript array. Each item has required `text`, optional decorative built-in icon name
`icon` or 24×24 SVG path data `iconPath`, `severity` (`urgent`, `normal`, or `info`), optional nonnegative integer `count`, and
optional `done`. Completed items follow unfinished items. Within each group, urgent items
precede normal items and informational items. Ties keep the caller's order. Counts describe
individual rows and do not contribute to the summary. A missing severity means normal.

Use `href` for navigation, or provide a string `action` to render a command button. Listen for
`lr-action` and read `event.detail.action` and `event.detail.item`. A rejected URL yields an
inert row. Caller-owned text is rendered as plain text. When there are no items, the localized
empty state is visible immediately. Supply a named `empty` slot to replace it. The disclosure uses native keyboard behavior.
The disclosure control is always named by its visible counts; a host `aria-label` names the
disclosure group around it. A blank `icon` or `iconPath` renders no icon. When `items` exceeds the
10,000-entry collection limit, the first 10,000 render with a localized `limit` notice.

```html
<lr-todo-list id="inbox" open></lr-todo-list>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-todo-list.js';
  document.querySelector('#inbox').items = [
    { text: 'Review submissions', severity: 'urgent', count: 3, href: '/submissions' },
    { text: 'Archive notes', action: 'archive' },
    { text: 'Read the brief', done: true },
  ];
</script>
```
