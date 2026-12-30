## `lr-map`

The map's popups and overlay panels size against the available viewport space through `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`, set by the shared positioner.

A MapLibre-compatible wrapper using the optional `@aceshooting/lyra-map` modular engine by default,
with a declarative legend, a single choropleth GeoJSON fill layer, markers,
and additive `dataLayers` — plain GeoJSON, natively clustered points, or a heatmap density surface —
plus a peer-neutral `map` getter for common imperative operations. Its runtime value is the
underlying MapLibre map. The component observes its own map-container allocation and calls the
peer's `resize()` when that allocation changes.

A same-task DOM move (`moveBefore()`, or removing and re-inserting the element in one task) keeps
the native map, its camera, markers, controls, custom layers, camera session and scene renderer;
only state that depends on the new ancestors (`inert`/`disabled` blocking and `canvasTarget`
allocation) is re-read. A genuine disconnect releases all of it one microtask later. While the
element is detached, public reads and commands such as `project()`, `unproject()`,
`getVisibleBounds()`, `fitBounds()`, `editDrawing()` and `updateSourceData()` return their
unavailable result, and legend requests answered after the removal are not committed.

Set `controls.layers` to show a Layers disclosure in a native control corner. It defaults to
`position: 'bottom-right'` (bottom inline-end). Native radios show the selected `basemap` from
`basemaps`. Each entry in `groups` has an `id`, a `label` and an `overlays` list. An overlay's
`visible` controls its checkbox. A `picker: { label, value, choices }` adds a second disclosure
with radio options, for example to select which trail type an overlay shows; its summary shows the
selected choice's label after the picker label, which defaults to the entry's label. Set
`multiple: true` and `values` (selected IDs) for a checkbox picker such as the kinds of points an
overlay shows. `picker.disabled` closes and disables the picker disclosure and its choices without disabling the overlay checkbox, for
example while the overlay is hidden. An entry with `toggle: false` and a `picker` is a standalone
picker with no visibility checkbox, for settings such as a region tier or a color scale.
Choices have `id`, `label` and optional `disabled`, `icon` and `color`. `icon` is the same SVG path
record `point.icons` takes (`{ path, viewBox?, mode?, strokeWidth?, lineCap?, lineJoin? }`, path
data only) and is painted in `color` or the text color; `color` alone draws a round swatch. Both
are decorative: the label names the choice. An unusable icon or color is dropped.
A disabled overlay also disables its picker choices.
The host can change either built-in label through `strings.mapLayers` or `strings.mapBasemap`.

```js
map.controls = { layers: {
  basemap: 'map', basemaps: [{ id: 'map', label: 'Map' }, { id: 'satellite', label: 'Satellite' }],
  groups: [{ id: 'overlays', label: 'Overlays', overlays: [
    { id: 'regions', label: 'Regions', toggle: false,
      picker: { value: 'auto', choices: [{ id: 'auto', label: 'Automatic' }, { id: 'district', label: 'District' }] } },
    { id: 'pois', label: 'Points of interest', visible: false,
      picker: { label: 'Kinds', multiple: true, values: ['shop'], disabled: true,
        choices: [{ id: 'shop', label: 'Shops', color: '#c2410c' }, { id: 'office', label: 'Offices', color: '#2563eb' }] } },
  ] }],
} };
```

