- `choropleth?: LyraMapChoroplethLayer` (attribute: false) — `LyraMapChoroplethLayer { sourceId:
string; geojson: GeoJSON.FeatureCollection; field: string; stops: [number, string][]; interpolation?:
'linear' | 'logarithmic' | 'step'; stepBaseColor?: string }` (interpolated
  fill-color expression from `field`'s value against `stops`; `stops` must contain at least one
  `[value, color]` pair — an empty array is ignored, leaving whatever fill layer already exists, if
  any, untouched, rather than being applied).
  `interpolation` (type `LyraMapChoroplethInterpolation`, default `'linear'`) chooses how the colour
  is interpolated between stops. `'logarithmic'` compresses the ramp, which is what a heavy-tailed
  quantity — price, population, income — needs: on a linear ramp every value below the maximum falls
  into the first colour band, so the map reads as one flat colour plus a couple of outliers. It
  emits maplibre's own `['interpolate', ['exponential', 0.25], …]`, exposing an existing capability
  rather than adding one (maplibre has no `['log']` interpolation type; a sub-1 exponential base is
  the documented way to weight a ramp toward the low end). **`stops` stay in the data's own units
  under either mode**, so the legend keeps reading in real values instead of log units — no
  pre-transforming to log10 and hand-relabelling the legend back.
  `'step'` emits maplibre's `['step', …]` instead of `['interpolate', …]`, giving
  **discrete bands rather than a continuous ramp**. Use it whenever the legend advertises a fixed
  set of ranges with one swatch each: a ramp would put colours on the map that appear nowhere in the
  legend, and would render two regions in the same advertised band as visibly different colours
  (`legendGradient` covers the opposite case, a gradient legend). `stepBaseColor` is the colour for
  values below the first threshold, which `['step', …]` requires; it defaults to the first stop's own
  colour, so a legend whose first band starts at the data minimum needs no extra configuration.
  Stop colors and `stepBaseColor` accept CSS custom-property references; Lyra resolves them from
  the live host cascade before passing the expression to MapLibre's WebGL renderer.
  `noData?: LyraMapChoroplethNoData { color?: string; strokeColor?: string; strokeWidth?: number; label?: string }`
  says how features without a usable value look and read, instead of splitting the data into a
  second layer. A feature has no value when its `field` property is missing, `null` or not a number;
  without `noData` such a feature is not painted by the choropleth at all (the expression cannot
  evaluate). With it, `fill-color` becomes `['case', <is a number>, <ramp>, <noData color>]` under
  every interpolation, `color` defaults to the neutral data tone and takes the same CSS colours and
  `var(--lr-…)` references as `stops`, and the colour follows live theme changes. `strokeColor`
  adds an outline drawn on no-data features only (other features keep the default outline, their own
  fill colour); omitted, nothing distinct is drawn. Set `strokeWidth` with `strokeColor` to draw
  a separate line on missing-value polygons. Its opacity is independent of the fill and its width
  is clamped to 0–200 CSS pixels. Zero removes the stroke. The derived legend swatch shows its color and width.
  `label` is caller data, trimmed and bounded to
  256 characters, shown verbatim as the legend caption under `choroplethLegend` (default: the
  localized "No data"). `noData: {}` accepts every default. A click on such a feature reports
  `noData: true` in the `lr-map-click` detail.
- `markers: LyraMapMarker[] = []` (attribute: false) — `LyraMapMarker { id?: string; lngLat:
[number, number]; color?: string; label?: string; unsafeHtml?: string }`; an explicit `id` is
  trimmed and must be nonempty, and the first successfully admitted marker for an explicit ID wins.
  Only the first 2,000 authored entries are inspected; `markersTruncated` reports an omitted
  suffix. Use clustered `dataLayers` for larger point collections. A malformed earlier row does
  not reserve that ID. Markers are reconciled
  by that explicit ID (falling back
  to a `lng,lat` key, disambiguated by occurrence order for duplicate-coordinate id-less markers,
  when `id` is omitted) so an unchanged marker isn't torn down and recreated on every `markers`
  reassignment — its `lngLat` **and** its popup content (`unsafeHtml`/`label`, in that precedence)
  are both updated in place, and the popup is removed if a later update sets neither. `unsafeHtml` is
  rendered via `Popup.setHTML()` — **raw markup, inline event handlers included** — only pass trusted
  content, sanitize anything derived from user input first; prefer `label` (`Popup.setText()`,
  escaped) when the content is plain text. For marker/popup naming, visible text is extracted from
  trusted markup while `script`, `style`, `template`, `[hidden]`, and `aria-hidden="true"` subtrees
  are excluded; an explicitly supplied `label` remains the more predictable accessible name. Entries with non-finite coordinates, latitude outside `[-90, 90]`, or a runtime
  non-string `label` are skipped without aborting valid siblings. `color` is used only when the
  browser accepts it as CSS `color`;
  declaration breaks and `url()` paint servers fall back to the default color. Without an authored
  color, markers follow `--lr-color-brand` through CSS `currentColor`; rethemes preserve marker and
  popup identity, including an open popup. Updating an authored color also preserves the marker element.
  Every retained marker is a named `role="button"` tab stop, including one without a popup. Click,
  Enter, and Space emit the cancelable `lr-map-marker-activate`; Enter and Space cancel their
  keydown (no page scroll). A popup-bearing marker additionally exposes
  `aria-haspopup="dialog"`, `aria-controls`, and explicit `aria-expanded`. Its popup opens on
  whichever side of the pin has room and stands clear of the pin and its selection and focus rings.
