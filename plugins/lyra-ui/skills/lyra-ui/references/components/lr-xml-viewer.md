<!-- GENERATED from llms/viewers/lr-xml-viewer.md -->

# `lr-xml-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-xml-viewer.js';` (stable alias, registers tag)
- **Class** `LyraXmlViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 28 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `tag`: `--lr-xml-viewer-tag-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-xml-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-xml-viewer-action-bg`, `--lr-xml-viewer-action-hover-bg` and `--lr-xml-viewer-action-active-bg`.

Collapsible, copyable, `DOMParser`-based tree view for XML documents, mirroring `lr-json-viewer`'s
UX (`expand-depth`, `copyable`, structural-path-keyed expand state that survives a same-shape
`xml` reassignment) adapted for XML's own node kinds: elements with attributes, text, comments, CDATA
sections, and processing instructions, preserved in their original mixed-child source order.
Namespace-literal: qualified names render exactly as authored, with no namespace-URI-aware
matching. Every document type declaration is rejected before `DOMParser`, preventing external
entity access and browser-specific internal-entity expansion. Not `lr-json-viewer` (JS values); not `lr-html-viewer`
(sanitized _rendered_ HTML). No XPath/XSLT evaluation, no editing, no schema validation.

The registration entry also matches any extensionless MIME essence ending in `+xml` (for example
`application/atom+xml` or `image/svg+xml`), ignoring parameters, case and outer whitespace. Exact registered MIME keys retain precedence over this
fallback matcher.

Importing `components/lr-xml-viewer.js` (this component's own registration entry) loads `<lr-xml-viewer>`'s class
module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who wants
that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer-register.js`, which installs the
same registration lazily and exports `XML_VIEWER_TAG` (`'lr-xml-viewer'`) as a stable reference to
the tag it eventually registers.

**Complete provider hierarchy:** `treeSource: XmlViewerTreeSource | undefined`
(attribute: false) takes display precedence over `xml`/`src`. Invalid defined providers fail visibly;
setting `undefined` restores the current inline XML or normal URL loading. The readonly `source`
property remains the legacy text-source snapshot described below; it is not the provider input.
Assigning `xml` still performs synchronous bounded parsing while provider display is active.
Provider records themselves never enter `DOMParser` or `XMLSerializer`, and provider mode skips
`src` fetching. Legacy `maxNodes`, `maxRows` and `expandDepth` do not cap the provider's logical
domain or control its expansion. `maxHeight` constrains the source scroller, whose unset ceiling
is `var(--lr-size-20rem)`.

