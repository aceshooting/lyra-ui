<!-- GENERATED from llms/data/lr-tile-map.md -->

# `lr-tile-map`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tile-map.js';` (stable alias, registers tag)
- **Class** `LyraTileMap`, unregistered from `@aceshooting/lyra-ui/components/data/tile-map/tile-map.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 7 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tile-map`

Import `@aceshooting/lyra-ui/components/lr-tile-map.js` to compare regional totals on an equal-square grid. The component draws its own SVG and needs no geometry, tile service or map renderer.

```ts
html`<lr-tile-map label="Orders by country" value-label="Orders" with-data-table
  .regions=${[{ code: 'DE', value: 320 }, { code: 'FR', value: 250 }, { code: 'LU', value: 110 }]}>
</lr-tile-map>`;
```

The `regions` property accepts rows with the following shape.

`LyraTileMapRegion {
  readonly code: string;
  readonly value: number;
  readonly label?: string;
}`
  (deprecated name with the same fields: `TileMapRegion {
  readonly code: string;
  readonly value: number;
  readonly label?: string;
}`)

The default `europe` layout and the `world` layout use country codes. `us-states` uses postal abbreviations. Country names follow the effective locale through `Intl.DisplayNames`. A row’s optional `label` overrides the country or US state name. Supply `.tiles=${{ NORTH: [0, 0], SOUTH: [0, 1] }}` for custom positions. A custom code has 1–12 ASCII letters, digits or hyphens and starts with a letter or digit; keys of `tiles` are uppercase. Rows and positions with another code are dropped. A square shows the first three characters, so give custom codes distinct beginnings. Coordinates are zero-based integers up to 63. Every placed code draws a square, with no-data squares for codes without a value, and with `tiles` a code of two letters or three digits takes its region name, never a US state name; any other code is its own name. Up to 256 finite values are admitted. An unplaced value remains in the ranked table.

**Properties:**

- `regions: readonly LyraTileMapRegion[] = []` (attribute: false) — at most 256 records, identified by
  case-insensitive code; the first valid duplicate wins
- `layout: LyraTileMapLayout = 'europe'` — `'europe' | 'world' | 'us-states'`, the built-in schematic
  arrangement; ignored while `tiles` is set
- `tiles?: Readonly<Record<string, LyraTileMapPosition>>` (attribute: false) — custom positions keyed by
  uppercase code; `LyraTileMapPosition` is `readonly [column: number, row: number]`. Enumeration stops
  after 4,096 keys (the grid's cell count), and only own data positions are read
- `label: string = ''` — accessible map name, also the visible figure caption; a host `aria-label`
  takes precedence for the plot and table names. Blank or whitespace-only text never names anything:
  the localized `"Map"` names the plot and table and the figure caption stays hidden. An
  authored empty host `aria-label` marks the plot decorative (`aria-hidden`), while the ranked
  table keeps a real caption
- `valueLabel?: string` (attribute `value-label`) — heading for the legend and value column;
  omitted or whitespace-only uses the localized `"Value"`, and an empty string leaves it empty
- `withDataTable: boolean = false` (attribute `with-data-table`, reflected) — shows the ranked table visually, or starts it expanded when `dataTableToggle` is set
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`, reflected) — renders a localized `data-table-toggle` disclosure button to show or hide the ranked table while keeping it available to assistive technology. In forced colors the table is always shown and the button is hidden
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — omits the built-in scale legend
- `valueFormatter?: (value: number) => string` (attribute: false) — formats legend endpoints, square
  titles and table values

`regions` and `tiles` are read by identity: reassign them, or call `requestUpdate()` with no
arguments after changing them in place, to refresh the projection.

The legend uses the minimum and maximum plotted values, including negative values. `valueLabel` (`value-label`) labels the legend and the table's value column. `valueFormatter` formats values across the plot, legend and table. The ranked native table is available to screen readers by default. Set `withDataTable` (`with-data-table`) to show it visually. Forced-colors mode always displays the numeric alternative.

### CSS parts

`base` is the figure, `plot` is the SVG grid, and `tile` styles each square. Use `legend` for the scale, `data-table-toggle` for the opt-in disclosure button, and `table` for the ranked values. `empty` is the localized message shown when no region can be plotted.
