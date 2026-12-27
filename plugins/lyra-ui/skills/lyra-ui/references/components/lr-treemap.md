<!-- GENERATED from llms/data/lr-treemap.md -->

# `lr-treemap`

- **Import** `import '@aceshooting/lyra-ui/components/lr-treemap.js';` (stable alias, registers tag)
- **Class** `LyraTreemap`, unregistered from `@aceshooting/lyra-ui/components/data/treemap/treemap.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `32.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-treemap`

In forced colors, each top-level category and its descendants share a texture with its legend swatch.

Show how a total is divided among nested categories. The squarified SVG layout sizes tiles by
weight, groups related tiles under their parent, and identifies top-level groups in the legend.
Tile labels truncate or disappear when space is limited. The full label and formatted value are
available through the tooltip, the tile's accessible name, and the data table.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `nodes` | — | Readonly array of `LyraTreemapNode` values. Assign a new array when the tree changes. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state. Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually (reflected). Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table (reflected). Defaults to `false`. |
| `withoutLegend` | `without-legend` | Omits the built-in category legend (reflected). Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` used for displayed and accessible values. Formatting follows the effective locale by default. |

Each `LyraTreemapNode` has an `id`, a `label`, and optional `value` and `children`. A missing,
non-string, empty or whitespace-only `label` uses the node's `id` for the tile, legend, table,
accessible name and `lr-datum-activate` detail.
Use unique string IDs throughout the tree and positive finite weights for leaves. Branch
weights are derived from their children. The table identifies descendants by their full path
and remains available to assistive technology while visually collapsed. The chart displays up to
1,000 tiles and table rows, chosen level by level and largest first so every top-level category
remains, and shows a notice when it reaches a data or rendering limit. A value too small to draw
stays in the table, with its own notice. A node with a missing, blank or repeated `id`, or a leaf
whose `value` is negative, non-finite or not a number, is omitted with a localized `valueInvalid`
notice ("The value is invalid."); when no node remains, that text is the error status instead. A
zero-valued leaf, or a branch with an empty `children` array and no `value`, is omitted
silently. A node with an invalid value or no valid children does
not reserve its ID, so a later valid node can use it. If `valueFormatter` throws, the value uses
the default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so tile
labels keep their token font size at any width. Set `--lr-treemap-height` to change the plot's
block size; it defaults to `clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))`.

Tab enters the tile group. Left and Right move among siblings, following the reading direction.
Down enters the first child and Up returns to the parent. Home and End move to the ends of the
sibling list. Hover or keyboard focus reveals the tooltip. Escape dismisses it.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `{ id, label, value }` with the numeric weight. A chart removed from the document does
not emit it.

The legend and tiles use the shared `--lr-color-chart-1` through `--lr-color-chart-8` palette.
A nested tile's accessible name and table row include its level and parent path.
**CSS custom properties:** `--lr-treemap-height`.
**CSS parts:** `base`, `plot`, `description`, `tile`, `tile-label`, `tooltip`, `legend`,
`legend-item`, `legend-swatch`, `legend-label`, `data-table`, `data-table-toggle`, `empty`, `loading`,
`error` (every supplied node is invalid), and `limit`.

```html
<lr-treemap id="usage" label="Infrastructure usage" data-table-toggle></lr-treemap>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-treemap.js';

  const chart = document.querySelector('#usage');
  chart.nodes = [
    {
      id: 'compute',
      label: 'Compute',
      children: [
        { id: 'web', label: 'Web servers', value: 60 },
        { id: 'batch', label: 'Batch processing', value: 30 },
      ],
    },
    { id: 'storage', label: 'Storage', value: 10 },
  ];
  chart.valueFormatter = (value) => `${value} credits`;
</script>
```

- **`components-data-treemap-treemap-contracts`** — Node types for hierarchical part-to-whole data.
  Import `@aceshooting/lyra-ui/components/lr-treemap.js`.
  `LyraTreemapNode {
    readonly id: string;
    readonly label: string;
    readonly value?: number;
    readonly children?: readonly LyraTreemapNode[];
  }`
