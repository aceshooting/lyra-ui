<!-- GENERATED from llms/data/lr-org-chart.md -->

# `lr-org-chart`

- **Import** `import '@aceshooting/lyra-ui/components/lr-org-chart.js';` (stable alias, registers tag)
- **Class** `LyraOrgChart`, unregistered from `@aceshooting/lyra-ui/components/data/org-chart/org-chart.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `unreleased` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 36 parts, 29 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-org-chart`

A peer-free hierarchical organization and reporting chart supporting vertical (top-down) and
horizontal (inline-start to inline-end, mirrored in RTL) tidy tree layouts, branch-shoulder
assistant nodes, orthogonal solid and dotted-line reporting connectors, collapsible branches with
localized descendant counts, search filtering, bounded pan/zoom/fit controls, an optional
click-to-pan minimap, and WAI-ARIA tree keyboard navigation.

**Input model.** `nodes: readonly LyraOrgChartNode[] = []` (`attribute: false`) accepts nested
`children` arrays, flat `parentId` arrays, single roots, or multi-root forests. Records without a
non-blank `id` and later duplicates are omitted; self-links and `parentId` cycles are broken
deterministically; input is bounded by `maxNodes` (default `1000`, max `10000`) and `maxDepth`
(default `32`, max `64`). Set `role: 'assistant'` to place a node on a
branch shoulder off its manager's stem. Dotted-line reporting links may be supplied via
`dottedLinks` or per-node `secondaryManagerIds`.

**Types** (import from `@aceshooting/lyra-ui/components/lr-org-chart.js`):

`LyraOrgChartOrientation = 'horizontal' | 'vertical'`

`LyraOrgChartNodeRole = 'member' | 'assistant'`

`LyraOrgChartNodeStatus = 'active' | 'away' | 'busy' | 'offline' | 'open'`

`LyraOrgChartNode { readonly id: string; readonly name: string; readonly title?: string; readonly department?: string; readonly avatar?: string; readonly initials?: string; readonly status?: LyraOrgChartNodeStatus; readonly statusLabel?: string; readonly badge?: string; readonly role?: LyraOrgChartNodeRole; readonly parentId?: string | null; readonly children?: readonly LyraOrgChartNode[]; readonly secondaryManagerIds?: readonly string[]; readonly disabled?: boolean; readonly collapsed?: boolean; readonly accessibleLabel?: string; readonly data?: unknown }`

`LyraOrgChartDottedLink { readonly from: string; readonly to: string; readonly label?: string }`

`LyraOrgChartRenderContext { readonly key: string; readonly depth: number; readonly selected: boolean; readonly expanded: boolean; readonly hasChildren: boolean; readonly descendantCount: number; readonly directReportCount: number; readonly isAssistant: boolean; readonly matched: boolean; readonly dimmed: boolean; readonly disabled: boolean; readonly orientation: LyraOrgChartOrientation; readonly toggle: () => void; readonly select: () => void }`

`LyraOrgChartNodeRenderer = (node: LyraOrgChartNode, context: LyraOrgChartRenderContext) => unknown`

`LyraOrgChartSelectDetail { readonly key: string; readonly node: LyraOrgChartNode }`

`LyraOrgChartToggleDetail { readonly key: string; readonly expanded: boolean; readonly node: LyraOrgChartNode }`

`LyraOrgChartZoomDetail { readonly zoom: number }`

`LyraOrgChartSearchDetail { readonly query: string; readonly matchCount: number }`

**Properties:**

- `nodes: readonly LyraOrgChartNode[] = []` (`attribute: false`) — hierarchy records; assign a new
  array to update.
- `dottedLinks: readonly LyraOrgChartDottedLink[] = []` (`attribute: false`) — explicit
  dotted-line reporting links. A `label` is drawn on the link and read out on the reporting card.
- `orientation: LyraOrgChartOrientation = 'vertical'` (reflected) — `'vertical'` (top-down) or
  `'horizontal'` (inline-start to inline-end, mirrored automatically under RTL).
- `frame: LyraFrame = 'card'` (reflected) — `'card'` or `'plain'`.
- `selectedKey: string = ''` (attribute `selected-key`, reflected) — selected node id. Setting it moves
  the tab stop to that card unless a card has focus: focus, and what Enter selects, stay with the
  same person when `selectedKey` or `nodes` change.
- `query: string = ''` — case-insensitive substring query matching name, title, department, badge,
  statusLabel, or id; highlights matches, dims non-matches, and temporarily reveals ancestors of
  matched nodes. A branch closed while the query is active stays closed until the query changes.
- `collapsedKeys: readonly string[] = []` (`attribute: false`) — currently collapsed branch ids.
  Writing the same keys back keeps a branch closed that the reader closed during a search.
- `defaultExpandedDepth?: number` (attribute `default-expanded-depth`) — collapses branches at or
  deeper than this depth on initial load when `collapsedKeys` is not explicitly set.
- `zoom: number = 1` (reflected) — active zoom multiplier clamped to `[minZoom, maxZoom]`.
- `minZoom: number = 0.25` (attribute `min-zoom`) — lower zoom bound (`0.1`–`4`).
- `maxZoom: number = 2.5` (attribute `max-zoom`) — upper zoom bound (`minZoom`–`8`).
- `zoomStep: number = 0.2` (attribute `zoom-step`) — zoom increment for `zoomIn()` / `zoomOut()`.
- `maxNodes: number = 1000` (attribute `max-nodes`) — admitted node cap (`1`–`10000`).
- `maxDepth: number = 32` (attribute `max-depth`) — hierarchy depth cap (`1`–`64`).
- `withoutControls: boolean = false` (attribute `without-controls`, reflected) — hides the zoom,
  fit, and expand/collapse toolbar buttons.