- `selectedMarkerId: string = ''` (attribute `selected-marker-id`) highlights the retained DOM
  marker whose explicit ID matches the trimmed value and sets `aria-current="location"` on its
  button. A blank or unmatched ID highlights nothing. The requested ID remains in effect if the
  marker disappears and returns. Selection leaves focus, popups and the camera alone. To change
  selection on activation, assign the event detail's `id` in your `lr-map-marker-activate` handler.
- `focusMarker(id: string): boolean` focuses the rendered DOM marker with that explicit ID
  without changing selection, scrolling, opening a popup or moving the camera. It returns true
  when the marker owns focus, and false for an unknown, blank, removed or unfocusable target.
  Await `updateComplete` after updating an initialized map's marker data before requesting focus.
- `dataLayers: readonly LyraMapDataLayer[] = []` (attribute: false) accepts GeoJSON, vector,
  raster, image and canvas entries. The external-source forms are described under
  **Readiness and declarative resources** above. The GeoJSON form is
  `LyraMapGeoJsonDataLayer { sourceId: string; geojson: GeoJSON.Feature |
GeoJSON.FeatureCollection; tone?: 'accent' | 'success' | 'warning' |
'danger' | 'neutral'; color?: string; strokeColor?: string; line?: LyraMapLineOptions;
point?: LyraMapPointOptions; kind?: LyraMapDataLayerKind;
heatmap?: LyraMapHeatmapOptions; cluster?: LyraMapClusterOptions }`. `sourceId` is trimmed and must be nonempty; the first layer for a
  `sourceId` that is successfully admitted wins. Only the first 100 entries are inspected; blank,
  malformed, and later duplicate records are
  ignored without reserving an identity for a valid later sibling. Each retained GeoJSON entry adds one
  GeoJSON source plus three geometry-filtered layers
  (fill, line, and circle, so a mixed `FeatureCollection` renders correctly), colored from the
  matching `--lr-color-*` token (`tone` defaults to `'accent'` → `--lr-color-brand`).
  `color` and `strokeColor` (both new in 11.0.0) override that per surface — `color` paints the
  polygon fill, `strokeColor` the line and circle layers, falling back to `color` and then to `tone`.
  They are separable because a fill and its outline want opposite things on a
  choropleth-plus-overlay map, and the difference is measurable rather than aesthetic: the fill
  competes for area with the choropleth beside it and has to sit quiet, while the 1px outline
  competes with nothing and is the only thing keeping a no-data region's shape readable once the
  fill is that faint. Deriving one from the other measured 1.41:1 against a light basemap — under
  WCAG 1.4.11's 3:1 floor for graphical objects. A `var(--lr-…)` reference is resolved against the
  host before it reaches MapLibre, which paints to a WebGL canvas and never sees the CSS cascade.
  Data-layer, choropleth, cluster, and heatmap paint colors also accept modern CSS color functions
  such as `color()`, `oklch()`, and `color-mix()`; Lyra resolves them to MapLibre-compatible sRGB
  on application and theme repaint. An invalid explicit color falls back to the layer tone.
  The component
  assigns collision-free private MapLibre ids for those resources: `sourceId` is the stable
  declarative reconciliation key, **not** an id to retrieve from `map`. This prevents a data layer
  from overwriting or removing a same-named source supplied by `mapStyle`. Independent of
  `choropleth` — no `field`/`stops` color-interpolation, just the geometry rendered in a flat tone;
  use `choropleth` instead when you need a data-driven color ramp. An entry whose `sourceId`
  persists across a `dataLayers` reassignment gets its GeoJSON updated in place (`updateData()`
  when stable feature IDs make a safe diff possible, otherwise `setData()`), one that's dropped has
  its private source/layers removed, and a genuinely new `sourceId` gets new resources — nothing
  leaks on removal, style change, or disconnect.

  The component snapshots the configuration it reads. It passes `choropleth.geojson` and
  `dataLayers[].geojson` through to MapLibre; assign a new `choropleth`, `dataLayers`, or `markers`
  value after changing configuration, because mutating an assigned value is not observed.
  For an in-place change to pass-through GeoJSON, call `requestUpdate()` explicitly to refresh its
  comparison snapshot. This refresh still applies when coalesced with a named presentation update.
  A geometry changed in place, or a changed bounding box, replaces the peer source data. For
  comparable feature collections, unchanged snapshots avoid a redundant write; eligible property
  changes keep the incremental update path. A refreshed standalone feature or over-limit collection uses a
  full replacement even when its data is unchanged.

  `cluster` and `kind` (both new in 12.0.0) opt one entry out of that three-layer geometry split.
  **Both are strictly additive: an entry that sets neither renders exactly what it rendered before,
  down to the layer ids and the point layer's filter.**

  `cluster?: LyraMapClusterOptions { radius?: number; maxZoom?: number; radiusSteps?: [number,
number][]; colorSteps?: [number, string][]; strokeColor?: string; countFont?: string[]; countColor?: string;
countHaloColor?: string; countHaloWidth?: number; zoomOnClick?: boolean }` turns the entry's source into a
  natively clustered one — `cluster`/`clusterRadius` (default 50)/`clusterMaxZoom` (default 14) on
  the source, plus a `${sourceId}-cluster` circle filtered on `has('point_count')`, a
  `${sourceId}-cluster-count` label, and a `${sourceId}-circle` layer for the points that stayed
  unclustered. `cluster: {}` opts in at every default. This is what a thousands-of-points map needs
  and what `markers` cannot be: `markers` mints one real, individually focusable DOM element per
  entry, which is right for tens of pins and both unreadable and expensive for thousands.
  `radiusSteps` and `colorSteps` are `['step', …]` breaks keyed on `point_count`, in the same
  ascending `[value, output]` vocabulary as `choropleth.stops` — including the same base rule, where
  the first entry's own output covers everything below the first threshold, and the same colour
  resolution, where a `var(--lr-…)` reference in a `colorSteps` entry is resolved against the host
  before it reaches MapLibre (which paints to a WebGL canvas and never sees the CSS cascade), so a
  retheme moves the cluster breaks with everything else. No fill or line layer is created for a
  clustered entry, because MapLibre's clustering keeps point features only. The cluster's optional
  `strokeColor` overrides only the aggregate circle outline; omitted, invalid,
  or removed values use the entry's `strokeColor`, then `color`, then `tone`. Individual points keep
  the entry's own paint. The override accepts CSS colors and live host token references and updates
  without rebuilding a retained clustered source. The count label needs glyphs: a style that
  declares none gets the graduated circles without the numbers
  (adding a text layer against a glyph-less style paints nothing and only emits peer errors), and
  `countFont` names the font stack when your style's glyph source lacks MapLibre's spec default.
  Without `countColor`, each count takes a readable foreground for its own circle fill: the
  on-tone color when it reaches 4.5:1 contrast with that fill, otherwise white or black, so a
  light `colorSteps` or `color` fill keeps a legible count. A translucent on-tone color is scored as
  it looks over the fill. `countColor` sets one foreground for
  every circle instead. `countHaloColor` adds an outline for contrast; `countHaloWidth` defaults to 1
  CSS pixel with a halo color and is bounded to 0–3 (one quarter of the 12px label size). An
  explicit width of 0 disables the outline. Both count colors accept CSS colors or `var(--lr-…)`
  references resolved against the host on theme repaint. Omitting or removing these options
  restores the derived label foreground and halo-free default.
  `zoomOnClick` (default `false`) eases the camera into a clicked cluster: after `lr-map-click`
  fires with `origin: 'cluster'`, the element asks the cluster's source for the zoom at which it
  breaks apart (promise or callback peers both work) and calls `easeTo({ center: <cluster>, zoom })`,
  so reduced motion, the write-back into `center`/`zoom` and `lr-map-view-change` with
  `source: 'command'` all apply, and the zoom is clamped to the camera range. A later cluster click
  supersedes an earlier lookup still pending; a peer without the lookup, or a cluster that has
  vanished, leaves the camera alone. It is not cancelable from the click event.
  To list the original point features in a cluster, call
  `await map.getClusterLeaves(sourceId, clusterId, { limit, offset })` with the logical
  `detail.sourceId` and numeric `detail.feature.properties.cluster_id` from the
  `lr-map-click` where `detail.origin === 'cluster'`. The positive integer `limit`
  defaults to 100 and the zero-based integer `offset` defaults to 0. Both engines return
  detached GeoJSON features in cluster order. An out-of-range offset, invalid arguments,
  unavailable cluster/source or stale lookup resolves to an empty array. Use a fresh hit
  after the clustered source data changes because the engine can reuse cluster IDs.
  Cluster options are baked into the source at creation time by MapLibre and have no setter, so
  changing them (or `kind`) rebuilds that one entry's source and layers; every other update still
  reconciles in place.

  `kind?: 'auto' | 'heatmap'` (`LyraMapDataLayerKind`, default `'auto'` — the geometry split)
  renders the source as MapLibre's own first-class `heatmap` layer instead, which the geometry split
  cannot express at all: thousands of overlapping circles read as one opaque blob rather than as
  where the data is concentrated. `heatmap?: LyraMapHeatmapOptions { weightField?: string;
weightRange?: [number, number]; stops?: [number, string][]; radius?: LyraMapHeatmapZoomValue;
intensity?: LyraMapHeatmapZoomValue; opacity?: number }`, where `LyraMapHeatmapZoomValue` is a
  scalar number or bounded `[zoom, value][]` stops,
  configures it. `weightField` weights each point by a feature property, and `weightRange` maps that
  property's own units onto the 0–1 weight MapLibre expects — without it the raw value is passed
  through, which saturates the surface for any quantity above ~1; with neither, every point weighs 1.
  `stops` are `[density, color]` pairs with density in `[0, 1]`, **the same `[value, color]`
  vocabulary `choropleth.stops` and `legendGradient` already share**, so a `legendGradient` bar can
  describe the ramp without a second copy of it, and `var(--lr-…)` stops resolve against the host the
  same way `color`/`strokeColor` do. A ramp that doesn't start at density 0 gets a fully transparent
  stop prepended, because a coloured zero tints the entire map — so **a single stop is already a
  complete ramp**, as long as it sits above density 0: `stops: [[1, '#ff0000']]` is exactly
  transparent → red. The one authored ramp that can't be honoured is a lone stop AT density 0, which
  describes a flat colour rather than a gradient; that one — like an unset or wholly unusable
  `stops` — falls back to the built-in ramp, which runs transparent → `--lr-color-brand` →
  `--lr-color-success` → `--lr-color-warning` → `--lr-color-danger`, so a retheme moves the density
  surface with everything else. Scalar `radius` (default 30) and `intensity` (default 1) preserve
  their established behavior. Two or more usable `[zoom, value]` stops emit linear zoom
  interpolation; stops are sorted, duplicate zooms removed, zoom clamped into `[0, 24]`, radius
  into `[1, 200]`, and intensity into `[0, 100]`. One usable stop becomes a scalar and an unusable
  array falls back to the existing default. `opacity` is clamped into `[0, 1]`; omission leaves the
  peer's default untouched on construction, and dropping a previously-authored value restores 1.
  `cluster` is ignored on a heatmap entry: a heatmap already aggregates density, and clustering its
  input would feed it one point per cluster instead of the real distribution.
  `line?: LyraMapLineOptions` configures line/outline paint for an ordinary `dataLayers`
  entry. For numeric styling, `field` names a numeric feature property and two usable `[value, color]` stops produce a
  continuous linear ramp. Missing, null, and non-numeric feature values use `strokeColor`, then
  `color`, then `tone`. Stops inspect the first 64 entries, discard non-finite values and invalid
  CSS colors, sort ascending, and retain the first duplicate threshold. Fewer than two stops or
  an absent field preserves flat color when no category colors apply. Values beyond the endpoints clamp to their endpoint color.
  CSS variables resolve on the host during reconciliation and retheming. `width` sets a constant stroke width. Usable `widthStops` override
  it with a linear ramp of `[zoom, width]` stops. The first 32 stops are inspected, and finite stops
  are clamped to zooms in `[0, 24]` and widths in `[0, 200]` CSS pixels, sorted by zoom, and
  deduplicated first-wins. Widths clamp to the endpoints of the ramp. A single usable stop
  supplies a constant width. An unusable or unset width defaults to 2 CSS pixels. Point colors and
  polygon fills are unaffected. Cluster and heatmap entries ignore `line`.

  For a string-valued field, `line.colors` pairs each category with a CSS color. Any category
  string works as a key, including names such as `constructor` or `toString`.
  For example, `line: { field: 'mode', colors: [['rail', 'green'], ['air', 'blue']], dash: [['air', [3, 2]]], opacities: [['air', 0.7]], widthStops: [[9, 2], [14, 8]] }`
  draws solid green rail routes and dashed blue flights at 70% opacity. Unmatched categories use the flat stroke
  color and a solid line. Usable categorical colors take precedence over numeric stops. A constant
  `dash: [3, 2]` applies to every line. Pattern lengths are multiples of the stroke width, with
  1–32 finite entries between 0 and 256 and a positive total. `opacity` sets the base opacity (default 1).
  `opacities` supplies `[category, opacity]` pairs that override it for matching features.
  Set `opacityField: 'emphasis'` and `opacities: [['muted', 0.5]]` to dim features with the
  string property `emphasis: 'muted'` while keeping their colors and dashes keyed by `field: 'mode'`. An omitted or blank `opacityField`
  uses `field`. Missing, non-string, and unmatched values use the base `opacity`.
  Finite opacities clamp to `[0, 1]`. All categorical options inspect the first 32 pairs and keep the
  first valid entry for each category. For an interactive
  legend, use the categories from `field` as the legend rows’ values, or use `opacityField`
  when `field` is omitted. A hidden line category multiplies the feature’s resolved opacity
  by `--lr-map-hidden-category-opacity`.

  `point?: LyraMapPointOptions` styles individual points on ordinary and clustered auto entries.
  It is ignored for heatmaps. `field` names a **string** feature property; `colors` maps exact
  `[category, CSS color]` pairs. Missing, unknown and non-string categories use the existing
  `strokeColor`/`color`/`tone` fallback. The first 32 pairs are inspected and valid duplicates are
  first-wins. CSS variables resolve on the host and follow ancestor theme changes. `radius`
  defaults to 5 CSS pixels and `strokeWidth` to 0; both clamp to `[0, 200]`. `strokeColor` overrides
  the outline only, with the layer's flat color as fallback. Dropping options restores defaults.

  `radius` also accepts `LyraMapPointRadiusOptions { field, stops, interpolation?, fallback? }`
  for **numeric** feature-driven sizes. `field` is independent of the category field. The first 32
  pairs are inspected and finite `[value, radius]` pairs are sorted ascending; duplicate thresholds are first-wins and
  radii clamp to `[0, 200]`. `interpolation` defaults to `'step'`: below the first threshold use
  its radius, and each threshold is inclusive. `'linear'` interpolates between adjacent stops and
  clamps outside the domain. One usable stop is a constant for numeric features. Missing, null,
  non-numeric and non-finite feature values use `fallback` (default 5, clamped to `[0, 200]`), as
  do an empty field, unusable stops or a linear domain that cannot retain distinct finite intervals.
  Invalid interpolation values use step. These options style individual/unclustered points;
  cluster-count radii remain independent. Switching back to a number or removing the radius
  scale restores the fixed radius without recreating the source.

  Set `point.image: { field: 'thumbnail', size: 40, shape: 'circle', border: 'white' }` to
  show a thumbnail from a string URL property on visible unclustered points. The map center-crops
  each image. The default size is 32 CSS pixels (range 1–96), the shape is `'circle'` or
  `'square'`, and an optional CSS color adds a one-CSS-pixel border at every display density.
  A thumbnail whose transfer was interrupted (the map briefly left the document, or its image ID
  was taken meanwhile) is retried on the next settle; a failed request is not. The point circle remains visible
  while loading or after a failed request. Clusters retain their count, click and expansion behavior.
  After the map settles, up to 128 visible thumbnails across layers are retained, with
  four concurrent transfers. Panning away releases their atlas entries. Relative URLs resolve
  against the map's document. Thumbnails rasterize at the display's pixel density (up to 4×).
  Transfers do not delay `whenIdle()`; the map repaints once a batch finishes.
  The URL must point to a pre-sized thumbnail, not an original photo. It must be an HTTP(S)
  PNG, JPEG, WebP or SVG response served with CORS headers that allow this origin, at most 1 MiB
  encoded and 2048 pixels per side (4,194,304 pixels in total), the same limits as `images`. A
  larger, cross-origin-blocked or unsupported file fails and that point keeps its circle.

  `point.icons` maps exact category values to `LyraMapPointIcon { value: string; path: string;
  viewBox?: readonly [number, number, number, number]; mode?: LyraMapPointIconMode;
  strokeWidth?: number; lineCap?: LyraMapPointIconLineCap; lineJoin?: LyraMapPointIconLineJoin }`.
  `iconField` defaults to `field`. Each icon is **SVG path data**, not SVG markup or a URL. Copy an icon's path data,
  combine filled subpaths in that string, and supply its `[minX, minY, width, height]` viewBox
  (default `[0, 0, 24, 24]`). `mode` defaults to `'fill'`; `'stroke'` draws open outline paths,
  and `'fill-stroke'` paints both. `strokeWidth` uses **viewBox units** (default 2, clamped to
  `[0, 200]`; zero omits the stroke), so it scales with the icon. `lineCap` accepts `'butt'`,
  `'round'`, or `'square'`; `lineJoin` accepts `'miter'`, `'round'`, or `'bevel'`. Both default
  to round; miter joins retain a limit of 10. Invalid modes/caps/joins restore their defaults,
  and a non-finite stroke width restores 2. Keep padding inside the viewBox for strokes at its
  edges, which are clipped to the fixed atlas square. These are icon-path options;
  `point.strokeWidth` and `point.strokeColor` continue to style the surrounding circle only.
  The first 32 entries are inspected, valid duplicates are first-wins, path data is capped at
  8192 characters, and viewBox coordinates must be finite within ±10000 with dimensions at least
  0.001. Invalid paths are ignored; markup, external references and event handlers cannot execute.
  Rasterization is synchronous and local, with no fetch or HTML/SVG document insertion.
  `iconColor` supplies both fill and stroke ink, accepts CSS variables and defaults to the tone's contrasting foreground; `iconSize`
  is the displayed bounding square in CSS pixels (default 16, clamped to `[1, 200]`). The fixed
  64px raster preserves the viewBox aspect ratio. Unknown categories, invalid icons and partial
  peers lacking image-atlas methods retain their colored circles. No sprite or glyph URL is needed.

  All categories use the **same GeoJSON source** and cluster across categories. Cluster circles
  keep the existing count-based styling; only unclustered points get category colors/icons.
  The category icons use an optional symbol layer and at most 32 icon images per configured source, with no
  per-feature DOM markers. Data changes reuse the source, retheming updates paint/icon pixels,
  and style reloads restore the owned resources. Removing the entry or icons releases its images.
  `lr-map-click` on either a point's circle or icon returns `origin: 'data-layer'`, the public
  `sourceId`, and the rendered feature. For clustered GeoJSON, use numeric feature IDs and keep
  string business IDs in feature properties, as MapLibre's cluster tiling uses numeric IDs. Canvas export includes both; supply an accessible textual
  legend/list for category interpretation and individual keyboard actions.

  ```js
  import '@aceshooting/lyra-ui/components/lr-map.js';
  map.dataLayers = [{
    sourceId: 'places', geojson: locations, cluster: {},
    point: {
      field: 'category',
      radius: { field: 'visits', stops: [[0, 10], [10, 12], [50, 14], [100, 16]], fallback: 10 },
      strokeWidth: 1,
      colors: [['home', 'var(--lr-color-brand)'], ['work', 'var(--lr-color-success)']],
      icons: [
        { value: 'home', path: 'M2 12L12 2L22 12V22H2Z' },
        { value: 'work', path: 'M8 6V3H16V6M3 6H21V21H3ZM3 11H21',
          mode: 'stroke', strokeWidth: 1.75, lineCap: 'round', lineJoin: 'round' },
      ],
      iconSize: 14,
    },
  }];
  ```

  Share the same stops with `legendGradient` and set its endpoint labels for units. A gradient
  matching a line ramp remains linear even alongside a logarithmic choropleth. Changing metric,
  filtered GeoJSON, width or opacity reconciles existing resources; style reloads restore the layer.
  Lines remain in MapLibre's canvas and can be captured with the map's normal render-event PNG
  export flow.

  ```js
  mapElement.dataLayers = [{
    sourceId: 'routes', geojson: routes,
    line: { field: 'kmh', stops: speedStops, width: 4, opacity: 0.9 }
  }];
  mapElement.legendGradient = speedStops;
  mapElement.legendGradientLoLabel = '0 km/h';
  mapElement.legendGradientHiLabel = '100 km/h';
  ```
