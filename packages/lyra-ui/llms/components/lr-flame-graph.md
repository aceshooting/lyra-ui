<!-- GENERATED from llms/data/lr-flame-graph.md -->

# `lr-flame-graph`

- **Import** `import '@aceshooting/lyra-ui/components/lr-flame-graph.js';` (stable alias, registers tag)
- **Class** `LyraFlameGraph`, unregistered from `@aceshooting/lyra-ui/components/data/flame-graph/flame-graph.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `search` / `search` since `unreleased`; use property `query`; removal not before `41.0.0` — Searchable data components share the query property for the active filter string.
- **Deprecated property** `showTable` / `show-table` since `unreleased`; use property `with-data-table`; removal not before `41.0.0` — Charts share the name with-data-table for the visible data table.
- **Optional peers** none
- **Themeable via** 20 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-flame-graph-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-flame-graph`

A peer-free interactive Canvas 2D and accessible overlay flame graph for CPU/latency profiling
and recursive AI agent token, cost, or latency breakdowns. Supports bottom-up `'flame'` and
top-down `'icicle'` orientations, `'differential'` regression coloring against `baselineValue`,
case-insensitive `query` highlighting with a non-overlapping matched percentage readout,
click/keyboard zoom-in with ancestor breadcrumbs and a Reset zoom control, and an interactive
accessible summary table (`withDataTable`).

| Property | Attribute | Purpose |
| --- | --- | --- |
| `data` | — | Hierarchical `LyraFlameNode` root. Reassign to update. |
| `mode` | `mode` | Display orientation: `'flame'` (default, root at bottom) or `'icicle'` (root at top). Reflected. |
| `unit` | `unit` | Unit label appended to formatted values. Defaults to `'ms'`. |
| `query` | `query` | Case-insensitive text matching frame `name`, `category`, or `detail`, highlighting matches and showing non-overlapping matched share. Defaults to `''`. |
| `search` | `search` | Deprecated alias of `query`. Defaults to `''`. |
| `differential` | `differential` | Colors frames by regression or improvement relative to `baselineValue`. Defaults to `false`. Reflected. |
| `focusedId` | `focused-id` | Zoomed root frame ID. Unset shows the full root tree. |
| `withDataTable` | `with-data-table` | Displays the accessible summary table of top visible frames; the always-rendered `table-toggle` toolbar button switches it too (no opt-in `data-table-toggle` property is needed). Defaults to `false`. Reflected. |
| `showTable` | `show-table` | Deprecated alias of `withDataTable`. Defaults to `false`. Not reflected. |
| `label` | `label` | Accessible flame graph name. A host `aria-label` takes precedence. Defaults to `''`. |
| `paintStats` | — | Readonly statistics from the latest canvas paint (`drawnFrames`, `culledFrames`, `cssWidth`, `cssHeight`, `dpr`), or `null` before first paint. |

**Methods:** `resetZoom()` — clears `focusedId` back to the root frame and dispatches
`lr-frame-zoom` with `{ id: null, frame: null }` when zoomed in.

Canvas drawing resolves live `--lr-*` design tokens through `getComputedStyle` on a DPR-aware
2D surface and prunes entire subtrees whose rendered width is below `0.75px`, keeping 10,000+
frame profiles responsive at 60fps. Pointer hover and click hit-test each depth row in O(log N)
time via binary search. Under `forced-colors: active`, frames switch to system colors (`Canvas`,
`CanvasText`, `Highlight`, `HighlightText`) with distinct hatch and dot patterns for differential
regressions and improvements.

**Keyboard navigation:** Focus the canvas (`tabindex="0"`). In `'flame'` mode, `ArrowUp` enters
children and `ArrowDown` returns to the parent; in `'icicle'` mode, `ArrowDown` enters children
and `ArrowUp` returns to the parent. `ArrowLeft` and `ArrowRight` move across visible frames at
the same depth (swapping under `dir="rtl"`), `Home` and `End` jump to the start or end of the
current depth row, `Enter` or `Space` selects and zooms into the active frame, and `Escape`
resets zoom. Navigation and zoom changes announce through the shared light-DOM live region.

