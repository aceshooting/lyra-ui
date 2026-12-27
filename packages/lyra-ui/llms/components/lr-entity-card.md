<!-- GENERATED from llms/retrieval/lr-entity-card.md -->

# `lr-entity-card`

- **Import** `import '@aceshooting/lyra-ui/components/lr-entity-card.js';` (stable alias, registers tag)
- **Class** `LyraEntityCard`, unregistered from `@aceshooting/lyra-ui/components/retrieval/entity-card/entity-card.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecated property** `withoutFocusButton` / `without-focus-button` since `unreleased`; use property `without-focus`; removal not before `41.0.0` — Action-hiding booleans omit the redundant -button suffix.
- **Optional peers** none
- **Themeable via** 14 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-entity-card-bg`, `--lr-entity-card-compact-gap`, `--lr-entity-card-compact-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-entity-card`

Property values are read as own data; nested objects and null-prototype values format through the bounded value formatter. At most 500 properties render; a longer set adds a localized `limit` part notice. `.strings` overrides reach every composed child.

A dossier card for one knowledge-graph entity: type badge, description, key/value property rows,
degree, community chip, plus a built-in "focus in graph" action. Never fetches or focuses a graph
itself — `lr-entity-select` is a request a host routes into `lr-graph`'s own
`focusNode(id, options?)`.

The host `aria-level` attribute overrides the internal title heading live. Changing or removing it
updates that heading without another property change; omission, an empty or an out-of-range override
uses level 3. `headingLevel?: LyraHeadingLevel` (attribute `heading-level`, `'1'`-`'6'` or `'none'`)
is the spelling the other retrieval panels use and wins whenever it is set; `'none'` keeps the
visible title without heading semantics.

**Properties:**

- `entity: LyraEntity | null = null` (attribute: false) — `LyraEntity { id: string; label: string;
type?: string; description?: string; properties?: Record<string, string | number>; degree?:
number; communityId?: string }`; field names deliberately mirror `lr-graph`'s `LyraGraphNode`
  additions, so a graph node adapts into a `LyraEntity` with no mapping table; `null` renders the
  empty state
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — the same `lr-graph.nodeTypes`/
  `lr-graph-legend.types` entry shape, resolving `entity.type` to a label/color for the badge
- `communityLabel: string = ''` (attribute `community-label`) — override text for the community chip
- `withoutFocus: boolean = false` (attribute `without-focus`, reflected; legacy
  `withoutFocusButton` / `without-focus-button` deprecated) — hides the built-in
  focus action, for pages with no graph.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and row gap for dense contexts (a dossier rendered in a
  sidebar, a result list) — the same convention as this component's sibling `lr-community-card`.
  Purely a density knob: the border and background stay. `m` (the default) and larger keep the full
  card padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled, padded box;
  `'plain'` removes the border, background, padding and corner radius, so a card nested inside a
  container that already draws a border doesn't double it. `plain` wins over the dense `size` tier
  when both are set — there is nothing left to tighten. The exported alias `EntityCardAppearance` is retained as a
  name for the same union.

**Events:** `lr-entity-select` (`detail: { entityId }`, the built-in focus button was activated).

**Slots:** default (extra body content below the property rows, e.g. a `lr-neighbor-list`),
`actions` (extra header actions alongside the built-in focus button).

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `header`, `type-badge`, `title` (`role="heading" aria-level="3"` by default),
`description`, `properties`, `property` (one key/value row), `degree`, `community`, `actions`,
`focus-button`, `limit` (localized `role="note"` notice shown when `properties` has more than 500
entries), `empty` (shown when `entity` is `null`).

**Themeable custom properties:** `--lr-entity-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, the companion to the dense `size` tier's levers below;
`frame='plain'` still drops the fill entirely. `--lr-entity-card-compact-padding` (default
`var(--lr-space-s)`) — `[part='base']`'s padding while `size` is `s` or smaller;
`--lr-entity-card-compact-gap` (default `var(--lr-space-xs)`) — the gap between `[part='base']`'s
rows at that size. Both apply only in the dense tier, so a dense card can be tuned without re-pointing shared spacing tokens for
everything else. Otherwise shared tokens; a data-driven `entity.type` color is applied as
sanitized inline `--lr-badge-*` overrides on the type badge only (the one "type color is
data-driven by design" exception this library already grants graph nodes) — every other color comes
from tokens.

**Optional peer deps:** none.

```html
<lr-entity-card id="card"></lr-entity-card>
<script>
  document.getElementById("card").entity = {
    id: "e1",
    label: "Ada Lovelace",
    type: "person",
    description: "Mathematician",
    properties: { born: 1815 },
    degree: 4,
  };
  document
    .getElementById("card")
    .addEventListener("lr-entity-select", (e) =>
      graph.focusNode(e.detail.entityId)
    );
</script>
```

**Known gotchas:**

- The type badge's data-driven background uses a 12% quiet-tint mix against
  `--lr-color-surface`, while its text continues to use `--lr-color-text`. Treat the percentage as
  an implementation detail; override the documented nested badge properties together when a
  product palette needs a different contrast-qualified treatment.
- A blank `entity.id` renders the empty state. Blank/later duplicate `types[].id` entries cannot
  become badge lookup owners.

---
