<!-- GENERATED from llms/data/lr-radial-bar.md -->

# `lr-radial-bar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-radial-bar.js';` (stable alias, registers tag)
- **Class** `LyraRadialBar`, unregistered from `@aceshooting/lyra-ui/components/data/radial-bar/radial-bar.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `33.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-radial-bar`

Concentric progress arcs, one ring per category, drawn as SVG from design tokens. Each arc runs
clockwise from the top (mirrored under a right-to-left direction) and covers `value / max` of a full
circle, where `max` is the segment's own `max`, then the host `max`, then the largest value among segments
without their own `max`.
Values above the scale draw a full ring; zero, negative and missing values draw no arc.

The drawing is `aria-hidden`. Assistive technology reads a `<ul role="list">` named by `label` (a host
`aria-label` wins; blank falls back to the localized generic chart name) with one item per segment,
"label: value of max" (localized `radialBarSegment`; a segment without a value or scale reads
"label: value"). With `withLegend` the same list is the visible legend with color swatches; without
it the list is visually hidden but still read. Numbers are formatted for the effective locale.
`segments` is an owned collection with a frozen snapshot of at most 10,000 entries and 50,000
values. Entries without a string `label` are skipped. An empty chart renders the `empty` part.
If the snapshot is truncated, a localized notice appears even on an empty chart.

Arcs without a `variant` take the categorical palette `--lr-color-chart-1` to `--lr-color-chart-8` by
position; a `variant` uses `--lr-color-<variant>-fill-loud`. In a narrow allocation the legend
stacks under the drawing.

**Properties:**

- `segments: readonly LyraRadialBarSegment[] = []` (property only; outermost ring first)
- `label: string = ''` (accessible name of the segment list)
- `withLegend: boolean = false` (attribute `with-legend`, reflected)
- `max?: number` (attribute `max`; the full-circle value for segments without their own `max`)
- `valueFormatter?: (value: number) => string` (attribute: false) — formats every value and maximum
  in the segment list (visible legend and its accessible copy). A throwing formatter or a
  `null`/`undefined` result falls back to the locale number format; any other result is converted
  to text. Unset, the locale number format applies.

```ts
interface LyraRadialBarSegment {
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly variant?: LyraVariant;
}
```

**Events:** none.

**Slots:** none.

**CSS parts:** `base`, `chart` (the `<svg>`), `track`, `arc`, `legend` (the `<ul>`), `legend-item`,
`legend-swatch`, `legend-label`, `limit` (notice that input beyond the limits was omitted), `empty`

**Themeable custom properties:** `--lr-radial-bar-size` (drawing inline size, default
`var(--lr-size-12rem)`), `--lr-radial-bar-track-color` (default `var(--lr-color-surface-raised)`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-radial-bar.js';
</script>

<lr-radial-bar id="browsers" label="Visitors by browser" max="300" with-legend></lr-radial-bar>

<script type="module">
  document.querySelector('#browsers').segments = [
    { label: 'Chrome', value: 275 },
    { label: 'Safari', value: 200 },
    { label: 'Firefox', value: 187, variant: 'warning' },
  ];
</script>
```

- **`components-data-radial-bar-radial-bar-contracts`** — Segment type for concentric progress arcs.
  Import `@aceshooting/lyra-ui/components/lr-radial-bar.js`.
  `LyraRadialBarSegment {
    readonly label: string;
    readonly value: number;
    readonly max?: number;
    readonly variant?: LyraVariant;
  }`