```ts
import type { XmlViewerTreeSource } from
  "@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer.class.js";
import type { LyraHierarchySource, LyraHierarchyQuery, LyraInspectionNode } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`XmlViewerTreeSource` is `LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>`.
Its immutable `revision` is a nonempty string or finite number. `project(request)` receives
revision, locale, abort signal, previous opaque `state` (initially `null`),
`{ search: searchQuery, hiddenKinds: [] }` and reset/toggle/reveal actions. It returns
`{ state, total, rows, focusIndex? }`, where `total` includes collapsed nodes and `rows.count`
is the complete visible preorder; both are safe nonnegative integers with `rows.count <= total`.
The nonempty state token is at most 65,536 UTF-16 units. Rows support indexed
`itemAt`/`keyAt`/`indexOfKey`, or asynchronous `read` with required `indexOfKey`; no key lookup scans
the logical hierarchy. Each row supplies unique `key`, `parentKey`, one-based `level`/`position`,
exact sibling `setSize`, `childCount`, `expanded`, `selected`, and optional
`disabled`/`selectionState`.

The closed own-data inspection value has string `name`, string `path` equal to the row key,
optional string `value`, and `kind` from `'object' | 'array' | 'scalar' | 'element' | 'attribute' |
'text' | 'comment' | 'processing-instruction'`. Keys are nonblank and keys/display fields are each
at most 65,536 UTF-16 units. Current/staged normalized rows, the retained focused row and projection
state share 2,000,000 payload units; oversized rows/pages fail without clipping. At most 301 rows
mount; four 100-row pages plus at most one focused row are cached. Range reads request at most
100 rows with two physical reads pending; projection calls serialize with only the latest intent
queued. The provider owns global key uniqueness, immutable snapshots and expansion. Logical ARIA
depth/sibling counts remain exact while visual indentation clamps at 32 levels.

`revealSourceKey(key: string): Promise<boolean>` opens provider ancestors and focuses the exact
returned key, resolving `false` for absent, invalid, failed, obsolete or unset-source requests.
Compact arbitrary keys avoid depth-sized ancestor paths. For shared `node-path` anchors, providers
must instead expose canonical `JSON.stringify(path)` keys: at most 256 total segments, consisting
of safe nonnegative numeric segments and an optional terminal nonempty `'@attribute'`, with total key length
at most 65,536 units. Attribute anchors resolve their exact attribute key. Source highlights paint
only exact admitted matching keys and preserve bounded highlight/action admission; no global
highlight scan or fallback to a parent is performed.

Source `search(query)` delegates to optional global `search({ revision, locale, signal, query,
limit })`, returning `{ hits: [{ key }], total, exhaustive }`. It counts nodes across the complete
hierarchy, retains at most 10,000 hits/2,000,000 key units, and accepts queries up to 4,096 units.
A whitespace-only query behaves like `clearSearch()`, and a longer query matches nothing and
reports `matchCountExact: false`; neither re-projects the provider or replaces the tree with an
error. `revealSourceKey()` and `node-path` anchors also resolve while the source runtime is still
loading for the first time. Copy and highlight-action buttons inside source rows keep only
Enter/Space to themselves, so Escape and navigation keys still reach the row, the tree and any
enclosing dialog.
`total` is a known global total or `null`; `exhaustive` means every global hit was returned.
XML search reveals its first returned hit; next/previous reveal retained keys without repeating
global search. `lr-search-change` retains `{ query, matchCount, matchCountExact, activeIndex }`;
unavailable, partial, invalid and over-budget results never claim exactness. `search-status`
discloses unavailable/partial results.

Copy controls require `copyable` and callable provider `copy`. Requests include revision, locale,
signal, `maxBytes`, and `key`/`scope`: document uses `null`/`'document'`, containers `'subtree'`,
leaves `'node'`. Complete text must fit normalized `maxBytes` in UTF-8; loaded rows are never
serialized as a substitute. Provider/byte rejection gives localized feedback without clipboard
error events; current platform writes retain `lr-copy` and `lr-copy-error`
outcomes. Source failures also use the guarded `lr-render-error` contract.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Locale, reconnect and adoption refresh provider authority; replacement, query changes and lifecycle
cancellation revoke older search, reveal, highlight and copy effects. Named presentation updates
reuse admitted data. Ignored aborts retain physical request permits until settlement. Source-only
parts are `source-list`, `source-row`, `source-toggle`, `source-label`, `source-status`,
`source-error` and `search-status`; `tag`, `attribute`, `attribute-name`, `attribute-value`, `text`,
`comment`, `pi`, `copy-button` and `highlight-action` remain aliases on source content where applicable.
The following parsed-document/search limits describe the legacy `xml`/`src` route.

**Properties:** `src: string = ''` — URL to fetch and parse; ignored once `xml` is set. `xml?:
string` (property only) — raw XML text to parse and render; wins over `src`, and setting it parses
synchronously. Assigning `undefined` relinquishes inline authority and immediately resumes an
already configured `src`, or exposes idle when none exists. `source: LyraXmlViewerSource` is the
readonly discriminated legacy text authority (`{ kind: 'inline', value }`, `{ kind: 'url', url }`, or
`null`). `name: string = ''` — accessible label. `expandDepth?: number` (attribute
`expand-depth`) — elements at or beyond this nesting depth (root = 0) start collapsed, so only the
levels above it start expanded; unset, nothing auto-collapses. `copyable:
boolean = false` (reflected) — shows opt-in copy-to-clipboard affordances (default-off like other
inspection viewers, contrasting with code/log components that opt out via `without-copy`), one for the whole document plus
one per element. `maxHeight: string = ''` (attribute `max-height`). With more than 200 visible rows,
only the rows near the visible area are mounted while the viewer has a bounded height or sits in a
scrolling container. When the page itself scrolls, every row is mounted, so set a `max-height` or
`with-windowing` for large documents. `withWindowing: boolean = false` (attribute `with-windowing`,
reflected) — with more than 200 visible rows, mounts only those near the visible area also while the page
scrolls. The browser's find-in-page and `querySelectorAll()` then see only the mounted rows. Printing
mounts every row; this was checked in Chromium and Firefox, not in Safari. `anchorKinds: readonly
LyraAnchorKind[] = ['node-path']` (this viewer's supported `LyraAnchor.kind` values for the shared anchor-target
contract) — each numeric path segment is the 0-based index within the parent's _element_ children,
and an optional trailing string segment `'@attrName'` addresses one existing, nonempty-named
attribute. Invalid CSS `max-height` values, declaration breaks, and `url()` are ignored. The shared
anchor-target inputs `anchor: LyraAnchor | null`, `highlights: LyraHighlight[]` and
`activeHighlightId: string | null` are inherited from `DocumentAnchorTarget`; replacing `xml`, `src`
or `treeSource` drops the previously resolved anchor target. Engine parse-error documents are
recognized by their engine namespace, so an author's own `<parsererror>` element renders as content.
Nesting deeper than 32 levels keeps the 32-level indent so deep rows stay in narrow containers.

**Methods:** `scrollToAnchor(target): Promise<boolean>` resolves a `node-path` anchor or a
`highlights` entry by id, expands its ancestors and scrolls the resolved row into view (in legacy
and provider modes alike); it resolves `false` when the document is replaced or the viewer
disconnects before the row renders.

Configurable limits:

- `maxNodes: number = 50000` (attribute `max-nodes`) — parsed document nodes;
  effective range 1–500,000.
- `maxRows: number = 5000` (attribute `max-rows`) — displayed tree rows;
  effective range 1–50,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — UTF-8 XML input bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. Inline and fetched XML pass byte/node/depth preflight before `DOMParser`, then
parsed-document node/depth validation. The depth ceiling remains 256. Changing `maxNodes` or
`maxBytes` revalidates the effective source; changing `maxRows` changes the rendered window.
An inline `xml` assignment parses synchronously. Fetched XML yields between preflight and parsing,
with source-generation checks after the yield; the parse itself remains synchronous.

**Legacy search methods:** `search(query)` resolves the match count via a case-insensitive substring search over
every element's tag name, attribute names/values, and own text (empty/whitespace query behaves like
`clearSearch()`), accepting at most 4,096 query code units and scanning at most 4,000,000 code
units while retaining 10,000 matches; `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping);
`clearSearch()` clears the query and matches. Imperative `search()`, `searchNext()` and
`searchPrevious()` reopen the selected match and its ancestors, including manually collapsed
nodes, before scrolling. Other explicit collapse choices remain in effect, and later manual
collapse still takes precedence over default expansion. All three resolve only after the newly
active match's row has been scrolled into view (`block: 'center'`, `behavior: 'auto'` under
`prefers-reduced-motion`). Replacing
the XML source clears document-relative matches and emits the canonical empty `lr-search-change`;
a `search()` started right after a synchronous `xml` assignment keeps its results, and writing
`src` while `xml` has authority leaves search untouched. Changing the effective locale re-evaluates
and emits the retained query.

