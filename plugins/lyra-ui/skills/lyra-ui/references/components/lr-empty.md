<!-- GENERATED from llms/overlays/lr-empty.md -->

# `lr-empty`

- **Import** `import '@aceshooting/lyra-ui/components/lr-empty.js';` (stable alias, registers tag)
- **Class** `LyraEmpty`, unregistered from `@aceshooting/lyra-ui/components/overlays/empty/empty.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-empty`

First-party "no data" state (no Web Awesome equivalent).

Removing `heading` or `description` safely omits that text; explicit empty values remain empty and
later values restore the corresponding content.

**Properties:**

- `heading: string = ''`
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`, reflected) — `1`–`6` expose
  either the string heading or rich `heading` slot at that semantic level; invalid untyped values
  retain level 3, while `none` keeps the visible text without heading semantics
- `description: string = ''`
- `size?: LyraSize` (reflected, unset by default) — density on the library's one size ladder,
  `'2xs'|'xs'|'s'|'m'|'l'|'xl'` or `'small'|'medium'|'large'`. `s` and the steps below it select the
  compact density — tighter, left-aligned rendering (less padding, a lighter heading weight) for
  use inside a constrained space like a widget body or table cell; `m` and above keep the
  centered/spacious full-page default, and leaving it unset keeps that default. An
  unsupported value normalizes to unset and removes the attribute.
- `announce: boolean = false` (reflected) — announces the heading and description this empty state
  already carries when it first mounts, through the same shared light-DOM polite sink later changes
  use. Set it where the empty state replaces a result set the user just asked for; leave it unset
  for an empty state that is part of the page being loaded. See the first "Known gotchas" bullet

**Methods:** `focusHeading(options?: FocusOptions): boolean` — moves focus to the rendered heading,
for a router or view swap that focuses the new screen's heading. A slotted heading element (`h1`–`h6`
or `role="heading"`) is focused itself, gaining `tabindex="-1"` only when it has no `tabindex` and
is not natively focusable; otherwise the shadow `heading` part is focused (it keeps the
`tabindex="-1"` it gains, stays out of Tab order, and paints no outline). Returns `false`, moving no
focus, when no heading is rendered or focus cannot land.

**Events:** none.

**Slots:** default (icon/illustration), `heading` (rich heading content, overrides the `heading`
attribute; a slotted `h1`–`h6` or `role="heading"` element owns the semantics, so the neutral
`<div part="heading">` wrapper drops its own heading role instead of nesting one heading in
another), `description` (rich description content, overrides the `description` attribute),
`actions` (buttons/links below the description)

**CSS parts:** `base`, `icon`, `heading`, `description`, `actions`

**Themeable custom properties:** `--lr-empty-icon-color` (default `--lr-color-text-quiet`) colours
the icon or illustration; `--lr-empty-padding` (default `--lr-space-l` — padding at the
default density), `--lr-empty-gap` (default `--lr-space-s` — gap between the icon, heading, and
description at the default density), `--lr-empty-icon-size` (default `--lr-font-size-3xl` — icon
size at the default density), `--lr-empty-compact-icon-size` (default `--lr-font-size-m` — icon
size at the compact density),
`--lr-empty-compact-align` (compact density only; defaults preserve
the existing `flex-start` cross-axis and `start` text alignment, and `center` centers both),
`--lr-empty-compact-padding` (default `--lr-space-xs` — padding used at the compact density),
`--lr-empty-compact-gap` (default `--lr-space-2xs` — gap between the icon, heading, and description
at the compact density), `--lr-empty-compact-font-size` (compact density only; unset by default —
it falls back to `--lr-empty-heading-font-size`, and the compact heading keeps its ordinary
inherited font size while both are unset),
`--lr-empty-heading-font-size` (every density; unset with no fallback, so the heading inherits),
`--lr-empty-heading-font-weight` (every density; unset, semibold at the default density and
`var(--lr-font-weight-normal)` at the compact density), `--lr-empty-heading-color` (default
`var(--lr-color-text)`), `--lr-empty-description-color` (default `var(--lr-color-text-quiet)`),
`--lr-empty-description-font-size` (default `var(--lr-font-size-md-sm)`),
`--lr-empty-description-line-height` (default `inherit`), and
`--lr-empty-description-max-inline-size` (default `100%`),
all applied at every `size` so a quieter empty state needs no `::part()` rule, plus shared tokens (`--lr-space-2xs/-xs/-s/-l`,
`--lr-color-text-quiet/-text`).

**Optional peer deps:** none.

```html
<lr-empty
  heading="No results"
  heading-level="2"
  description="Try a different search."
>
  <svg slot="" ...></svg>
  <!-- default slot: any icon/illustration -->
  <div slot="actions"><button>Clear filters</button></div>
</lr-empty>
<lr-empty
  size="s"
  heading="No results"
  description="Try a different search."
  style="--lr-empty-compact-align: center"
></lr-empty>
```

**Known gotchas:**

- Initial content and reconnect state—including property changes made while detached—stay silent
  unless `announce` is set, which announces the heading/description present at first mount once,
  through the same sink and the same exclusions as a later change. `announce` is read once, so a
  later reconnection or adoption stages the existing content again rather than replaying it.
  Later meaningful heading and description changes are appended to Lyra's shared light-DOM polite
  announcement sink. Default-slot illustrations, action-slot controls, nested hidden/inert/
  `aria-hidden="true"` content, updates under a hidden/CSS-hidden composed ancestor, and mutations
  that leave the accessible text unchanged are excluded;
  a `visibility:hidden|collapse` wrapper suppresses its own text but not a descendant that restores
  `visibility:visible`;
  nested forwarding slots contribute their flattened assigned heading/description text instead of
  fallback content, and later assignment plus assigned-node text/style/visibility changes are
  observed without turning initial distribution into a live update;
  a host `aria-label` names the host but does not replace that visible update text;
  the shadow `[part="base"]` remains ordinary visible content rather than a shadow-root live region.
  Remove any host `role="status"`/`role="alert"` hand-added as a workaround once it is
  set — otherwise the initial text is announced twice, through the native role and again through
  the shared sink.
- Note: correctly works around the classic `:empty`-pseudo-class trap (a wrapper with a `<slot>`
  inside can never match `:empty`) by tracking real flattened slot content in JS, including a bare
  non-whitespace text node such as an emoji as default icon content —
  `lr-table` reuses this component for its own empty-rows state.

---