- `maxBounds: LyraMapBounds | null = null` (attribute: false) — box the map may not pan outside,
  `[[west, south], [east, north]]`. Prefer it over calling `map.setMaxBounds()` through the `.map`
  escape hatch: constraining the camera can wedge maplibre-gl at a sub-1 fractional zoom in a wide
  container, leaving `getZoom()` returning `null` permanently, every frame throwing from inside the
  peer's own matrix math, and the canvas never painting again — a blank map, with nothing thrown at
  the call site to attribute it to. This property applies the same call, then reads the camera back.
  A camera below zoom 1, fractional zoom included, is tolerated: a box the peer rejects there is
  retried once from zoom 1 and the zoom and centre that were showing are restored, so the limit
  applies to a map that currently shows the whole world and no warning is issued. A box that still
  cannot be applied reverts (restoring zoom and centre), so the worst case is an
  unconstrained map plus a dev-mode warning. The defensive camera snapshots are inside the same
  failure boundary, so a peer whose damaged transform already throws from `getZoom()` or
  `getCenter()` is also reduced to an unconstrained map instead of leaking through Lit's update.
  A malformed box is rejected rather than clamped: exactly two corners of two coordinates each,
  read as own data, every coordinate a number or numeric string (never a coerced `null` or
  boolean).