**Highlights:** host-supplied `highlights` are first-class here, not carried and ignored. Every entry
whose anchor is a `node-path` this document resolves tints its element row — `[part='node']` gains
`data-highlight` carrying the entry's `tone` (`accent` when omitted) — and adds a focusable
`[part='highlight-action']` button that emits `lr-highlight-activate`. Entries on one element or on
its attributes share the row: each keeps its own button, and the first one (the active entry when it
is among them) gives the row its tone. The button's accessible name
is the entry's own `label` when supplied, otherwise a localized "Highlight n of m". `activeHighlightId`
adds `data-active-highlight` to the matching row. Entries are deduplicated by `id`; an entry whose
anchor kind or path this document cannot resolve is dropped whole rather than painted at some
coarser granularity; missing and non-array `path` values are included in that invalid case. An entry
inside a collapsed subtree paints once that subtree is expanded.
Painting retains at most 100 resolved entries from a 1,000-entry candidate window; an active entry
anywhere in the bounded 10,000-record host snapshot is placed first inside both ceilings.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-copy` — emitted only after the owning realm's clipboard write fulfills, with
`detail: { ok: true, text }`. Clipboard absence, synchronous throws, and rejected writes instead
show the localized `copyFailed` label and emit `lr-copy-error` with
`detail: { ok: false, text, reason, error }`; `reason` is `'unsupported'`, `'denied'`, or `'failed'`.
Both outcomes are also announced through the shared document-level polite sink in every mode.
Fetched markup the bounded preflight rejects reports the same localized `xmlViewerParseError` as
inline input.
`lr-search-change` — `detail: { query, matchCount, matchCountExact, activeIndex }`.
`lr-render-error` — `detail: { error }`, fetching or parsing failed, including a
parse error or exceeding the node cap, or a `treeSource` failed or its code could not be loaded. `lr-anchor-result` — non-cancelable; `detail: { found:
boolean }`, fired after an `anchor` assignment or a `scrollToAnchor()` call is applied.
`lr-highlight-activate` — non-cancelable; `detail: { highlightId }`, fired when a highlight's
`[part='highlight-action']` button is activated by click or Enter/Space. `lr-text-select` is not
part of this structural tree viewer's event contract because it installs no selection binding.

**CSS parts:** `base`, `limit` (notice when the expanded tree exceeds the rendered-row limit or only the first highlights are drawn),
`toolbar` (the whole-document copy button row, only when `copyable`),
`copy-button` (the whole-document one, or a per-node one), `tree`, `node` (`data-active` while it's
the resolved anchor target, `data-match`, `data-active-match`, `data-highlight` carrying a resolved
highlight's tone, `data-active-highlight`), `tag` (`data-match`), `attribute` (`data-active` while a
`node-path` anchor's trailing `'@attrName'` segment addresses that specific attribute — so a citation
pointing at one attribute value of a multi-attribute element stays identifiable in the rendered
tree, rather than resolving indistinguishably from the bare element path),
`attribute-name`, `attribute-value` (`data-match`), `attribute-more` (a localized `+N` count when an
element has more than the 256 attributes rendered on its row; an anchor to one of the others shows it
in the last place), `text` (`data-match`), `comment`, `cdata`, `pi`,
`toggle` (an element's expand/collapse button on nodes with renderable children, named by the
constant `xmlViewerToggleNode` string `Toggle {name}` while `aria-expanded` reports the state; its collapsed
chevron mirrors under effective RTL direction), `highlight-action` (the focusable button a resolved
`highlights` entry adds to its element row), `toggle-placeholder` (the empty toggle-column spacer on
leaf rows), `error`, `spinner`, and `anchor-live-region` (an aria-hidden, non-live shadow mirror of
the latest anchor-jump message; the spoken copy is appended to the shared document-level polite sink
only while the viewer and its composed ancestors are exposed to the accessibility tree).
The spinner always includes visible localized loading text alongside its decorative ring; the text
remains understandable without CSS or animation and the ring stops under reduced motion.

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).
`search-status` discloses unavailable or partial global provider search.

**Themeable custom properties:** `--lr-xml-viewer-max-height` (default `none`) — maximum block size
of the scrollable body; also settable via the `max-height` property. In source mode an unset
property leaves a consumer value of this token in control, with a `var(--lr-size-20rem)` fallback.
`--lr-xml-viewer-active-match-color` (default `var(--lr-color-warning)`) — the solid outline on the
`[part='node']` holding the _current_ search match, leaving every other match on its dashed
`--lr-xml-viewer-match-color` outline. It is an inline `var()` fallback at the point of use rather
than a `:host` declaration, so it can be set on the element _or on any ancestor_:
`::part(node)[data-active-match]` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()` — so distinguishing the active match previously meant re-pointing the shared
`--lr-color-warning` token, which recolored every other match (and every other warning surface)
along with it.

