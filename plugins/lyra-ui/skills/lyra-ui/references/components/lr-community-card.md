<!-- GENERATED from llms/retrieval/lr-community-card.md -->

# `lr-community-card`

- **Import** `import '@aceshooting/lyra-ui/components/lr-community-card.js';` (stable alias, registers tag)
- **Class** `LyraCommunityCard`, unregistered from `@aceshooting/lyra-ui/components/retrieval/community-card/community-card.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-community-card-bg`, `--lr-community-card-compact-gap`, `--lr-community-card-compact-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-community-card`

A cluster/community summary card (GraphRAG community report): label, LLM summary excerpt, member
count, member chips with overflow, and a drill-in action. Doesn't own community rendering on the
graph or membership fetching — `lr-drill` asks the host to load members/subgraph.

**Properties:**

- `community: LyraCommunity | null = null` (attribute: false) — `LyraCommunity { id: string; label:
string; summary?: string; memberCount?: number }`; `memberCount` is a non-negative safe-integer
  total for paged data and is authoritative only when it is at least `members.length`; a smaller or
  invalid total cannot contradict the known rendered records; `null` renders the empty state
- `members: LyraEntity[] = []` (attribute: false) — rendered as chips, up to `maxMembers`
- `maxMembers: number = 8` (attribute `max-members`) — remaining members collapse into a "+N"
  overflow chip
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) omits the summary excerpt and member chips, and tightens `[part='base']`'s
  padding/gap — same convention as the sibling `lr-entity-card`'s `size`.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property this component's sibling `lr-entity-card`
  carries. `'card'` (the default) keeps the bordered, filled, padded box; `'plain'` removes the
  border, background, and padding, so a card nested inside a container that already draws a border
  doesn't double it. The exported alias `CommunityCardAppearance` is retained as a name for the same
  union.

**Events:** `lr-drill` (`detail: { communityId }`, the drill button, header, or overflow chip — all three
mean "show me this whole community"), `lr-entity-select` (`detail: { entityId }`, a member chip was
activated).

**Slots:** `actions` — extra header actions alongside the built-in drill button.

The host `aria-level` attribute overrides the title heading level live; removing it restores 3, and
an out-of-range value uses 3. `headingLevel?: LyraHeadingLevel` (attribute `heading-level`,
`'1'`-`'6'` or `'none'`) wins whenever it is set; `'none'` keeps the title button without heading
semantics.

**CSS parts:** `base`, `header`, `title` (`role="heading" aria-level="3"` by default, wrapping a `<button>`),
`member-count`, `summary` and `members` (both omitted while `size` is `s` or smaller), `member`,
`overflow` (the "+N" chip button), `drill-button`, `actions`, `empty` (shown when `community` is
`null`), `limit` (localized notice shown when `members` or `community` exceeds the collection input limit).

**Themeable custom properties:** `--lr-community-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, so a panel retinting its `lr-entity-card`/`lr-source-card`
siblings can retint this card with it; `frame='plain'` still drops the fill entirely.
`--lr-community-card-compact-padding` (default `var(--lr-space-s)`) and
`--lr-community-card-compact-gap` (default `var(--lr-space-xs)`) — `[part='base']` padding/gap
while `size` is `s` or smaller. Otherwise shared tokens.

**Optional peer deps:** none.

```html
<lr-community-card></lr-community-card>
<script>
  document.querySelector("lr-community-card").community = {
    id: "c1",
    label: "Early computing pioneers",
    summary: "A cluster of 19th-century mathematicians and engineers.",
    memberCount: 12,
  };
</script>
```

**Known gotchas:**

- `memberCount` (not `members.length`) is the authoritative displayed count whenever it's larger —
  useful when the host sends only a preview slice of members alongside the real total.
- A blank community id renders the empty state. Members with blank ids and later duplicates are
  omitted first-wins before count fallback, overflow, rendering, or events.

---
