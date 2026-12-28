<!-- GENERATED from llms/layout/lr-drilldown-panel.md -->

# `lr-drilldown-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-drilldown-panel.js';` (stable alias, registers tag)
- **Class** `LyraDrilldownPanel`, unregistered from `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutFocusButton` / `without-focus-button` since `unreleased`; use property `without-focus`; removal not before `41.0.0` — Action-hiding booleans omit the redundant -button suffix.
- **Optional peers** none
- **Themeable via** 17 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-drilldown-panel`

Controlled navigation shell from a chart or table datum to related evidence, documents, entities,
or agent runs. It renders a breadcrumb path and delegates the effective category to existing
source-card, document-preview, and entity-card primitives.

**Properties:**

- `path: readonly LyraDrilldownNode[] = []` (attribute: false) — host-owned breadcrumb trail. Each
  node uses `nodeId` and may carry readonly `evidence`, `documents`, and `entities` collections.
  Evidence records use `evidenceId`, documents use `documentId`, and entities use `entityId`.
  When any update (a path change, a category switch, a removed `runs` slot, a shrinking page)
  removes or disables the focused control, focus moves once the composed children have settled: to
  the current crumb for the breadcrumb, the active tab for the tab strip, else the first focusable
  control in the content, else the panel itself. Focus a listener already moved outside the panel is
  left alone. A revoked proxy anywhere in the path reads as an empty collection. Reassigning the
  same array reference after mutating it in place is ignored; assign a new array to update the path.
- `activeCategory: LyraDrilldownCategory | '' = ''` (attribute `active-category`, reflected) —
  controlled category authority. Empty or unavailable values resolve to the first populated
  category without mutating the property; an unknown value is stored as `''` and a present attribute
  is rewritten to `''`. A tab interaction emits a change request; the host
  accepts it by assigning `event.detail.category`.
- `types: readonly LyraNodeTypeStyle[] = []` (attribute: false) — shared node-type badge styles
  forwarded to composed entity cards. The shape is structurally identical to the graph/entity
  node-style vocabulary. Reassigning the same array reference after mutating it in place is
  ignored; assign a new array to update type styles.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the nested tab group or
  sole category region. `null` leaves a tab strip unnamed and falls back to the sole category
  label; an explicit empty string is preserved. A non-empty host `aria-label` attribute wins over an
  empty property.
- `communityLabel: string = ''` (attribute `community-label`) and
  `withoutFocus: boolean = false` (attribute `without-focus`, reflected; legacy
  `withoutFocusButton` / `without-focus-button` deprecated) — forwarded to active
  entity cards; `without-focus` hides each card's built-in focus action.

Structured inputs cross a realm-neutral schema boundary. The component clones and freezes all
accepted records, nested arrays, and entity property maps; ignores accessors, malformed records,
whitespace-unstable identities, and later duplicate IDs; and bounds the retained model to 256 path
nodes, 1,000 records per category, 256 type styles, and 128 entity properties. A localized range
under `limit` truthfully reports source input omitted by a ceiling; a path whose bounded tail holds
no valid node renders the empty state and announces no range. An entity whose properties are cut has
its own `limit` note.

The host's `strings` overrides are forwarded to the composed breadcrumb, tab group, source cards,
document previews and entity cards, so one `.strings` assignment reaches their messages too.

Only the effective category's child components are mounted, and each child's module (source card,
document preview, entity card) loads the first time its category renders, so a drilldown that never
shows one never fetches it. Each category is paged eight records
at a time, with a localized `start–end of total` summary and Previous/Next controls; a page change
announces the new range politely, and the pressed button hands focus to its partner when it disables
itself on the first or last page. Consequently an
active document category owns at most eight simultaneous `lr-document-preview` lifecycles (and at
most eight of that viewer's individually byte-capped text resources); hidden categories own no
preview fetches. Paging, path replacement, category changes, and disconnect remove obsolete
previews, which abort their owner-realm requests. The embedded tab group uses manual activation so
arrowing across tabs does not request expensive categories until Enter/Space commits.

**Events:**

- `lr-drilldown-navigate` — frozen `{ nodeId, index }`; a request only, never a `path` mutation.
- `lr-drilldown-category-change` — frozen `{ nodeId, category, previousCategory }`; a controlled
  request only.
- `lr-drilldown-evidence-expand`, `lr-drilldown-evidence-open`,
  `lr-drilldown-document-download`, `lr-drilldown-document-render-error`,
  `lr-drilldown-document-highlight-activate`, and `lr-drilldown-entity-activate` — correlated
  wrapper events carrying the current `nodeId` and the relevant `evidenceId`, `documentId`, or
  `entityId`. The document-highlight wrapper carries `{ nodeId, documentId, highlightId }`,
  preserving the preview event's domain-specific highlight identity. Raw events from owned source
  cards, previews, entity cards, and tabs (including the tab group's cancelable
  `lr-tab-group-select-request`, so an ancestor cannot veto a category request) are contained;
  events from consumer-owned `runs` slot content continue bubbling normally.

`--lr-drilldown-panel-gap` controls spacing between the breadcrumb and content (default `var(--lr-space-m)`).
`--lr-drilldown-panel-category-gap` spaces category entries (default `var(--lr-space-s)`).
`--lr-drilldown-panel-pagination-gap` spaces the page controls (default `var(--lr-space-xs)`).

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**Slots:** `runs`. **CSS parts:** `load-error`, `base`, `breadcrumb`, `breadcrumb-item`, `breadcrumb-button`,
`tabs`, `category`, `content`, `evidence-item`, `document-item`, `entity-item`, `pagination`,
`pagination-summary`, `previous-button`, `next-button`, `limit`, `empty`.

**9.0 migration:** the generic `Drilldown*` authoring types are now `LyraDrilldown*`. Replace node
`id` with `nodeId`, evidence `id` with `evidenceId`, document `id` with `documentId`, entity `id`
with `entityId`, and read `lr-drilldown-navigate.detail.nodeId`. Hidden category DOM is no longer
eagerly present; query the source data or accept `lr-drilldown-category-change` before accessing
that category's composed children.