- `withoutSearch: boolean = false` (attribute `without-search`, reflected) — hides the search input
  from the toolbar while keeping programmatic `query` filtering active.
- `withMinimap: boolean = false` (attribute `with-minimap`, reflected) — enables the click-to-pan
  overview minimap.
- `label: string = ''` — accessible name fallback for `role="tree"`; a host `aria-label` wins.
- `renderNode?: LyraOrgChartNodeRenderer` (`attribute: false`) — custom card body renderer. Links, buttons and
  fields in the body keep their own clicks and keys: using one neither selects the card nor moves the chart. A card grows with
  its content, and the chart makes room for it.

**Getters:** `matchCount` (number of nodes matching a non-empty `query`), `dataTruncated` (whether
normalization omitted malformed, duplicate, cyclic, over-depth, or over-limit records). When the input limit of 10,000 entries cuts `dottedLinks`, a second
`limit` notice says so.

**Methods:** `focusNode(key)` (expands ancestors, centers the node, focuses its `treeitem`),
`expandAll()`, `collapseAll()`, `expandTo(key)`, `zoomIn()`, `zoomOut()`, `resetZoom()`,
`fit()`, `focus(options)`, `blur()`, `click()`.

**Events:**

- `lr-select` — `{ key, node }`: a node was selected by pointer or keyboard.
- `lr-toggle` — `{ key, expanded, node }`: a branch was expanded or collapsed. The "Expand all" and "Collapse
  all" buttons and the `*` key send one for each branch they change, after all of them changed. Methods send none.
- `lr-zoom-change` — `{ zoom }`: zoom changed to a new bounded scale.
- `lr-search-change` — `{ query, matchCount }`: the search input was edited or cleared.

**Keyboard:** single roving `tabindex` over navigable `role="treeitem"` cards (skips disabled and
inert items). In `vertical` mode, `ArrowDown` expands a collapsed branch or moves to its first
child, `ArrowUp` moves to the parent, `Backspace` collapses an expanded branch, and
`ArrowLeft`/`ArrowRight` move between siblings (swapped under RTL). In `horizontal` mode,
`ArrowRight`/`ArrowLeft` expand/enter children and collapse/return to parent (swapped under RTL),
and `ArrowUp`/`ArrowDown` move between siblings. `Home`/`End` jump to the first/last visible node,
`Enter`/`Space` select, `*` expands collapsed siblings, and `+`/`-`/`0` zoom in, out, or reset.
Ctrl/Meta+wheel zooms around the pointer, every other zoom around the middle of the view; plain wheel and
pointer drag pan the canvas. `resetZoom()` returns to the first view. The first view
centers the root when the chart is too wide (`horizontal`: too tall) to show it at the start edge.

**Slots:** `start`, `end` (toolbar chrome), `empty` (replaces the localized empty state).

**CSS parts:** `base`, `toolbar`, `search`, `search-input`, `search-clear`, `match-count`,
`controls`, `zoom-out`, `zoom-reset`, `zoom-in`, `fit-button`, `expand-all`, `collapse-all`,
`limit`, `viewport`, `canvas`, `tree`, `connectors`, `connector` (`connector-assistant`,
`connector-dotted`), `connector-label`, `card` (`card-selected`, `card-assistant`, `card-match`, `card-dimmed`,
`card-disabled`), `card-header`, `avatar`, `name`, `title`, `department`, `status`, `badge`,
`toggle`, `toggle-icon`, `descendant-count`, `minimap`, `minimap-svg`, `minimap-node`,
`minimap-viewport`, `empty`.

**CSS custom properties:** `--lr-org-chart-bg`, `--lr-org-chart-block-size`,
`--lr-org-chart-min-block-size`, `--lr-org-chart-card-bg`, `--lr-org-chart-card-hover-bg`,
`--lr-org-chart-card-border`, `--lr-org-chart-card-selected-bg`,
`--lr-org-chart-card-selected-border`, `--lr-org-chart-card-assistant-border`,
`--lr-org-chart-match-border`, `--lr-org-chart-match-bg`, `--lr-org-chart-connector-color`,
`--lr-org-chart-dotted-connector-color`, `--lr-org-chart-control-hover-bg`,
`--lr-org-chart-minimap-inline-size`, `--lr-org-chart-minimap-block-size`,
`--lr-org-chart-minimap-bg`, `--lr-org-chart-minimap-hover-bg`,
`--lr-org-chart-minimap-viewport-color`. Toolbar and search-clear icon actions also follow the
shared `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
and `--lr-icon-button-radius` hooks.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-org-chart.js';
</script>

<lr-org-chart with-minimap></lr-org-chart>
<script type="module">
  const chart = document.querySelector('lr-org-chart');
  chart.nodes = [
    {
      id: 'ceo',
      name: 'Ava Chen',
      title: 'Chief Executive Officer',
      department: 'Executive',
      status: 'active',
      children: [
        { id: 'ea', name: 'Sam Rivera', title: 'Chief of Staff', role: 'assistant' },
        {
          id: 'vp-eng',
          name: 'Nadia Okafor',
          title: 'VP Engineering',
          department: 'Engineering',
          children: [
            { id: 'staff-1', name: 'Liam Patel', title: 'Staff Engineer', secondaryManagerIds: ['vp-prod'] },
          ],
        },
        { id: 'vp-prod', name: 'Devon Brooks', title: 'VP Product', department: 'Product' },
      ],
    },
  ];
</script>
```