`--lr-xml-viewer-match-color` (default `var(--lr-color-warning)`) — outline color of a non-active
`[part='node']` search match, and (via `color-mix`) the tint source for a matching `[part='text']`'s
background — kept distinct from `--lr-xml-viewer-active-match-color` so the non-active matches can
be recolored without touching the active one. `--lr-xml-viewer-match-bg` (default
`var(--lr-color-warning-quiet)`) — background of a matching `[part='tag']`/`[part='attribute-value']`.
Both are inline `var()` fallbacks at the point of use, so either can be set on the element or any
ancestor; unset, they fall back to the same shared tokens the rules used before.

`--lr-xml-viewer-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-xml-viewer-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-xml-viewer-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-xml-viewer-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`) and
`--lr-xml-viewer-highlight-neutral-bg` (default `var(--lr-color-surface-raised)`) are the row
backgrounds of a resolved `highlights` entry per tone. The neutral default is deliberately
`--lr-color-surface-raised` and not `--lr-color-surface`: the viewer paints its own surface with the
latter, so a neutral highlight tinted with it would render as unhighlighted. `--lr-xml-viewer-highlight-active-outline` (default `var(--lr-color-brand)`) outlines the entry named
by `activeHighlightId`, and `--lr-xml-viewer-active-attribute-color` (default `var(--lr-color-brand)`)
outlines the `[part='attribute']` an attribute-addressing `node-path` anchor resolved to, and the
`[part='node']` row any `node-path` anchor resolved to.
`--lr-xml-viewer-tag-color` (default `var(--lr-color-brand)`) retints every rendered `[part='tag']`
element name, independent of that outline.