The bubbling, composed `lr-map-layer-change` event carries frozen
`{ kind: 'basemap', id }`, `{ kind: 'overlay', id, visible }` or `{ kind: 'picker', id, value }` detail.
A `multiple` picker reports the toggled choice as `value` with `selected` (checked or cleared) and
`values`, the requested selection in choice order.
Apply the choice to the corresponding `mapStyle`, `overlays` or `dataLayers` and replace
`controls.layers` with the accepted selection. Programmatic updates are silent. Use unique
overlay IDs across groups. The control mounts only when the map and at least one choice are
available. Its open height counts toward `legendClearance` for its corner or row, and keyboard
Escape closes the current disclosure and returns focus to its summary. A press outside the open
control closes it without moving focus. The `::part(layers-control)`,
`::part(layers-trigger)` and `::part(layers-panel)` selectors expose the corner surface, summary and scrollable choices.
The layers control follows the shared Glass and Solid surface treatment alongside navigation, scale and attribution, renders a decorative layers glyph before its label, and collapses the visible label below `30rem` container width while preserving its localized `aria-label` on `layers-trigger`. Customize the trigger and optional corner-anchored popover presentation with `--lr-map-layers-trigger-icon-display` (default `block`), `--lr-map-layers-trigger-label-display`, `--lr-map-layers-trigger-padding-inline`, `--lr-map-layers-panel-position` (default `static`; `absolute` pops out from its corner), `--lr-map-layers-panel-inline-size` (default `max-content`), `--lr-map-layers-panel-max-inline-size`, `--lr-map-layers-panel-max-block-size` (default `45cqb`), `--lr-map-layers-panel-border` (default `none`), `--lr-map-layers-panel-radius` (default `inherit`), `--lr-map-layers-panel-bg` (default `transparent`), `--lr-map-layers-panel-shadow` (default `none`) and `--lr-map-layers-panel-backdrop-filter` (default `none`).
While the map is `disabled` the control is inert and its trigger shows the disabled affordance
(reduced opacity, `not-allowed` cursor) without hover or press feedback.

The base reports the engine's loading state through `aria-busy`. An application can set
`aria-busy` on the host independently. Removing that attribute resumes the loading-state mirror.
A deferred map (an off-screen `initialization="visible"` map, or an `interaction` map before input)
reports `aria-busy="false"`: nothing is loading until construction is admitted.
Read the settled `center` and `zoom` after an initial URL restoration or a limit clamp. Those
initialization and constraint writes are silent.

Temporary drawing layers accept unitless `--lr-map-drawing-fill-opacity` (default 0.2),
`--lr-map-drawing-stroke-width` (2), `--lr-map-drawing-vertex-radius` (5), and
`--lr-map-drawing-preview-dash` (two positive lengths, default `2 2`).
`--lr-map-drawing-vertex-hover-bg` and `--lr-map-drawing-vertex-active-bg` theme edit handles.
Scene, pick and drawing buttons and the anchor close action accept `--lr-map-action-hover-bg` and `--lr-map-action-active-bg`; the native zoom, compass, geolocate and scene controls and the compact attribution button take `--lr-map-control-hover-bg` and `--lr-map-control-active-bg` instead. The open attribution button rests transparent like the other native controls unless `--lr-map-attribution-toggle-open-bg` sets a fill. A pressed or mixed scene control paints `--lr-map-control-pressed-bg` (default `var(--lr-color-brand-quiet)`), with the scene glyph in `--lr-map-control-pressed-color` (default `var(--lr-color-brand)`), also
while hovered or pressed; a hovered or pressed interactive marker shows a `--lr-map-marker-hover-halo-color` halo (default `var(--lr-color-brand)`). Under forced colors, pressed controls and the open attribution button take the system highlight.

