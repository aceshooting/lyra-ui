<!-- GENERATED from llms/retrieval/lr-memory-panel.md -->

# `lr-memory-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-memory-panel.js';` (stable alias, registers tag)
- **Class** `LyraMemoryPanel`, unregistered from `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 20 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `expand-toggle`: `--lr-memory-panel-expand-toggle-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-memory-panel`

Agent working-memory surface: short-term context and long-term memories, each with confidence and
optional grounding provenance, and add/remove/forget actions gated behind an explicit confirmation.
Composes `lr-provenance-panel` (per-item provenance, behind a disclosure toggle) and `lr-confirm-bar`
(every confirmation). The default entry registers each on first use: the provenance panel when a
disclosure first opens, the confirmation bar when a confirmation first starts. For server-rendered
markup of those states, import their entries before rendering.

**Properties:**

- `shortTerm: LyraMemoryItem[] = []` / `longTerm: LyraMemoryItem[] = []` (both attribute: false) —
  `LyraMemoryItem { id: string; text: string; confidence?: number; provenance?: LyraProvenance }`
  (exported here). `text` renders as plain text. `confidence` is 0–1; omit it and the confidence
  indicator is omitted entirely rather than showing 0%/unknown. `provenance` reuses
  `lr-provenance-panel`'s own `LyraProvenance` shape verbatim (`{ entities?; relationships?;
communities?; chunks? }`); omit it and the disclosure toggle is omitted entirely. Both arrays are
  controlled and never mutated here — approving an action only fires the matching event. Assign a new array to update; mutating an array and assigning it again does not.
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — readonly `{ id: string; label: string; color?: string;
shape?: 'circle' | 'square' | 'diamond' }`, forwarded verbatim to every expanded item's
  `lr-provenance-panel`
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  confidence-tier boundaries (reusing `lr-citation-badge`'s high/medium/low confidence vocabulary and
  success/warning/danger tones), also forwarded as the provenance relevance tiers
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — semantic level of the
  section headings; `'none'` keeps the visible text without heading semantics.
- `label?: string` — fallback name for the stable overall group; omission uses the localized memory
  panel label. A non-empty host `aria-label` makes the host the sole overall owner; an explicitly
  empty host label stays empty
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens each `item`'s padding; `m` and larger keep the full padding. A removed or unrecognized value falls back to `m`.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps each memory item's bordered, filled box; `'plain'` removes the border, background and corner radius from every `item`, for use inside an already-bordered container. A removed or unrecognized value falls back to `card`.

Each memory list is canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before empty state, focus/disclosure state, confirmations, counts,
rendering, or actions. Rows whose `text` is missing, nonstring, blank, or whitespace-only are also
omitted without hiding later valid memories.

At most 500 items per section render as `item` rows; a section's list past that length renders a
localized `limit` notice after that section's list rather than mounting an unbounded number of rows.
Short-term Add and Remove actions share one Tab stop. Inline arrows switch between the two actions,
and Up/Down and Home/End move between rows within the current column. Long-term Remove actions share
one Tab stop and use the same row keys. Expand buttons remain reachable by Tab.
A sole promotion button uses the visible `memoryPanelAdd` label as its accessible name. When
several promotion buttons are present, each name starts with that label and includes the item's
text. Repeated or visually blank text adds a row number using `memoryPanelAddPosition` with
`{index}`. `memoryPanelAddWithContext` with `{label}` continues to supply the accessible
description. Scope exact-name queries to the memory row or match the full action-plus-item name.

**Events:**

- `lr-add` (`detail: LyraMemoryAddDetail` = `{ memory: LyraMemoryItem }`) — a pending "promote to
  long-term" was approved; the short-term item as-is. Only offered on short-term items.
- `lr-remove` (`detail: LyraMemoryRemoveDetail` = `{ memoryId: string; scope: 'short-term' | 'long-term' }`)
  — a pending per-item removal was approved. Offered on every item.
- `lr-forget` (`detail: null`) — the pending "forget all long-term memories" bulk action was
  approved. Only rendered while `longTerm` is non-empty.
- `lr-retrieval-disclosure-change` bubbles from the memory panel with readonly `kind`, `expanded`,
  `memoryId` and `scope`. A nested provenance disclosure includes `section`, plus `chunkId` when
  `kind` is `'chunk'`. The panel no longer dispatches `lr-toggle`; a
  former listener narrows on `detail.kind` and reads `memoryId` and `scope` for the owning row.
- The expanded item's other `lr-provenance-panel` events cross the panel and are part of its
  typed event map: `lr-entity-select`,
  `lr-entity-open`, `lr-drill` and `lr-relation-activate` (details as on
  `lr-provenance-panel`). The owning `[part="item"]` — `data-id`, `data-scope` — is on the
  event's `composedPath()`.
- `lr-chunk-open` is re-emitted by the memory panel with the owning memory added:
  `detail: { memoryId, scope, chunkId, sourceId, anchor? }` (readonly).

```ts
memoryPanel.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
  if (detail.kind === 'chunk') console.log(detail.scope, detail.memoryId, detail.chunkId);
});
```

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `empty` (the all-empty `lr-empty`, shown when both lists are empty),
`section` (one of the two, carries `data-scope`), `section-header`, `heading` (a section's visible
heading text), `section-empty`, `list` (`role="list"`, omitted while that section is empty), `item`
(`role="listitem"`, carries `data-id`/`data-scope` and a stable `tabindex="-1"` so focus has
somewhere to land after a confirmation resolves), `item-row`, `item-text`, `confidence` (carries
`data-tone`; omitted when `confidence` is unset), `expand-toggle` / `item-body` (both omitted when
`provenance` is unset; `item-body` is `hidden` while collapsed and mounts its `lr-provenance-panel`
only while expanded), `item-actions`, `add-button`,
`remove-button`, `forget-all-button`, `forget-all-confirm` (the `lr-confirm-bar` that replaces
`forget-all-button` while the bulk confirmation is pending), `limit` (localized notice shown when a
section's items exceed the 500-item render ceiling).

**Keyboard/focus contract:** activating an action from the keyboard replaces that control with an
`lr-confirm-bar`, and focus moves into the bar (landing on Deny, the safe action) rather than
falling to `<body>` when the control unmounts. Cancelling — Escape or Deny — returns focus to the
control the confirmation replaced: the row's own action for a per-item confirmation, and
`forget-all-button` for the bulk one. This holds through a controlled `shortTerm`/`longTerm`
replacement that closes an open confirmation, unless focus has meanwhile moved to another control.
Escape only stops propagating when it actually closed a confirmation, so it never blocks an
enclosing dialog for nothing; an Escape that ends IME composition, carries Alt/Ctrl/Meta or was
already `preventDefault()`ed does not cancel, and arrow roving likewise ignores an already-handled
key. Disconnecting closes an open confirmation. `.strings` reaches the composed confirmation bars
and provenance panels.

**Themeable custom properties:** `--lr-memory-panel-confidence-success-color` (default
`var(--lr-color-success)`), `--lr-memory-panel-confidence-warning-color` (default
`var(--lr-color-warning)`), `--lr-memory-panel-confidence-danger-color` (default
`var(--lr-color-danger)`) — text color of an item's `confidence` indicator, one per confidence
tier (`high`/`medium`/`low` against `thresholds`, the same tiering `lr-chunk-inspector` uses for
its score bar). Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- At most one confirmation is pending at a time — starting a new action (same item or not) silently
  cancels whichever confirmation was already open.
- `remove` (one item, either list) and `forget` (the whole long-term list) are deliberately distinct
  actions; there is no per-item forget and no bulk remove.

**Pointer-state tokens:** `--lr-memory-panel-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-memory-panel-button-active-bg` for the add, remove and forget-all buttons; `--lr-memory-panel-expand-toggle-hover-bg` (default `transparent`) and `--lr-memory-panel-expand-toggle-active-bg` for the expand toggle.

---