`[part='toggle']`'s glyph box stays compact (`1.25rem`) while its _interactive_ box takes the shared
minimum target size as a floor via `--lr-icon-button-size`. That token is a floor, not a fixed size,
so lowering it never squashes the chevron below its own box — the visible glyph keeps its size while
the hit target follows the token, and it can never fall under the accessible minimum from this
component's own rules. A collapsed chevron mirrors when effective direction is RTL (including an
inherited `dir` change); an expanded chevron points down in either direction.

```ts
const viewer = document.querySelector("lr-xml-viewer");
viewer.xml = payload;
viewer.expandDepth = 2;
viewer.copyable = true;
await viewer.search(query);
```

By default, the node cap is 50,000 and expanded rendering stops after 5,000 rows; configure these
with `maxNodes` and `maxRows`. Node/byte/depth rejection displays a localized error and emits
`lr-render-error` instead of rendering the tree. A collapsed element's child count includes element,
text, comment, CDATA, and processing-instruction children rather than only element descendants.
Reaching the rendered-row budget shows the existing localized `limit` notice; collapse state and
the parsed document remain intact. Search still visits the complete admitted document within its
separate search budgets, while a `node-path` outside the rendered window reports `found: false`
until it can be rendered.

**Syntax tokens:** `--lr-xml-viewer-attribute-name-color` (default `var(--lr-color-chart-1)`), `--lr-xml-viewer-attribute-value-color` (default `var(--lr-color-success)`).
