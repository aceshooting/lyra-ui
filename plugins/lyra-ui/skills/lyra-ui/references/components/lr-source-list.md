<!-- GENERATED from llms/retrieval/lr-source-list.md -->

# `lr-source-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-source-list.js';` (stable alias, registers tag)
- **Class** `LyraSourceList`, unregistered from `@aceshooting/lyra-ui/components/retrieval/source-list/source-list.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 4 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `header`: `--lr-source-list-compact-header-padding`, `--lr-source-list-header-hover-bg`; `list`: `--lr-source-list-compact-gap`, `--lr-source-list-compact-list-padding`
- **Documented with** `lr-source-card` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-source-list` / `lr-source-card`

A collapsible "Sources" panel for one chat message (`lr-source-list`) that groups a set of
`lr-source-card` entries. First-party invention (no Web Awesome equivalent). Cards are meant to be
direct light-DOM children of the list (plain composition — no `.items` array prop, the same shape
`<lr-multi-split>`'s panels take), though `lr-source-card` renders and functions fine standalone.

### `lr-source-list`

A list writes item roles onto its children only while connected. A slotted card whose `source-id` was removed reports `itemId: ''` and its `lr-toggle` is still contained.

**Properties:**

- `expanded: boolean = false` (reflected) — whether the card list is currently shown. Starts
  collapsed by default so a message's sources don't eat vertical space until asked for.
- `label?: string` — header text used when `label-plural` isn't set, e.g. `"Sources"`.
- `labelPlural: string = ''` (attribute `label-plural`) — fully consumer-built, already-pluralized
  header summary, e.g. `"3 sources"` or `"1 source"`; this component never counts or pluralizes on
  its own. Takes precedence over `label` when both are set. If neither is set, the header falls back
  to the localized `sourceListDefaultLabel` string (English default: `"Sources"`). A blank or
  non-text `label-plural` falls back to `label`, and a blank or non-text `label` to that default.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the header and list padding/gap, for a panel rendered repeatedly down a
  message transcript — same convention as this list's own slotted `lr-source-card` children's
  `size`. Purely a density knob: the outer border and surface stay, so pair it with
  `frame="plain"` to remove card chrome.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled outer
  container. `'plain'` removes that outer border, background, and corner radius so a list nested
  inside existing message chrome does not double it. Plain preserves the header/list divider and
  whichever regular or dense padding applies.

**Getters:** `sourceCount: number` — read-only, live-updated count of the currently-slotted children,
handy for building a `label-plural` string reactively, e.g. `` list.labelPlural = `${list.sourceCount} sources` ``.

**Methods:** `focus(options?)` and `blur()` move focus to or from the header.
`click()` activates the header and emits `lr-toggle` with the new `expanded` state.

**Events:** `lr-toggle` carries `{ expanded }` for the list header or `{ expanded, itemId }`
for a slotted source card's disclosure. The list re-emits one card toggle at its boundary.

**Slots:** default — `<lr-source-card>` elements, neutral `<div>`/`<span>` wrappers, or
author-owned `role="listitem"` entries. When every assigned child is one of those list-compatible
forms, `[part="list"]` supplies `role="list"` and neutral, unroled children temporarily receive
`role="listitem"`. Native controls and children with another explicit or native semantic role retain
their own semantics; their presence omits list/listitem roles rather than creating an invalid ARIA
list context. When every assigned child returns to this list-compatible allowlist, the
list/listitem semantics return. Items forwarded through a wrapper's `<slot>` count as assigned
children: they take the same roles, their author role changes are observed, and a forwarded
card's toggle is re-emitted at the list boundary.

**CSS parts:** `base` (outer container), `header` (the clickable `<button>` toggling `expanded`),
`toggle` (the chevron indicator inside the header), `list` (wrapper around the default slot, `hidden`
while collapsed).

**Themeable custom properties:** `--lr-source-list-compact-header-padding` (default
`var(--lr-space-2xs) var(--lr-space-s)`) and `--lr-source-list-compact-header-gap` (default
`var(--lr-space-2xs)`) — `[part="header"]` padding/gap while `size` is `s` or smaller;
`--lr-source-list-compact-gap` (default `var(--lr-space-2xs)`) and
`--lr-source-list-compact-list-padding` (default `var(--lr-space-s)`) — `[part="list"]` gap/padding
at that size. All four are inline `var()`
fallbacks at their point of use, so any can be set on the element or an ancestor. Otherwise shared
tokens — `--lr-color-border`, `--lr-color-surface`,
`--lr-color-text`, `--lr-color-brand` / `-brand-quiet`, `--lr-radius-container`,
`--lr-space-2xs`/`-xs`/`-s`/`-m`, `--lr-transition-interactive`, `--lr-focus-ring-*`.

**Optional peer deps:** none.

### `lr-source-card`

Removing the `source-id` attribute restores `''`, so `lr-toggle` reports `itemId: ''`; `lr-open` reports `href: undefined` once `href` is removed.

The excerpt toggle’s accessible name combines its visible localized text with the source title.

**Properties:**

- `sourceId: string = ''` (attribute `source-id`) — stable identifier matching a
  `<lr-citation-badge>` elsewhere on the page.
- `heading: string = ''` — the source's display title, e.g. a filename, rendered as the `title`
  button's text. Falls back to `"Untitled source"` when empty.
- `page?: string | number` — optional page reference, e.g. `12` or `"iv"`, rendered as-is (never
  parsed/validated as a number), appended to the title as `" — p. {page}"`. A blank string or a
  non-finite number adds no page reference.
- `href?: string` — optional URL, echoed back (unopened) in `lr-open`'s detail.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and row gap, for the dense citation lists these cards
  usually render in. Purely a density knob: the border and background stay. `m` (the default) and
  larger keep the full card padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled, padded box;
  `'plain'` removes the border, background, padding and corner radius, so a card inside a
  `<lr-source-list>` (or any container already drawing its own border/dividers) doesn't double it.
  `plain` wins over the dense `size` tier when both are set — nothing left to tighten. The title and toggle keep
  their brand color and hover underline under `plain`, since neither ever depended on the card
  chrome. Use the shared `LyraFrame` type when authoring this property.
- `disabled: boolean = false` (reflected) — turns off this card's OWN controls. The `title` button
  and the "Show more"/"Show less" `toggle` both render `disabled`, so neither one can emit `lr-open`
  or `lr-toggle` and neither remains in the tab order, and the card paints at
  `--lr-opacity-disabled` with a `not-allowed` cursor on both. The one `lr-toggle` a disabled card
  can still emit is the automatic collapse when the `full` slot empties while expanded — that
  reports a state change the card genuinely made, exactly as it does when enabled. Both buttons
  carry the native `:disabled`, so `::part(title):disabled` / `::part(toggle):disabled` restyle the
  disabled affordance from outside. Every self-rendered sub-control is
  gated, not just the primary one: a card whose title is inert but whose disclosure toggle still
  expands reads as half-broken rather than disabled. Slotted `excerpt`/`full` content stays yours
  to disable. Not form-associated, so an ancestor `<fieldset disabled>` does not cascade here.
- `aria-pressed` and `aria-current` (attributes only) — forwarded reactively onto the `title`
  button, the control that carries this card's action, the same mechanism `<lr-button>` and
  `<lr-icon-button>` use. `aria-pressed` accepts `'true' | 'false' | 'mixed'`; `aria-current`
  accepts `'page' | 'step' | 'location' | 'date' | 'time' | 'true' | 'false'`. Anything outside
  those sets is dropped rather than passed through. The `toggle` button never receives either — it
  already owns `aria-expanded` for its own disclosure state, and two conflicting state claims on
  one control is worse than one. This is what lets a single-select citation list announce which
  source is the active one.

**Methods:** `focus(options?)`, `blur()` and `click()` act on the title button; `click()` opens the
source (`lr-open`). A disabled card takes no focus and ignores `click()`.

**Events:**

- `lr-toggle` (`detail: { expanded: boolean; itemId: string }`) — the per-card "Show
  more"/"Show less" toggle was activated, or the `full` slot emptied while expanded. Unrelated to the parent `lr-source-list`'s own
  expand/collapse, which only ever hides/shows the _set_ of cards, never a single card's own content.
- `lr-open` (`detail: { sourceId: string; href?: string }`) — the title was activated. This
  component never navigates on its own (a controlled component, the same convention
  `<lr-tool-call-chip>`'s `lr-tool-call-chip-select` follows); a listener decides what "open"
  means.

**Slots:** `excerpt` (a short preview; when left empty, the `excerpt` part collapses away entirely —
its wrapper is `hidden`, not just visually empty), `full` (the complete source text/chunk, hidden
behind the "Show more"/"Show less" toggle — when left empty, no toggle renders at all; removing all
`full`-slotted content while expanded auto-collapses it back). A slot forwarded from a wrapper's
`<slot>` counts only for the content actually assigned to it, never its fallback. Server-rendered
output keeps the `excerpt` wrapper visible until the browser can tell whether it has content.

**CSS parts:** `base` (outer container), `title` (the clickable title/page heading, a `<button>`),
`excerpt` (wrapper around the `excerpt` slot, `hidden` when the slot has no assigned content), `full`
(wrapper around the `full` slot, `hidden` while collapsed), `toggle` (the "Show more"/"Show less"
button — only rendered when the `full` slot has content).

**Themeable custom properties:** `--lr-source-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, the companion to the dense `size` tier's levers below;
`frame='plain'` still drops the fill entirely. `--lr-source-card-compact-padding` (default
`var(--lr-space-xs)`) —
`[part='base']`'s padding while `size` is `s` or smaller; `--lr-source-card-compact-gap` (default
`var(--lr-space-2xs)`) — the gap between `[part='base']`'s rows at that size. Both apply only in
the dense tier, so a dense citation list can be tuned without re-pointing shared spacing tokens
elsewhere. Plus shared tokens — `--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-color-text` / `-text-quiet`, `--lr-color-brand`, `--lr-radius-container`, `--lr-space-xs`/`-s`,
`--lr-focus-ring-*`. When disabling the card moves keyboard focus onto `[part="base"]`, the base
shows an inset focus ring.

**Optional peer deps:** none.

```html
<lr-source-list label-plural="2 sources">
  <lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12">
    <span slot="excerpt">Revenue grew 12% year over year...</span>
    <span slot="full"
      >Revenue grew 12% year over year, driven primarily by...</span
    >
  </lr-source-card>
  <lr-source-card source-id="doc-2" heading="q3_notes.md">
    <span slot="excerpt">No matching full-text chunk for this source.</span>
  </lr-source-card>
</lr-source-list>
<script type="module">
  // Elsewhere, a <lr-citation-badge>'s activation handler can scroll to
  // the matching card, found by its sourceId:
  document.addEventListener("lr-citation-activate", async (e) => {
    const card = [...document.querySelectorAll("lr-source-list lr-source-card")].find(
      (candidate) => candidate.sourceId === e.detail.sourceId
    );
    if (!card) return;
    // A collapsed list hides its cards, so open it first.
    const list = card.closest("lr-source-list");
    list.expanded = true;
    await list.updateComplete;
    card.scrollIntoView({ block: "center" });
  });
</script>
```

`lr-source-list` removes the card list from the accessibility tree (not just visually hides it)
while collapsed, via the native `hidden` attribute on `[part="list"]` — a screen reader user tabbing
past the header never lands on off-screen source cards they can't currently see. Both components
track slot presence in JS state (`slottedCount` on the list, `hasFullSlot` on the card) rather than
relying on CSS `:empty`, since a `[part]` wrapper always contains a literal `<slot>` child regardless
of assigned content. The list also reconciles its count in `firstUpdated()` as a fallback for
slot-forwarding scenarios or engines that don't fire `slotchange` for content already present at
parse time; the card reads its `excerpt`/`full` presence from light DOM before its first render,
resolving forwarding slots to their assigned content, and again on every `slotchange`.

**Known gotchas:**

- `lr-source-list` does not automatically build an “N sources” plural summary: provide
  `labelPlural` when that is wanted. Its no-label fallback is localized through
  `sourceListDefaultLabel`, and a per-instance `.strings` override reaches the rendered header.
- `lr-source-card`'s own expand/collapse (`full` slot, `lr-toggle` event) is completely
  independent of the parent list's `expanded`/`lr-toggle` — collapsing the list doesn't reset an
  individual card's `fullExpanded` state, and there is no cross-talk between the two components at
  all beyond DOM nesting.
- `lr-source-card` uses `heading` for the rendered title. The native host `title` attribute remains
  an independent browser tooltip and does not update the heading.

**Pointer-state tokens:** `--lr-source-list-header-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-source-list-header-active-bg`.

---