**Control chrome tokens:** one host token set restyles every native control (zoom, compass,
geolocate, scene controls, the attribution toggle) and the initialization outlines, with parts kept
for exceptions. `--lr-map-control-size` sizes each button (unset: content size above the
`--lr-icon-button-size` floor); `--lr-map-control-radius`, `--lr-map-control-border` (border
shorthand), `--lr-map-control-shadow`, `--lr-map-control-bg` (resting fill under the shared glass
treatment) and `--lr-map-control-color` shape control groups and outlines; `--lr-map-control-hover-bg`
and `--lr-map-control-active-bg` paint pointer states in every state (the action tokens no longer reach native controls);
`--lr-map-control-gap` is the margin around each control; `--lr-map-attribution-margin` (default
`--lr-map-control-gap`), `--lr-map-navigation-margin` (default `--lr-map-control-gap`),
`--lr-map-geolocate-margin` (default `--lr-map-control-gap`) and `--lr-map-scale-margin` (default
`--lr-map-control-gap`) give individual controls their own margin shorthand, and
`--lr-map-navigation-display`, `--lr-map-geolocate-display` and `--lr-map-scale-display` control
per-control responsive visibility before and after construction (`initialization-navigation`
defaults to three stacked button heights plus two `--lr-map-control-group-gap` gaps). The attribution control takes
`--lr-map-attribution-color` (default `var(--lr-color-text-quiet)`),
`--lr-map-attribution-link-color` (default `var(--lr-map-attribution-color)`),
`--lr-map-attribution-radius`, `--lr-map-attribution-border`, `--lr-map-attribution-padding`
(default `0 var(--lr-space-xs)`), `--lr-map-attribution-link-padding` (default `0`; each link keeps
its `--lr-size-24px` minimum box), `--lr-map-attribution-max-inline-size` (default `100%`, never
wider than the map less the control gaps), `--lr-map-attribution-popover-max-inline-size` (default
`none`), `--lr-map-attribution-content-white-space` (default `normal`),
`--lr-map-attribution-font-family` (default `inherit`),
`--lr-map-attribution-font-size` (default `var(--lr-font-size-xs)`) and
`--lr-map-attribution-line-height` (default `inherit`). `--lr-map-attribution-position` (default
`relative`; `absolute` takes it out of its corner's stack), `--lr-map-attribution-inset-block` and
`--lr-map-attribution-inset-inline` (both default `auto`) place it, before and after construction. Its compact toggle takes
`--lr-map-attribution-toggle-size` (default `--lr-map-control-size`, then `--lr-icon-button-size`;
the compact control reserves the same room), `--lr-map-attribution-toggle-radius` (default
`--lr-map-control-radius`, then a pill), `--lr-map-attribution-toggle-icon-size` (default
`var(--lr-size-1rem)`), `--lr-map-attribution-toggle-position` (default `absolute`) and
`--lr-map-attribution-toggle-order` (default `0`). For an inline-expanding compact attribution pill,
combine those with `--lr-map-attribution-compact-display` (default `block`; `inline-flex` for an
inline pill), `--lr-map-attribution-compact-gap` (default `0`),
`--lr-map-attribution-compact-padding` (default `var(--lr-map-attribution-padding)`),
`--lr-map-attribution-compact-padding-inline-end` (default `var(--lr-map-attribution-toggle-size)`),
`--lr-map-attribution-expanded-padding` (default `var(--lr-map-attribution-compact-padding)`) and
`--lr-map-attribution-expanded-padding-inline-end` (default `var(--lr-map-attribution-compact-padding-inline-end)`). A grouped zoom, compass or
geolocate stack takes group-level tokens on top: `--lr-map-control-group-radius`,
`--lr-map-control-group-border`, `--lr-map-control-group-bg` and `--lr-map-control-group-shadow`
(defaults: `--lr-map-control-radius`, `--lr-map-control-border`, `--lr-map-control-bg` and
`--lr-map-control-shadow`) shape the group container, `--lr-map-control-group-gap` (default `0`)
separates buttons inside a group, `--lr-map-control-button-bg` (default `transparent`),
`--lr-map-control-button-border` (default `0`), `--lr-map-control-button-shadow` (default `none`),
`--lr-map-control-button-radius` (default `inherit`), `--lr-map-control-button-first-radius`
(default `inherit`) and `--lr-map-control-button-last-radius` (default `inherit`) style individual
group buttons for separated-pill stacks, and
`--lr-map-control-divider` (border shorthand, default `var(--lr-border-width-thin) solid
var(--lr-color-border)`; `none` removes it) draws the line between buttons. The scale takes
`--lr-map-scale-min-inline-size` (default `max-content`), `--lr-map-scale-bg` (default `--lr-map-control-bg`), `--lr-map-scale-radius` (default `0`),
`--lr-map-scale-border` (default `none`), `--lr-map-scale-padding-block` (default
`var(--lr-space-2xs)`; the ruler adds its own height below it, and no room when hidden), `--lr-map-scale-padding-inline`
(default `var(--lr-space-xs)`), `--lr-map-scale-font-size` (default `var(--lr-font-size-xs)`) and
`--lr-map-scale-color` (default `var(--lr-color-text)`). The pill also reads
`--lr-map-scale-block-size` (default `auto`), `--lr-map-scale-shadow` (default `none`) and
`--lr-map-scale-font-family` (default `var(--lr-font)`). Per-corner flex direction tokens
`--lr-map-controls-top-left-direction`, `--lr-map-controls-top-right-direction`,
`--lr-map-controls-bottom-left-direction` and `--lr-map-controls-bottom-right-direction` (each
defaulting to `var(--lr-map-control-corner-direction)`) orient individual corners independently
before and after construction. `--lr-map-controls-bottom-right-gap` (default
`var(--lr-map-control-corner-gap)`) spaces the bottom-right corner alone, and
`--lr-map-controls-bottom-left-attribution-expanded-visibility` (default `inherit`) set to `hidden`
hides the bottom-left corner while credits in another corner are expanded.

**Legend title, multi-card stacking and obstacle clearance:** set `legendTitle?: string` (attribute
`legend-title`) to replace the localized `mapLegend` title on `legend-disclosure` and the `legend`
group's `aria-label` (unset or whitespace falls back to `mapLegend`). Discrete legend rows and
`legend-toggle` buttons consume `--lr-map-tabular-nums`, and `--lr-map-legend-toggle-inline-size`
(default `auto`) sizes interactive legend toggles. Slot sibling cards into `legend-before` or
`legend-after` to stack multiple cards inside the `legend-stack` CSS part (`::part(legend-stack)`)
with `--lr-map-legend-stack-gap`
(default `var(--lr-space-xs)`), sharing the same corner placement, control clearance and obstacle
avoidance while leaving the direct `[part="legend"]` DOM unchanged when neither slot is used. Assign
`legendAvoidElements?: readonly LyraMapLegendAvoidTarget[]` (`Element | LyraMapLegendAvoidRect`,
accepting elements or viewport-coordinate rectangles `{ top, right, bottom, left }` / `{ x, y,
width, height }`) to push the legend and `legend-stack` clear of external page chrome on their
cheapest logical edge; observers release automatically on clear or disconnect.

```css
lr-map.branded {
  --lr-map-control-size: 2.75rem;
  --lr-map-control-radius: var(--lr-radius-pill);
  --lr-map-control-border: none;
  --lr-map-control-hover-bg: var(--lr-color-brand-quiet);
}
/* One pill per group: rounded outer ends, square inner corners, a quiet divider. */
lr-map.pill-groups {
  --lr-map-control-group-radius: var(--lr-radius-pill);
  --lr-map-control-button-radius: 0;
  --lr-map-control-divider: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  --lr-map-scale-radius: var(--lr-radius-pill);
  --lr-map-scale-padding-inline: var(--lr-space-s);
}
```

**Corner reservations:** when application chrome (a layers button, a sheet handle, a floating
header) owns part of a map edge, set `--lr-map-controls-inset-block-start`,
`--lr-map-controls-inset-block-end`, `--lr-map-controls-inset-inline-start` and
`--lr-map-controls-inset-inline-end` (each default `0px`) instead of measuring it. They push the native and initialization
control stacks inward on that logical edge (`inline-start` is the right edge under RTL), and the
legend and the pick, drawing and scene bars clear the same space.

One corner alone takes `--lr-map-controls-<corner>-inset-block` and
`--lr-map-controls-<corner>-inset-inline` (`<corner>` is `top-left`, `top-right`, `bottom-left` or
`bottom-right`, the control position vocabulary; each default `0px`; that is `--lr-map-controls-top-left-inset-block`, `--lr-map-controls-top-left-inset-inline`, `--lr-map-controls-top-right-inset-block`, `--lr-map-controls-top-right-inset-inline`, `--lr-map-controls-bottom-left-inset-block`, `--lr-map-controls-bottom-left-inset-inline`, `--lr-map-controls-bottom-right-inset-block` and `--lr-map-controls-bottom-right-inset-inline`), before and after
construction. The block inset offsets the corner from its row's edge and the inline inset from its
column's edge; the left corners are the inline-start corners, so they sit at the right under RTL.
The control row grows with the corner, so the legend (also under `legendClearance = 'corner'`) and
the pick, drawing and scene bars keep clearing it.

```css
/* Only the zoom stack moves down past an application search card. */
lr-map { --lr-map-controls-top-right-inset-block: 4rem; }
```

`controlsAvoid?: readonly Element[]` (property only) measures that chrome instead: it is observed
like `anchorAvoid` (size, page scrolling, visual viewport, once per animation frame), each
element's overlap with the map is reserved on its cheapest logical edge and added to that edge's
`--lr-map-controls-inset-*`, so every corner stack, the legend and the bars clear it; the authored
inset then acts as the gap beyond the element. Clearing it, removing an element or disconnecting
the map releases the observers.

```ts
map.controlsAvoid = [document.querySelector('.floating-search')!];
```

**Large spatial sources:** a catalog of a million logical geospatial records can stay in a
host-owned spatial service. Supply a hosted vector style URL, or a style object with vector tile
sources and layers, through `mapStyle`; the selected peer requests and renders tiles for the
viewport. The host owns durable records, spatial indexing, identity lookup, global bounds and
total counts. Keep those totals beside the map: a rendered-feature query describes the current
viewport, not the complete catalog. Tile density, zoom range and service response sizes remain
application decisions. This route does not require a million-feature inline GeoJSON collection.

Configure the selected engine's worker before constructing the map, as described below. For a
custom tile protocol, register `addProtocol()` from that same engine package before assigning a
style that uses its scheme (`@aceshooting/lyra-map` for the default, `maplibre-gl` for explicit
`engine="maplibre"`). The host protocol handler supplies real tile bytes and owns its transport,
authorization and cancellation. Remove registrations with `removeProtocol()` when no remaining
map uses them. A protocol registration is peer setup, not an `lr-map` provider property.
The fonts of a style are an exception: `glyphs` and `font-faces` addresses must be relative or
HTTP(S). An address on a custom protocol, `data:` or `blob:` is left out with a development warning
and the basemap labels that need it stay blank. A `label` in `dataLayers` is stricter: when the style has
no other accepted font source, the whole map fails to initialize. Serve the glyphs of a packaged map
from an HTTP(S) route, or remove `label`.

Use bounded `dataLayers` for changing selections or local overlays fetched by identity or spatial
query. Only the first 100 descriptors are inspected, and `markers` inspects at most 2,000 entries;
neither is a complete catalog browser. Stable unique feature IDs allow
`updateSourceData(sourceId, diff)` to update an applied generated GeoJSON source without replacing
the whole collection. Check its boolean result and retain the host's authoritative state; a later
controlled `dataLayers` assignment replaces imperative changes. Opaque GeoJSON handoff and
uncloned diffs avoid a Lyra deep copy, while the peer still parses, indexes, transfers and caches
data. The tile cache belongs to the peer; bounded wrapper DOM does not establish a bound on worker
heap or guarantee constant rendering cost as the source grows.

Markers and popups use the physical top-left origin required by MapLibre's projected transforms in
both LTR and RTL. Their text and surrounding controls retain logical direction-aware layout.

Live ancestor theme or token changes resolve the choropleth's stop colors and explicit or implicit
step base color again, as well as its opacity. These are paint-only updates on the existing fill
layer: the map instance, source, layer and viewport are preserved. Linear, logarithmic and step
modes use the same expression semantics at initial render and after a theme change.

**Readiness and declarative resources:** `whenStyleReady()` waits for the current style and
wrapper-owned resources for that style generation. After changing layer or source data on the same
style, await `whenIdle()` for the current resource and rendering work. Observe
`lr-map-style-load` and `lr-map-idle` for lifecycle notifications. Await these promises and handle
rejection when replacing styles or disconnecting; a returned `true` from a synchronous command
means admission, not asynchronous completion.

If the browser loses the WebGL context, the map keeps its canvas and waits for recovery.
After three seconds without a restore, it shows the localized WebGL error and rejects
pending and new `whenStyleReady()` and `whenIdle()` calls with `MapReadinessError`.
A later restore clears the notice and reapplies the latest declarative layers and feature
state. Call `whenIdle()` again to wait for the recovered map.

`whenControlsReady(): Promise<void>` waits for native control installation and public chrome hooks,
including default attribution. Await it after `whenStyleReady()` when measuring or styling installed
controls. Explicitly disabling all controls resolves after map construction. On a connected deferred
map, it waits for initialization rather than activating the map. Replacing `controls` or disconnecting
rejects the pending barrier with `AbortError`; initialization, invalid configuration or control
loading failure rejects with `MapReadinessError`. A style-only change preserves the controls
barrier. A completed promise describes its captured configuration; call again after assigning
`controls`.

Assign `mapStyle` and the optional `mapStyleDark` to use different light and dark basemaps.
Both accept a style URL or a style specification as a property. A single `mapStyle` works in
every mode. The pair follows the map's inherited color scheme, including scoped Lyra modes
and operating-system preference changes. Switching the active style restores declarative
overlays, images and generated layers through the same readiness lifecycle as a direct replacement.
For a point outline that follows the light or dark surface, set its `strokeColor` to
`'var(--lr-color-surface)'`. The map resolves the token on the host.

```js
map.mapStyle = lightBasemap;
map.mapStyleDark = darkBasemap;
```

URL `mapStyle` replacements and new objects on the modular peer use `setStyle(style, { diff: false })`.
Readiness waits for the replacement's committed `style.load` before capturing its catalog and
restoring owned layers, images and style overrides. Superseding an unfinished replacement also
rebuilds the style. This trades style diffs for reliable completion, including unchanged URL
responses and structurally equal new modular objects. Reassigning the exact same object is a no-op.
Loaded native MapLibre styles retain synchronous inline diffs. The live peer determines behavior;
`engine` changes apply after reconnect. Map and camera identity are preserved.

An engine error reported before the map's first style loads (an unreachable style URL, say) shows
the localized initialization fallback. Once the map has loaded, an error reported while a
replacement basemap loads keeps the map, its camera, markers, drawing and anchors: a failed sprite,
glyph or tile still lets the new style load and restore, and a style that cannot load rejects
`whenStyleReady()` with `MapReadinessError` and shows a `configuration-error` banner. Assigning
another `mapStyle` retries on the same map; the banner clears when a style loads.

**On-demand runtimes:** optional `lr-map` features load their code on first use, so a bundler that
splits chunks keeps them out of the initial bundle. Drawing and vertex editing load when `drawMode` (attribute `draw-mode`)
becomes `line` or `polygon` or `editDrawing()` is first called; `exportImage()` loads export
capture; `hash` loads URL ownership when it is anything but `false`, `null` or `undefined`;
`overlays`, `images`, `styleOverrides`, external data layers and `interactiveBasemapLayers` load
resource ownership when they are not the empty defaults; an `imageProvider` function loads
resource ownership too. Image preparation and basemap override ownership load only for
non-empty `images` and `styleOverrides`; `anchorLngLat` loads
anchor placement; the first native control (default attribution included) loads control
ownership; and the first `setFeatureState()`/`removeFeatureState()` loads feature state. A
non-empty `dataLayers` or a `choropleth` record loads the data-layer projection runtime: until it
arrives the map holds construction (or, on a live map, holds the generated-layer and resource
reconciliation), and the choropleth's derived legend, its data extent and `fitToData` see no rows.
`updateComplete`, `whenStyleReady()` and `whenIdle()` wait for it. Each
runtime is imported once per page and every element shares it. `whenStyleReady()` and
`whenIdle()` wait for a resource-ownership load and for any drawing, URL or feature-state load in
progress, so awaiting them is the deterministic way to wait; anchor placement, export and controls
stay asynchronous as before. Once a runtime has loaded, its APIs are synchronous again.
While one is loading, `editDrawing()`, `setFeatureState()` and `removeFeatureState()` return
`false` without retaining anything: await `whenIdle()` and call again. `undoDrawing()`,
`completeDrawing()`, `closeAnchor()` and `focusAnchor()` return `false` because no session or
placed anchor exists yet; `cancelDrawing()` still cancels an armed mode synchronously with the
usual `lr-map-draw-cancel` detail. A runtime that cannot load fails closed with the feature's
existing localized feedback: drawing shows its unavailable message, export rejects with
`capture-failed`, resources show the initialization fallback, URL ownership and requested controls
show the control-unavailable message (default attribution alone stays silent, as when its own code
cannot load), feature state shows its unavailable message, and an anchor stays hidden. Drawing
retries when drawing is requested again, feature state after a new style or connection, URL
ownership after reconnection, controls when they next change, export on its next call, and an
anchor for a new coordinate.

`overlays: LyraMapOverlays = {}` owns native `sources` (`{ id, source }`) and `layers`
(`{ layer, before?, interactive?, priority? }`). Descriptors are snapshotted as bounded plain data:
at most 128 sources and 128 layers, 50,000 values, 10,000 entries per array or record and 1 MiB of
text; a rejected assignment shows the localized initialization failure. A `geojson` source whose
`data` is a `Feature` or `FeatureCollection` object is the exception: that object is kept by
identity (its envelope is checked, its contents are left to the engine, as for `dataLayers`), so
large data stays outside that budget. That is the supported way to draw large styled GeoJSON with
native paint and layout expressions (`match`, `interpolate` on `["zoom"]`,
`["coalesce", ["feature-state", "x"], ["get", "x"]]`), `filter`, `minzoom`/`maxzoom`, symbol layers,
`before` ordering, interaction and feature state, all replayed after a `mapStyle` swap. Assign a new
`data` object (in a new `overlays` value) to update the native source in place with `setData`: its
layers stay, and its feature state is retired as for any data change. Mutating the retained object is
not observed; `updateSourceData(sourceId, diff)` also accepts an overlay GeoJSON source ID for
incremental diffs (re-applied from `data` after the next style swap). Hits skip an interactive layer
outside its `minzoom`/`maxzoom` at the fractional camera zoom, with `visibility: 'none'`, or whose
every opacity (a constant or a `["zoom"]`-driven `interpolate`/`step`) is `0`, so a hidden tier never
shadows a visible one.

Reassign a fresh `overlays` snapshot to change an owned layer's `paint`, `layout`, `filter`,
`minzoom` or `maxzoom`. When its `id`, `type`, source/source-layer binding and other structural
fields stay the same and its source does not need replacement, the wrapper applies those mutable
fields in place. Removed paint and layout
keys are unset; removing `filter` clears it, and omitted zoom bounds return to `0`/`24`. The native
source and layer stay installed, so feature state, image references and interaction attribution
survive the change. The `before` order planner also runs when a snapshot changes. Changing a
structural field, or using a peer without the needed mutation methods, takes the existing
remove/add path instead. A failed native mutation is rolled back while the current peer can still
be used; if restoration fails, ownership stays uncertain until a fresh style or peer can rebuild
the resources. Failures
produce the localized resource error, without exposing the native exception or claiming readiness
for a partial update. Keep the application snapshot authoritative and await `whenIdle()` after a
successful assignment before relying on the new rendering.

```js
mapEl.overlays = {
  sources: [{ id: 'communes', source: { type: 'geojson', data: communes /* 600k values */, promoteId: 'code' } }],
  layers: [{ interactive: true, before: 'place-labels', layer: {
    id: 'communes-fill', type: 'fill', source: 'communes', minzoom: 9, maxzoom: 14,
    filter: ['==', ['get', 'level'], 'commune'],
    paint: {
      'fill-color': ['coalesce', ['feature-state', 'color'], ['get', 'color']],
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0, 10, 0.6],
    },
  } }],
};
await mapEl.whenIdle();
const target = { origin: 'overlay', source: 'communes', id: 'LU0101' };
if (!mapEl.setFeatureState(target, { color: '#0d6efd' })) {
  // The first call only starts loading the feature-state code.
  await mapEl.whenIdle();
  mapEl.setFeatureState(target, { color: '#0d6efd' });
}
```

For an empty vector style constant without eagerly loading `LyraMap` or registering `<lr-map>`, import `LYRA_MAP_EMPTY_STYLE` (and the `LyraMapStyleSpecification` type) from `@aceshooting/lyra-ui/components/media/map/map-empty-style.js`.
