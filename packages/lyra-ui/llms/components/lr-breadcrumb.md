<!-- GENERATED from llms/layout/lr-breadcrumb.md -->

# `lr-breadcrumb`

- **Import** `import '@aceshooting/lyra-ui/components/lr-breadcrumb.js';` (stable alias, registers tag)
- **Class** `LyraBreadcrumb`, unregistered from `@aceshooting/lyra-ui/components/layout/breadcrumb/breadcrumb.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 3 parts, 1 custom property — see `@csspart`/`@cssprop` below
- **Documented with** `lr-breadcrumb-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-breadcrumb` and `lr-breadcrumb-item`

The `lr-breadcrumb-item` styling hooks include `--lr-breadcrumb-item-separator-gap`, `--lr-breadcrumb-item-separator-color`, `--lr-breadcrumb-item-hover-color`.

The `lr-breadcrumb` styling hooks include `--lr-breadcrumb-gap` (default `var(--lr-space-xs)`, the
gap between items).

Responsive navigation trail primitives.

**`lr-breadcrumb` properties:** `label?: string` names the trail; omitting it reads back `undefined`
and, like a blank or whitespace-only value, falls back to the localized `"Breadcrumb"`.
`accessibleLabel: string | null = null` (attribute **`aria-label`**) overrides both; unlike `label`,
an explicitly empty value stays empty, unless a non-empty host `aria-label` attribute is present. The
shadow-root `<nav>` landmark never inherits a host attribute on its own, so the value is copied onto
it. Both spellings work, with an authored host attribute still winning (including an
explicitly empty `aria-label=""`, which stays empty rather than falling back). A host
`aria-describedby` is projected onto the same `<nav>`.

**`lr-breadcrumb-item` properties:** `href: string = ''` (URL-sanitized; an unsafe scheme renders the
non-link form; assigning `undefined` clears it and reads back as the canonical `''`),
`target?: LyraBreadcrumbItemTarget`, and `current: boolean = false` (reflected — renders a
`<span aria-current="page">` instead of an `<a>`, even when `href` is set). A target derives
the mandatory `noopener noreferrer` floor. `rel: string = 'noreferrer noopener'` is independently
settable: author tokens are preserved, `opener` is stripped, and any target force-adds the floor. Each item
sets `role="listitem"` on itself. A non-current item without `href` renders a native button. A host
`aria-label` is forwarded to either non-current native owner by attribute presence, including an
explicitly empty value; when absent, the default slot supplies its name.

**`lr-breadcrumb-item` methods:** `focus(options?: FocusOptions): void` moves focus to the internal
link or button, or to the programmatically focusable current-page label; a call before the first
render is applied once it renders. `click(): void` activates the internal native link or button. It
is a no-op for the current-page label and before the item is connected. `blur(): void` removes
focus from the internal link or button.

Changing `href` or `current` while that native owner has focus transfers focus across the link,
button, and programmatically focusable current-page label. External focus is preserved.

**Slots:** breadcrumb's default slot takes `lr-breadcrumb-item` children, including items a
composite forwards through its own `<slot>`, and its `separator` slot is copied to every item
without an item-level override; a copy removed from its item is restored. Both breadcrumb and item `separator` slots are
decorative-only: their rendered content is inert and hidden from assistive technology, so it must not
provide interactive behavior, a focus target, or form state. Generated shared copies omit identifiers,
ID-reference relationships, form associations, and submission attributes. Source text, attributes,
and compatible subtrees update live; identity-compatible clone nodes are patched in place instead of
being disconnected and recreated. An item-level separator takes precedence when added, and the
shared separator returns when the override is removed. The first visible item in the default
slot never renders a leading separator, including after an item moves between trails. An item's default slot is
its label; `start`/`prefix` and `end`/`suffix` are the two upstream adornment vocabularies, and
`separator` overrides the `/` fallback.

**CSS parts:** breadcrumb `base` and `breadcrumb` are aliases on the same `<nav>`; `list` is the
`role="list"` flex row wrapping the slotted items; item `base` (the `<a>`, `<button>`, or current
`<span>`), `label`,
`separator`, and the alias pairs `start`/`prefix` and `end`/`suffix`.
Interactive link/button bases retain a 24px minimum target in both axes even with empty content;
the inert current-page label remains content-sized.

**Themeable custom properties:** `--lr-breadcrumb-current-font-weight` (default `var(--lr-font-weight-semibold)`;
`inherit` matches the siblings) — font weight of the current-page item. `--lr-breadcrumb-current-color` (default
`var(--lr-color-text-quiet)`) — text color of the current-page item (`current`/`aria-current="page"`).
It is an inline `var()` fallback at the point of use rather than a `:host` declaration, so it can be
set on the item, on `<lr-breadcrumb>`, or on any ancestor above the trail:
`::part(base)[aria-current='page']` is invalid CSS (Shadow Parts forbids an attribute selector after
`::part()`).
`--lr-breadcrumb-item-active-bg` independently themes a non-current link/button's pressed fill
(default `color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))`). `--lr-breadcrumb-item-color` (default
`var(--lr-color-text)`) colours a non-current link or button; an item keeps an authored `role` and
gets `role="listitem"` only when none is set.

**Additional API surface:**

- `part="separator"` — Decorative separator shown before non-first items.
