<!-- GENERATED from llms/agent-tools/lr-result-card.md -->

# `lr-result-card`

- **Import** `import '@aceshooting/lyra-ui/components/lr-result-card.js';` (stable alias, registers tag)
- **Class** `LyraResultCard`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/result-card/result-card.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-result-card-bg`; `body`: `--lr-result-card-compact-body-gap`, `--lr-result-card-compact-body-padding`; `header`: `--lr-result-card-border-color`, `--lr-result-card-compact-header-gap`, `--lr-result-card-compact-header-padding`
- **Documented with** `lr-result-field` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-result-card` / `lr-result-field`

A small, tightly-coupled pair giving any custom `lr-tool-result-view` renderer (registered via
`registerToolRenderer()` in `../tool-result-view/registry.js`) a consistent "small bordered card +
label/value row" visual language, without each one hand-rolling its own box. Neither component has
any code dependency on the tool-result-view registry itself — they're generically usable anywhere a
small card/field shell is useful.

Removing `heading` or a result field `label` hides that text while preserving the card actions and
field value.

### `lr-result-card`

A small bordered card shell. Purely visual, with no state of its own beyond slot-presence tracking.

**Properties:**

- `heading: string = ''` — small heading for the card. Leave unset for an untitled card (e.g. a bare
  block of `lr-result-field` rows with no natural heading).
- `headingLevel: LyraHeadingLevel = 'none'` (attribute `heading-level`) — semantic level of
  `[part="heading"]`. The default `none` keeps it a plain label; `1`–`6` also exposes it to heading
  navigation at that level (`role="heading"` with `aria-level`).
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the header/body padding for dense contexts (a card rendered as a row in a
  transcript or result list), same convention as `<lr-agent-run>`'s own `size`; `m` and larger keep
  the full padding. Purely a density knob: the border and background stay, so use `frame="plain"`
  instead to drop the chrome entirely. When both are set, plain leaves the dense padding and gaps
  intact.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property `<lr-agent-run>`/`<lr-card>` carry. `'card'`
  (the default) keeps the bordered, filled box. `'plain'` removes the border, background, and corner
  radius, so a card nested inside a host frame that already draws a border (e.g.
  `<lr-tool-result-view>`'s own chrome) doesn't double it. Plain controls only the chrome; the
  dense `size` tier's padding and gaps still apply when both are set. The exported alias `ResultCardAppearance` is
  retained as a name for the same union.
- `withActions: boolean = false` (attribute `with-actions`, reflected) — explicit first-render
  presence hint for the `actions` slot. Client-only markup normally does not need it because the
  component detects assigned actions during upgrade; set it before both server and browser first
  render when an actions-only header must be present in the no-JavaScript response and reused by
  hydration.

**Events:** none.

**Slots:** default (the card body — typically one or more `lr-result-field` rows, though any
content is accepted), `actions` (small header controls, e.g. a copy button, rendered alongside the
heading).

**CSS parts:** `base` (outer bordered container), `header` (present in the DOM at all times so a
later `slotchange` on `actions` is still observed, but `hidden` whenever there's no `heading` and no
`actions` content), `heading` (truncates with an ellipsis when it overflows; carries its own native
`title` attribute — the full string — so hovering the truncated text reveals it via the browser's
default tooltip, scoped to just this element rather than the whole card), `actions` (`hidden`
whenever the slot has no assigned content), `body`.

**Themeable custom properties:** `--lr-result-card-compact-header-padding` (default
`var(--lr-space-xs)`) — `[part="header"]` block/inline padding while `size` is `s` or smaller;
`--lr-result-card-compact-header-gap` (default `var(--lr-space-xs)`) — gap between
`[part="header"]`'s heading and actions at that size, one step tighter than the regular
`--lr-space-s`; `--lr-result-card-compact-body-padding` (default `var(--lr-space-xs)`) —
`[part="body"]` padding at that size; `--lr-result-card-compact-body-gap` (default
`var(--lr-space-2xs)`) — gap between `[part="body"]`'s children at that size, one step tighter
than the regular `--lr-space-xs`. The two gap knobs mean the dense tier tightens interior spacing,
not only the padding box.
`--lr-result-card-bg` (default `var(--lr-color-surface)`), `--lr-result-card-border-color`
(default `var(--lr-color-border-subtle)`) and `--lr-result-card-radius` (default `var(--lr-radius-container)`) retune
the card chrome without a `::part(base)` override. The border-color hook also colors
`[part="header"]`'s divider, so a retuned card doesn't strand a mismatched interior rule;
`frame="plain"` still drops the outer chrome and that divider.
Plus shared tokens — `--lr-space-2xs`/`-xs`/`-s`, `--lr-color-border-subtle`,
`--lr-color-surface`/`-text`, `--lr-radius-container`.

### `lr-result-field`

A single label/value row — e.g. "Status: 200 OK" or "Duration: 340ms" — rendered as a dense
"label: value" line by default, matching the compact, small-card presentation this pair exists for.

**Properties:**

- `label: string = ''` — the field name, e.g. "Status". Leave unset to render a value with no label.
- `value: string = ''` — plain-text value, e.g. "200 OK". Ignored once the default slot carries real
  content.

**Events:** none.

**Slots:** default — rich value content (e.g. a `lr-chip` status badge, or a plain text override),
taking precedence over `value` whenever it has any assigned content. "Real content" means any
assigned _element_ (even one with no text of its own, like an attribute-driven status badge) or any
non-whitespace text node — both a rich slotted badge and a plain-text override are caught.

**CSS parts:** `base` (row container), `label` (including its trailing colon), `value` (wrapper
around either the slotted content or the plain `value` text).

**Themeable custom properties:** shared tokens only — `--lr-space-xs`, `--lr-color-text`/
`-text-quiet`, `--lr-font`, `--lr-font-size-sm`, `--lr-line-height-1-4`.

**Optional peer deps:** none (either component).

```html
<lr-result-card heading="Weather">
  <lr-result-field label="Status" value="200 OK"></lr-result-field>
  <lr-result-field label="Duration" value="340ms"></lr-result-field>
  <lr-result-field label="Provider">
    <lr-chip variant="success">OpenWeather</lr-chip>
  </lr-result-field>
</lr-result-card>
```

**Known gotchas:**

- `HTMLElement.textContent` read on a shadow-DOM wrapper containing a `<slot>` does NOT include the
  slot's assigned/projected light-DOM content — only literal fallback children of the `<slot>` tag
  itself (there are none here). Reading `[part="value"]`'s own `.textContent` yields an empty value
  even when slotted content is rendering correctly; use the slot's
  `assignedNodes()`/`assignedElements()` instead.

---
