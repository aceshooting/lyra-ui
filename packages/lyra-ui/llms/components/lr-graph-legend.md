<!-- GENERATED from llms/retrieval/lr-graph-legend.md -->

# `lr-graph-legend`

- **Import** `import '@aceshooting/lyra-ui/components/lr-graph-legend.js';` (stable alias, registers tag)
- **Class** `LyraGraphLegend`, unregistered from `@aceshooting/lyra-ui/components/retrieval/graph-legend/graph-legend.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 7 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-graph-legend`

Set `--lr-graph-legend-item-hover-bg` to customize the hovered control background.

A node-type legend for a paired `lr-graph`: one swatch + label + count row per node type, doubling
as visibility filters. Never reads or writes a graph directly — the host forwards `types` in from
`graph.nodeTypes` and `hiddenTypes` back out to `graph.hiddenTypes` on `lr-visibility-change`, the
same event-decoupled contract every sibling in this family follows.

**Properties:**

- `types: LyraNodeTypeStyle[] = []` (attribute: false) — `{ id: string; label: string; color?:
string; shape?: 'circle' | 'square' | 'diamond' }`, the shared `lr-graph.nodeTypes` entry shape. A color is used only
  when valid for CSS `color`; declaration breaks and `url()` fall back to the categorical palette.
  Rows require nonblank string `id` and `label` values, with later duplicate ids omitted first-wins
- `counts?: Record<string, number>` (attribute: false) — optional per-type count shown alongside the
  label; values are rendered as finite nonnegative integers (invalid or negative values become zero)
- `hiddenTypes: string[] = []` (attribute: false) — the legend updates this itself on an accepted
  toggle (unless an `lr-visibility-change-request` listener cancels or reassigns it); a host may
  also bind it and reassign it from `lr-visibility-change`
- `withoutInteraction: boolean = false` (attribute `without-interaction`, reflected) — renders plain,
  non-interactive rows instead of the default toggle `<button>` rows.
- `label?: string` — fallback accessible name for the `role="group"` wrapper; omitted, the localized
  default applies, while an explicitly empty `label` stays empty. A non-empty host
  `aria-label` makes the host the sole overall owner (the wrapper omits its duplicate role/name);
  an explicitly empty host label stays empty on the wrapper

**Events:** cancelable `lr-visibility-change-request` (`detail: { hiddenTypes }`, a frozen complete
next array) fires before a toggle changes state or announces it. Preventing it suppresses all three.
`lr-visibility-change` (`detail: { hiddenTypes }`, the complete updated array) fires after an
accepted assignment and announcement.

**Slots:** none.

**CSS parts:** `base`, `item` (a `<button>`, or a plain `<div>` while `without-interaction` is set), `swatch`,
`label`, `count`, `live-region` (the visually hidden, `aria-hidden` mirror of the latest filter-toggle announcement), `limit` (a localized
note when more than the first 200 valid types are supplied; only those 200 render as rows).

**Themeable custom properties:** `--lr-graph-legend-hidden-color` (default
`var(--lr-color-text-quiet)`) — text color of a filtered-out (hidden) row's `label`/`count`,
independent of the shared quiet-text token so a host can retint "hidden" rows without repainting
every other quiet-text surface; `--lr-graph-legend-hidden-swatch-opacity` (default `0.5`) controls
only that row's decorative swatch opacity. Also paints `--lr-graph-cat-1` through `-8` live, exactly
as `lr-graph` paints untyped-color nodes, so a theme switch repaints both alike, plus shared tokens.

**Optional peer deps:** none.

```html
<lr-graph-legend id="legend"></lr-graph-legend>
<lr-graph id="graph" style="height:480px"></lr-graph>
<script>
  const graph = document.getElementById("graph");
  const legend = document.getElementById("legend");
  legend.types = [
    { id: "person", label: "Person", color: "#0969da" },
    { id: "org", label: "Organization" },
  ];
  legend.addEventListener("lr-visibility-change", (e) => {
    legend.hiddenTypes = e.detail.hiddenTypes;
    graph.hiddenTypes = e.detail.hiddenTypes;
  });
</script>
```

**Known gotchas:**

- Ships no coupling to `lr-graph`'s optional `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` peers —
  `types`/`counts`/`hiddenTypes` are plain data the host derives from a graph, never a live reference
  to one.
- Blank type ids and later duplicates are omitted first-wins. An entry without a nonblank string
  label is omitted without claiming its id, so a later valid entry with that id still renders.
  `hiddenTypes` is likewise projected to nonblank first occurrences before visibility checks or
  change events.
- Assigning `hiddenTypes` from an `lr-visibility-change-request` listener resolves the request,
  even when it writes back the current array.

---
