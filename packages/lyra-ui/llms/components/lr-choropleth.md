<!-- GENERATED from llms/data/lr-choropleth.md -->

# `lr-choropleth`

- **Import** `import '@aceshooting/lyra-ui/components/lr-choropleth.js';` (stable alias, registers tag)
- **Class** `LyraChoropleth`, unregistered from `@aceshooting/lyra-ui/components/data/choropleth/choropleth.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `32.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-choropleth`

Color geographic regions by a numeric value. The chart renders polygons, multipolygons, and
their holes as SVG and fits their projected bounds to the plot. Mercator limits latitude to
about 85.05° in both hemispheres. Region labels appear where space permits. The map keeps its
geographic orientation in right-to-left layouts.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `geography` | — | GeoJSON or TopoJSON object. Assign a new object when the data changes. |
| `field` | `field` | Property key for each region's numeric value. Defaults to `'value'`. |
| `labelField` | `label-field` | Property key for each region's name. Defaults to `'name'`. |
| `object` | `object` | Name of the one TopoJSON object to draw, such as `'countries'` when the topology also holds an overlapping `'land'` object. Defaults to `''`, which draws every object. An unknown name shows the empty state. GeoJSON ignores it. |
| `projection` | `projection` | `LyraChoroplethProjection` is `'equirectangular'` (default) or `'mercator'`. |
| `palette` | `palette` | `LyraChoroplethPalette` is `'sequential'` (default) or `'diverging'`. |
| `noData` | — | Optional `LyraChoroplethNoData` overrides for the missing-value fill, outline, and label. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state (reflected). Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually (reflected). Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table (reflected). Defaults to `false`. |
| `withoutLegend` | `without-legend` | Omits the built-in scale legend and missing-data swatch (reflected). Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` for displayed and accessible numeric values. Formatting follows the effective locale by default. |

Removing the `field`, `label-field`, `object`, `projection` or `palette` attribute restores that
property's default, and an unsupported `projection` or `palette` attribute reads as the default.
A `-0` region value reads as `0` in labels, the table, the legend and `lr-datum-activate`.

Set `geography` to a GeoJSON Polygon, MultiPolygon, GeometryCollection, Feature, or
FeatureCollection, or to a TopoJSON Topology with named polygon or collection objects.
Use longitude in [−180°, 180°] and latitude in [−90°, 90°]. Projected coordinates, such as a
TopoJSON topology in meters, are rejected as invalid geometry; convert them to longitude and
latitude first. Each ring needs at least four positions, including its repeated first position.
A region that crosses the antimeridian stays contiguous. TopoJSON supports absolute arcs,
transformed integer-delta arcs, and reversed arc references. Features and collection members with
null, Point, MultiPoint, LineString, or MultiLineString geometry are skipped; other non-polygon
types are invalid. Geometry with no drawable area, such as collinear rings, is invalid when no
region can be drawn; otherwise such a region stays in the data table and a `limit` notice says
so.
A region uses its feature ID when present. Missing or repeated IDs receive generated IDs. An
unnamed region uses its ID as its label. Only finite numeric properties count as data, so
numeric strings and missing values use the no-data style.

The decoder accepts up to 1,000 regions, 1,000 entries per collection, 1,000 named TopoJSON
objects, 50,000 raw positions, 50,000 expanded positions, 10,000 arcs, and 10,000 ring arc
references. It limits each position to 16 ordinates, collection nesting to 32 levels, array
traversal to a 100,000-entry budget, and supported property keys and TopoJSON object names to
1,024 UTF-16 code units each. Longer labels are truncated with an ellipsis. A feature whose ID is
longer is skipped. Skipped features still count toward the region limit. Invalid geometry or an
exceeded limit shows an error for the input, and a later change into an error is announced
assertively. If `valueFormatter` throws, the value uses the default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so region
labels keep their token font size at any width. Labels use the interior span of the labelled polygon;
a span too narrow for any text gets no label, and label boxes grow with the rendered label line. Set
`--lr-choropleth-label-max-size` to cap their inline size. Set `--lr-choropleth-height` to change the plot's
block size; it defaults to `clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))`.

The sequential palette spans the observed minimum and maximum, with a midpoint color for a
constant value. The diverging palette uses a symmetric domain around zero. The legend shows
the scale endpoints and midpoint, or one swatch for a constant domain. A missing or nonfinite
value keeps the region visible in a distinct fill, which defaults to `--lr-color-no-data`. The
legend includes a missing-value swatch when needed. Set `noData.label` to change the missing-value
caption in the legend, tooltip, and table. The caption is trimmed and limited to 256 UTF-16
code units. Use CSS colors for `noData.color` and `noData.strokeColor`.

Tab enters the first region. The arrow keys and Home and End move through regions in source
order. Left and Right follow the reading direction. Hover or keyboard focus reveals the tooltip.
Escape dismisses it. The data table lists each region’s name and formatted value and remains
available to assistive technology while visually collapsed.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `LyraChoroplethDatum` detail `{ id, label, value }`. An absent value is `null`.

**CSS custom properties:** `--lr-choropleth-height`, `--lr-choropleth-label-max-size`.
**CSS parts:** `base`, `plot`, `description`, `region`, `region-label`, `tooltip`, `legend`,
`legend-item`, `legend-swatch`, `legend-label`, `data-table`, `data-table-toggle`, `empty`,
`loading`, `error`, and `limit`.

```html
<lr-choropleth id="coverage" label="Service coverage" data-table-toggle></lr-choropleth>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-choropleth.js';

  const chart = document.querySelector('#coverage');
  chart.geography = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'west',
        properties: { name: 'West district', value: 12 },
        geometry: {
          type: 'Polygon',
          coordinates: [[[-12, 35], [-6, 35], [-6, 39], [-12, 39], [-12, 35]]],
        },
      },
    ],
  };
</script>
```

This TopoJSON example uses absolute arc coordinates. Assign it to the same `geography` property.

```js
chart.geography = {
  type: 'Topology',
  objects: {
    districts: {
      type: 'GeometryCollection',
      geometries: [
        {
          type: 'Polygon',
          id: 'west',
          properties: { name: 'West district', value: 12 },
          arcs: [[0]],
        },
      ],
    },
  },
  arcs: [[[-12, 35], [-6, 35], [-6, 39], [-12, 39], [-12, 35]]],
};
```

- **`components-data-choropleth-choropleth-contracts`** — Missing-value styling and region activation types.
  Import `@aceshooting/lyra-ui/components/lr-choropleth.js`.
  `LyraChoroplethNoData {
    readonly color?: string;
    readonly strokeColor?: string;
    readonly label?: string;
  }`
  `LyraChoroplethDatum {
    id: string;
    label: string;
    value: number | null;
  }`