- `controls?: Readonly<LyraMapControls>` (attribute: false) — `LyraMapControls { layers?: false | LyraMapLayersControlOptions;
  globe?: boolean | LyraMapGlobeControlOptions; terrain?: false | LyraMapTerrainControlOptions;
  navigation?: boolean | LyraMapNavigationControlOptions; scale?: boolean | LyraMapScaleControlOptions;
  geolocate?: boolean | LyraMapGeolocateControlOptions;
  attribution?: boolean | LyraMapAttributionControlOptions }`, with
  `LyraMapNavigationControlOptions { position?: LyraMapControlPosition; order?: number }`,
  `LyraMapScaleControlOptions { position?: LyraMapControlPosition; order?: number; unit?: LyraMapScaleUnit }`,
  `LyraMapControlPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'` and
  `LyraMapScaleUnit = 'metric' | 'imperial'`. The element adds the engine's standard controls once
  the map exists, moves one whose corner changes, replaces one whose other options change and removes one that
  is dropped, so an application no longer imports control classes and calls `map.addControl()`.
  All control option objects accept finite `order` numbers, defaulting to `0`. Within each
  corner, ascending order controls both visual and keyboard order; ties retain the existing
  navigation, scale, geolocate, globe, terrain, attribution sequence. Changing only order moves existing controls
  without reconstructing them. Invalid order values produce localized configuration feedback.
  `true` takes the defaults (navigation `'top-right'`, scale `'bottom-left'` and `'metric'`); an
  unknown navigation/scale position or unit falls back to its default. Malformed geolocate or
  attribution options are rejected with localized feedback. The control code comes from the selected
  engine (`maplibre-gl`, or the companion's granular control entries). Requested controls load
  on demand; unavailable controls show localized feedback while the map remains usable. Geolocation
  starts only on user activation. Attribution is enabled by default; set `attribution: false` to
  disable it. Attribution options accept `position`, `compact`, `initialExpanded`, and `customAttribution` as a string,
  `LyraMapAttributionLink { readonly label: string; readonly url: string }`, or a readonly array of
  either. Labels are escaped text (a blank label shows the link's host); links open in a new tab with `rel="noopener noreferrer"`.
  Link URLs must be absolute HTTP(S), no longer than 2,048 characters, with no credentials or
  control characters. At most 32 credits and 16 KiB of label/URL text are accepted, with each label
  limited to 4,096 characters. Admission snapshots own data properties without invoking accessors.
  An invalid item rejects the whole custom option and shows localized feedback while retaining
  provider credits. Image exports include link labels as text alongside provider credits, without
  the link URLs or markup. `initialExpanded?: boolean` sets the disclosure once, the first time the
  installed control becomes compact. This can happen immediately, when source credits arrive, or
  when the map narrows. Noncompact credits stay visible. Omit the option to keep the native initial
  state. Later resizing, dragging and user activation follow the renderer. Changing the option
  replaces the control. Position- or order-only changes keep the current state, and reconnecting
  applies the preference to the new control. A
  malformed value is rejected like other malformed attribution options, with the default credits
  retained. `attributionOrder?: LyraMapAttributionOrder` (`'length' | 'declared'`, default
  `'length'`) chooses the credit order. `'length'` keeps the renderer's order, shortest markup first
  with custom credits mixed in. `'declared'` lists `customAttribution` first in array order, then the
  credit of every style source in source declaration order (each source's style credit, then its
  resolved TileJSON credit), dropping exact-markup duplicates and credits whose normalized text
  repeats an earlier one, so a custom credit can stand in for a provider's. A source credit that
  leaves an element open follows the others. Declared order lists every style source's credit, as
  image export does, not only sources with visible layers; provider markup is still sanitized by the
  renderer, and image exports use the same order. Changing it replaces the control:

  ```js
  mapElement.controls = { attribution: { attributionOrder: 'declared', customAttribution: [
    { label: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }, 'Survey team'
  ] } };
  ```

  `lr-map-attribution-toggle` (`LyraMapAttributionToggleDetail { expanded }`) reports each
  later settled change of the owned (or default) attribution control: synchronous native changes
  coalesce to their result, repeats are not reported, and installation, seeding, replacement and
  reconnect emit nothing. Persist `expanded` and pass it as `initialExpanded` for a later
  installation:

  ```js
  mapElement.controls = { attribution: { compact: true, initialExpanded: saved ?? false } };
  mapElement.addEventListener('lr-map-attribution-toggle', event => { saved = event.detail.expanded; });
  ```

  For example:

  ```js
  mapElement.controls = {
    navigation: { position: 'bottom-left' },
    scale: { position: 'bottom-left' },
    geolocate: { position: 'bottom-left', order: -1 },
    attribution: { position: 'bottom-left', customAttribution: [
      'Survey team', { label: 'Data contributors', url: 'https://example.com/credits' }
    ] }
  };
  ```

  Here `order: -1` puts geolocation first. With equal `order`, the visual and keyboard order within
  a corner is navigation, scale, geolocate, globe, terrain, attribution, including when constructors load in a different order or one fails. A subset keeps that relative
  order. Changing only a corner moves the existing controls and retains focused buttons. Corners
  continue to follow text direction under RTL. Geolocation is never activated by reconfiguration
  or reconnect.
  Button names come from `zoomIn`, `zoomOut` and `mapResetNorth`
  and are re-applied whenever `lang`, `locale` or `strings` change, so they follow a live language
  switch. Controls survive a `mapStyle` swap and are dropped with the map on disconnect, then added
  again to the next one. Parts `navigation`, `zoom-in`, `zoom-out`, `compass`, `scale`.
- `anchorLngLat?: readonly [number, number] | null` (attribute: false) — where content in the
  `anchor` slot sits. Pair it with the `lngLat` of an `lr-map-click` to show a clicked feature's
  details, replacing a hand-positioned popup. The first coordinate loads anchor placement on
  demand; the anchor stays hidden until it has been placed. See **Slots**.

**Choropleth and `dataLayers` updates are diffed before they reach the peer.** `setData()`
unconditionally re-tiles and repaints an entire source, which is invisible on a static map and
expensive on an animated one. When every previous and next feature has a unique `string`/`number`
`id` (compared as-is, so `1` and `'1'` are different features), the component emits MapLibre's
incremental `updateData()` for property changes, geometry changes, additions, removals, and order
changes. A retained feature whose geometry was replaced by a new geometry object (a moved point, a
reshaped polygon, even a different geometry type) is sent as that feature's `newGeometry`, so
moving a few tracked points re-tiles only the tiles they leave and enter. The exact
next order is preserved: an unchanged prefix stays in place and only the invalidated suffix is
removed and re-added. Lyra snapshots control and projection data while retaining opaque GeoJSON
identity at the MapLibre boundary. Immutable admitted geometry and bbox identities reuse their
validated comparison projections; replace those identities when their contents change. Feature
properties are compared again for every new collection, so the same feature objects with edited
properties can be passed in a new `FeatureCollection`. Otherwise,
a bounded, accessor-free comparison verifies the JSON geometry graph. Automatic comparison
supports at most 50,000 features, with a work budget of at least 50,000 values or 4,096 values per
feature, whichever is larger, capped at 10,000,000 values. A missing/duplicate ID, a changed `bbox`,
a geometry that becomes null or absent, a geometry mutated in place (including after an explicit
`requestUpdate()` refresh), an exceeded bound, or an uncertain comparison falls back to `setData()`
with no change in rendered behaviour. The same happens when so much changes that the whole source is
cheaper to send: more than 1,000 changed features that are also about half or more of a source of
points. Features with detailed shapes stay incremental when only their properties change. Above 10,000
features, a later collection is compared only when it reuses at least half of the feature objects of
earlier ones, so keep the objects of unchanged features (`features.map(f => f.id === id ? next : f)`).
After a collection that was mostly rebuilt, the first update that reuses its objects sends the whole
source once more.
Caller GeoJSON is never mutated. Peers without `updateData()`
always take the old path.

**Feature properties are tiled, and therefore bounded in numeric magnitude.** MapLibre GL tiles
every GeoJSON source through a worker into a protobuf vector tile, so a property carrying a huge
integer throws *inside that worker* — "Given varint doesn't fit into 10 bytes". That throw is not
catchable by your app and not a rejected promise; it reaches you only as an opaque message on
`lr-map`'s own error handler, while the rest of the layer still paints, so one bad feature in a
large collection is invisible until someone walks the data by hand. Both `choropleth.geojson` and
`dataLayers[].geojson` are now pre-scanned (first 10,000 features) and any numeric property beyond
`Number.MAX_SAFE_INTEGER` draws a dev-mode warning naming the feature and the property. Carry a
reduced figure in the feature — a log, a bucket, an index — and keep the exact value in your own
payload beside the map.

- `label?: string` — accessible name for MapLibre's actual focusable canvas. A host `aria-label`
  (an empty one included) wins and names the canvas. Omitting `label` localizes the default `map`
  message, as does a whitespace-only value; an explicit empty string suppresses that default and
  renders an empty canvas name. The
  non-semantic `[part="base"]` wrapper is not named instead.

**Authoring types:** `LyraMapLegendEntry`, `LyraMapLegendPattern`, `LyraMapLegendProjection`, `LyraMapChoroplethLayer`,
`LyraMapGeoJsonDataLayer`, `LyraMapDataLayerKind`, `LyraMapClusterOptions`, `LyraMapHeatmapOptions`,
`LyraMapHeatmapZoomValue`, `LyraMapLineOptions`, `LyraMapPointOptions`, `LyraMapPointRadiusOptions`,
`LyraMapPointRadiusInterpolation`, `LyraMapPointIcon`, `LyraMapPointIconMode`,
`LyraMapPointIconLineCap`, `LyraMapPointIconLineJoin`, `LyraMapMarker`, `LyraMapMarkerActivationDetail`,
`LyraMapMarkerActivationSource`, `LyraMapLegendToggleDetail`, `LyraMapLegendPanelToggleDetail`,
`LyraMapChoroplethNoData`, `LyraMapLegendGradientTick`, `LyraMapControls`,
`LyraMapNavigationControlOptions`, `LyraMapScaleControlOptions`, `LyraMapControlPosition`,
`LyraMapScaleUnit`, `LyraMapStyleSpecification`, `LyraMapEngine`, `LyraMapFeatureRequirements`,
`LyraMapSourceDataDiff`, the `LYRA_MAP_EMPTY_STYLE` constant, and `LyraMapInstance`.