**Events:** All events bubble, are composed, and carry frozen detail payloads:
- `lr-frame-select` — detail `LyraFlameFrameDetail` when a frame is clicked, activated via keyboard, or chosen in the summary table.
- `lr-frame-zoom` — detail `LyraFlameZoomDetail` (`{ id, frame }`, or `{ id: null, frame: null }` on reset) when zoom changes.
- `lr-frame-hover` — detail `LyraFlameHoverDetail` (`{ frame }`, or `{ frame: null }` on pointer leave) when the hovered frame changes.

**Slots:** `empty` — custom empty-state content shown when `data` is unset or has no positive frames.

**CSS custom properties:** `--lr-flame-graph-bg`, `--lr-flame-graph-padding`,
`--lr-flame-graph-frame-border`, `--lr-flame-graph-focus-ring-color`,
`--lr-flame-graph-hover-ring-color`, `--lr-flame-graph-match-color`,
`--lr-flame-graph-regression-color`, `--lr-flame-graph-improvement-color`,
`--lr-flame-graph-neutral-color`, `--lr-flame-graph-tooltip-bg`, `--lr-flame-graph-tooltip-color`.

**CSS parts:** `base`, `toolbar`, `breadcrumb`, `breadcrumb-item`, `breadcrumb-item-current`,
`controls`, `match-summary`, `reset-button`, `table-toggle`, `limit`, `notice`, `stage`,
`canvas`, `tooltip`, `details`, `table-wrap`, `table`, `table-row-button`, `table-limit`, `empty`.

```html
<lr-flame-graph id="profile" label="Agent trace" unit="ms" differential></lr-flame-graph>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-flame-graph.js';

  const graph = document.querySelector('#profile');
  graph.data = {
    id: 'root',
    name: 'agentRun',
    value: 420,
    baselineValue: 350,
    children: [
      { id: 'plan', name: 'planSteps', value: 120, baselineValue: 130, category: 'llm' },
      { id: 'tools', name: 'executeTools', value: 280, baselineValue: 200, category: 'tool' },
    ],
  };
</script>
```

- **`components-data-flame-graph-flame-graph-contracts`** — Hierarchical node, mode, and event contracts for `<lr-flame-graph>`.
  Import `@aceshooting/lyra-ui/components/lr-flame-graph.js`.
  `LyraFlameGraphMode = 'flame' | 'icicle'`
  `LyraFlameNode {
    readonly id?: string;
    readonly name: string;
    readonly value: number;
    readonly selfValue?: number;
    readonly baselineValue?: number;
    readonly category?: string;
    readonly detail?: string;
    readonly children?: readonly LyraFlameNode[];
  }`
  `LyraFlameFrameDetail {
    readonly id: string;
    readonly name: string;
    readonly value: number;
    readonly selfValue: number;
    readonly depth: number;
    readonly share: number;
    readonly baselineValue?: number;
    readonly delta?: number;
    readonly category?: string;
    readonly detail?: string;
  }`
  `LyraFlameZoomDetail {
    readonly id: string | null;
    readonly frame: LyraFlameFrameDetail | null;
  }`
  `LyraFlameHoverDetail {
    readonly frame: LyraFlameFrameDetail | null;
  }`
  `LyraFlameGraphEventMap {
    'lr-frame-select': CustomEvent<LyraFlameFrameDetail>;
    'lr-frame-zoom': CustomEvent<LyraFlameZoomDetail>;
    'lr-frame-hover': CustomEvent<LyraFlameHoverDetail>;
  }`
  `LyraFlamePaintStats {
    readonly drawnFrames: number;
    readonly culledFrames: number;
    readonly cssWidth: number;
    readonly cssHeight: number;
    readonly dpr: number;
  }`
