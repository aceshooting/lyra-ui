<!-- GENERATED from llms/media/lr-map.md -->

# `lr-map`

- **Import** `import '@aceshooting/lyra-ui/components/lr-map.js';` (stable alias, registers tag)
- **Class** `LyraMap`, unregistered from `@aceshooting/lyra-ui/components/media/map/map.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** any one of `@aceshooting/lyra-map`; `maplibre-gl`; `dompurify` only for extra features — see `llms/peers.md`
- **Themeable via** 107 parts, 199 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `legend-stack`: `--lr-map-legend-stack-gap`
- [Shared guides](../index.md#library-wide-topics)

---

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

### Route playback

Assign a timestamped GPS point list to `.playbackTrack` to show a route head and the trail so far.

Set `playback-controls` (`playbackControls`, default false) for a transport row below the map
canvas. The map's configured block size includes the row. It shares the map's playback clock and
provides play/pause, elapsed-time scrubbing,
rate selection and camera follow. Its controls are disabled when the track has no positive
time span. The scrubber displays time relative to the first point. `seekTrack()` and playback
event payloads continue to use absolute track timestamps.

Programmatic playback, rate and follow changes are reflected in the controls. Seek while playing
to continue from the new position. A natural end leaves the scrubber at the final point, and the
next Play starts again from the first point. Keep using `lr-map-playback-progress` and
`lr-map-playback-ended` for application content such as photos.

`LyraMapTrackPoint { readonly time: number; readonly longitude: number; readonly latitude: number }`
uses epoch or elapsed milliseconds and WGS84 degrees. Supply up to 16,384 observations in
strictly increasing time order. Assignment snapshots the points, stops playback and starts at
the first observation. Invalid coordinates, nonfinite or duplicate times, out-of-order points,
and oversized or empty lists clear the route. A single observation displays a stationary head.
The trail preserves every reached observation, including when a fast playback tick spans several
points. An application with a longer track can replay separate segments.

Use `map.setPlaybackTrack(points, { allowEqualTimestamps: true })` to retain observations with
equal timestamps in their original order. Times must still be nondecreasing and other validation
is the same as for property assignment. At a tied timestamp, the trail includes every reached
observation and the head and progress index identify the last observation at that time. A track
whose timestamps are all equal displays its trail and stays paused.
The method accepts `LyraMapPlaybackTrackOptions { readonly allowEqualTimestamps?: boolean | undefined }`.

`playTrack(): boolean` starts or resumes a connected multi-point track and restarts a completed
one; it returns `false` in a document without a window, which has no frames to play on. `pauseTrack(): void` holds the current time. `seekTrack(time: number): boolean` clamps a finite
timestamp to the ends and preserves a running clock until the last sample. Read the boolean
`playbackPlaying` to synchronize a play/pause control. Set `playbackSpeed` (`playback-speed`,
default 1, range 1/16–64) to change the rate. The head follows a linear interpolation of latitude
and the shortest longitude interval. With reduced motion it steps between recorded observations.
Set `playbackFollow` (`playback-follow`, default false) to center the camera on the head. The default
`playbackFollowDuration` (`playback-follow-duration`) is 0 for immediate camera updates. Set it to
a duration up to 1,000 milliseconds to ease toward each new head position. Reduced motion keeps
camera updates immediate. Set `playbackFollowZoom` (`playback-follow-zoom`) to follow at a fixed
zoom within the configured map zoom range. Set `playbackFollowMinZoom` (`playback-follow-min-zoom`)
to raise the zoom when it is below a floor and preserve closer views. The fixed zoom takes precedence
when both are set. Leave both unset to preserve the current zoom.
A genuine disconnect stops the clock. Reconnecting displays the first observation and stays paused.

Set `.playbackPaint` with a `LyraMapPlaybackPaint` object to repaint the current route in place.

`LyraMapPlaybackPaint { readonly trailColor?: string | undefined; readonly trailWidth?: number | undefined; readonly trailOpacity?: number | undefined; readonly headColor?: string | undefined; readonly headRadius?: number | undefined; readonly headStrokeColor?: string | undefined; readonly headStrokeWidth?: number | undefined }`

`trailColor` and `headColor` default to `var(--lr-color-brand)`. `headStrokeColor` defaults to
`var(--lr-color-surface)`. All three accept CSS colors and token references. Widths and radius
use CSS pixels in `[0, 200]`, with defaults of 3 for `trailWidth`, 6 for `headRadius`, and 2 for
`headStrokeWidth`. `trailOpacity` defaults to 1 and clamps to `[0, 1]`. Assign `undefined` to
restore the default paint. Changing paint preserves the current time and playing state.

The modular and MapLibre engines both restore the current route after a style swap. When using
playback, reserve the native source
`lyra-track-playback` and the layer IDs `lyra-track-playback-trail` and `lyra-track-playback-head`.

### Composing independent map modules

`setOverlayGroup(key, { sources, layers, images, styleOverrides }, { order })` registers one
module's contribution without an application-side aggregator; `removeOverlayGroup(key)` removes
only that module's resources. Groups are appended after `overlays`, `images` and `styleOverrides`
in ascending `order` (default 0), then in first-registration order, so later groups paint above.
IDs stay unique across the property and every group. All writes in one task apply in one update,
and `whenIdle()` resolves after the latest merged state without rejecting for superseded writes.
Replace a group object to change it; never mutate it. `setOverlayGroup()` returns `false` for a
group that is not a plain object. Groups and the merged properties are read as own data: an
accessor, an unknown key, a sparse list or a field that is not an array (and a `null` `overlays`)
fails the merged input closed, exactly as the same mistake in `overlays` alone does, rather than
being skipped.

```ts
map.setOverlayGroup('roads', { sources: roadSources, layers: roadLayers }, { order: 20 });
map.setOverlayGroup('alerts', { layers: alertLayers, images: alertIcons }, { order: 60 });
await map.whenIdle();
map.removeOverlayGroup('roads');
```

The hand-written pattern below remains valid when one owner already assembles every module:

Keep one application owner of `overlays`. For example, publish eight module snapshots in this
explicit bottom-to-top order: districts, parcels, roads, transit, water, sensors, alerts, selection.
Each controller returns immutable `sources` and `layers` arrays with globally unique stable IDs
such as `city:roads:data` and `city:roads:fill`. These are application IDs; the aggregator never
prefixes or rewrites them. Freeze nested descriptor values too and treat retained GeoJSON as
immutable; create fresh descriptors when a controller changes. Keep large `data` objects by
reference instead of cloning or serializing them.

The tested **Independent Modules** story uses the following pure composition pattern (trusted
application snapshots, not an admission boundary for untrusted objects):

```ts
import type { LyraMapOverlays } from '@aceshooting/lyra-ui/components/media/map/map.class.js';

/** Application example, shared by the composition story and its tests. */
export const MAP_MODULE_ORDER = Object.freeze([
  'districts', 'parcels', 'roads', 'transit', 'water', 'sensors', 'alerts', 'selection',
] as const);
export type MapModuleName = typeof MAP_MODULE_ORDER[number];
export type MapModuleSnapshot = Required<LyraMapOverlays>;
export type MapModules = Readonly<Partial<Record<MapModuleName, MapModuleSnapshot>>>;

/** Match descriptor admission limits before publication, without visiting GeoJSON contents.
 * This example accepts plain immutable application descriptors, not canvas/other native objects. */
function validateDescriptors(sources: NonNullable<LyraMapOverlays['sources']>, layers: NonNullable<LyraMapOverlays['layers']>): void {
  if (sources.length > 128 || layers.length > 128) throw new Error('limit');
  let values = 0, text = 0;
  const visiting = new WeakSet<object>();
  const fail = (): never => { throw new Error('invalid-descriptor'); };
  const plain = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  const plainArray = (value: unknown): value is unknown[] => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype;
  const own = (value: object, key: string): unknown => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor) return undefined;
    if (!Object.hasOwn(descriptor, 'value')) return fail();
    return descriptor.value;
  };
  const safeKey = (key: string): void => { if (['__proto__', 'prototype', 'constructor'].includes(key)) fail(); };
  const addText = (value: string): void => { text += value.length; if (text > 1_048_576) throw new Error('limit'); };
  const walk = (value: unknown, depth: number): void => {
    values += 1;
    if (values > 50_000 || depth > 24) throw new Error('limit');
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'string') { addText(value); return; }
    if (typeof value === 'number') { if (!Number.isFinite(value)) fail(); return; }
    if (typeof value !== 'object' || visiting.has(value)) return fail();
    visiting.add(value);
    try {
      if (plainArray(value)) {
        if (value.length > 10_000) throw new Error('limit');
        for (let i = 0; i < value.length; i++) walk(own(value, String(i)), depth + 1);
      } else {
        if (!plain(value)) fail();
        const keys = Object.keys(value);
        if (keys.length > 10_000) throw new Error('limit');
        for (const key of keys) {
          safeKey(key);
          const descriptor = Object.getOwnPropertyDescriptor(value, key);
          if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail();
          addText(key); walk(descriptor!.value, depth + 1);
        }
      }
    } finally { visiting.delete(value); }
  };
  for (const { source } of sources) {
    if (!plain(source)) fail();
    const type = own(source, 'type');
    if (typeof type !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/u.test(type)) fail();
    const data = own(source, 'data');
    const envelope = plain(data) && (own(data, 'type') === 'FeatureCollection' && plainArray(own(data, 'features')) ||
      own(data, 'type') === 'Feature' && (own(data, 'geometry') === null || plain(own(data, 'geometry'))));
    if (type === 'geojson' && envelope) {
      const keys = Object.keys(source);
      if (keys.length > 10_000) throw new Error('limit');
      for (const key of keys) {
        safeKey(key); addText(key);
        const value = own(source, key);
        if (key !== 'data') walk(value, 1);
      }
      continue;
    }
    walk(source, 0);
  }
  for (const { layer } of layers) {
    if (typeof layer.type !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/u.test(layer.type)) fail();
    if (layer['source'] !== undefined && typeof layer['source'] !== 'string') fail();
    walk(layer, 0);
  }
}
function canonicalId(id: string): string {
  if (!id || id !== id.trim() || id.length > 128 || ['__proto__', 'prototype', 'constructor'].includes(id))
    throw new Error('noncanonical-id');
  return id;
}

/** Compose trusted application snapshots. IDs are never rewritten. External dependencies are
 * declared explicitly; callers must refresh those inventories when their basemap changes. */
export function composeMapModules(modules: MapModules, external: {
  readonly sources: readonly string[]; readonly layers: readonly string[];
} = { sources: [], layers: [] }): LyraMapOverlays {
  const sources = MAP_MODULE_ORDER.flatMap(name => modules[name]?.sources ?? []);
  const layers = MAP_MODULE_ORDER.flatMap(name => modules[name]?.layers ?? []);
  validateDescriptors(sources, layers);
  const sourceIds = new Set(external.sources.map(canonicalId)), layerIds = new Set(external.layers.map(canonicalId));
  for (const entry of sources) {
    canonicalId(entry.id);
    if (sourceIds.has(entry.id)) throw new Error(`duplicate-source:${entry.id}`);
    sourceIds.add(entry.id);
  }
  for (const entry of layers) {
    canonicalId(entry.layer.id);
    if (layerIds.has(entry.layer.id)) throw new Error(`duplicate-layer:${entry.layer.id}`);
    layerIds.add(entry.layer.id);
  }
  for (const entry of layers) {
    const source = entry.layer['source'];
    if (typeof source === 'string') canonicalId(source);
    if (entry.before !== undefined) canonicalId(entry.before);
    if (typeof source === 'string' && !sourceIds.has(source)) throw new Error(`missing-source:${source}`);
    if (entry.before !== undefined && !layerIds.has(entry.before)) throw new Error(`missing-layer:${entry.before}`);
  }
  const before = new Map(layers.map(entry => [entry.layer.id, entry.before]));
  for (const { layer } of layers) {
    const seen = new Set<string>(); let next: string | undefined = layer.id;
    while (next !== undefined && before.has(next)) {
      if (seen.has(next)) throw new Error(`cycle:${next}`);
      seen.add(next); next = before.get(next);
    }
  }
  // The component remains responsible for native order planning and bounded descriptor admission.
  return Object.freeze({ sources: Object.freeze(sources), layers: Object.freeze(layers) });
}

/** An application controller calls this once after batching its module changes. Validation runs
 * before the sole assignment; failures leave both the map and the last successful input intact. */
export function createMapModulePublisher(assign: (overlays: LyraMapOverlays) => void) {
  let previous: MapModules | undefined;
  return (modules: MapModules): boolean => {
    if (previous && MAP_MODULE_ORDER.every(name => previous?.[name] === modules[name])) return false;
    const overlays = composeMapModules(modules);
    assign(overlays);
    previous = Object.freeze({ ...modules });
    return true;
  };
}


const publish = createMapModulePublisher(value => { mapEl.overlays = value; });
try { publish(moduleSnapshots); }
catch (error) { reportCompositionDiagnostic(error); }
```

Collect all IDs before checking dependencies so modules can reference another module's source or
`before` layer regardless of publication order. If referencing basemap IDs, explicitly supply their
current source/layer inventories to validation, check collisions with them, and refresh those
inventories when changing styles. The self-contained example needs no external inventories.
This application preflight rejects noncanonical IDs (including surrounding whitespace), duplicate IDs, missing dependencies, cycles and the same aggregate descriptor budgets before assignment. It accepts trusted plain immutable native descriptors; canvas/native-object sources need their own validated application adapter. GeoJSON envelopes retain opaque data by identity outside the descriptor walk. Native option semantics remain the selected engine's responsibility. The map repeats bounded admission and native order planning; splitting resources into modules does not raise its limits.

A publisher can retain the last successful module references and skip publication when all eight
references are unchanged. Publish a fresh module snapshot on each change, then compose and make
exactly one assignment for the batch. Only update that reference cache after successful composition
and assignment. Duplicate IDs or missing dependencies reject the whole composition with a stable
application diagnostic; the last assigned aggregate remains intact. Remove a module by omitting its
snapshot, and resolve any dependent descriptors in the same batch. Unrelated module snapshots,
descriptors and GeoJSON retain their identity. Composition does not replace the map's native
lifecycle: resources replay after style changes, clicks keep `hit.origin === 'overlay'` and their
`sourceId`, and `setFeatureState({ origin: 'overlay', source: sourceId, id }, patch)` keeps the normal
identity and retirement rules described below. The story demonstrates style replay, attributed
selection, a module update/removal and a rejected conflicting module.

`images: readonly LyraMapImage[] = []` registers bounded image descriptors (`id`, `source`,
`width`, `height`, `pixelRatio`, `sdf?`), with SVG markup or a safe URL as the source: up to 1,024
images within an aggregate budget of 16,777,216 backing pixels and 8 MiB of encoded input, so a
sprite catalog fits. `sdf: true` registers a signed-distance-field image that `icon-color` and
`icon-halo-color` recolor. Reassigning `images` adds, replaces and removes images in place, without
removing or re-adding the layers that use them. These resources are restored after style
replacement; keep IDs distinct from basemap and generated resources. A URL source is HTTP(S), or
on the page's own custom-scheme origin (`app://host/...` when `location.origin` is `app://host`);
credentialed URLs fail with `unsafe-url`. A remote URL source that does not deliver its headers
and body within the image decode timeout fails with `fetch`.

`imageProvider?: LyraMapImageProvider` (attribute: false) supplies images on demand:
`(id) => LyraMapImage | null | undefined` (or a promise of one), called through the engine's
missing-image hook for an image ID a layer needs that neither `images` nor the basemap sprite has.
Return a descriptor with the same `id`; it is sanitized and rasterized like an `images` entry and
shares their count and encoded byte budgets. Intrinsic decoded pixels and requested backing pixels
each have a separate 16,777,216-pixel limit across both sources. A declined, invalid, failing or
over-budget image stays missing without failing the map. A provider image that exceeds a limit
also shows a localized image load error until the provider is replaced or cleared. Each ID is asked once per provider and its
pixels are re-added after a style swap; an ID later assigned through `images` is handed over to it,
and replacing or clearing the provider removes what it supplied. The engine waits for the provider
before laying out the symbols that need it, so `whenIdle()` covers it.

```js
mapEl.imageProvider = async (id) => id.startsWith('poi-')
  ? { id, source: { kind: 'url', url: `/sprites/${id}.svg` }, width: 32, height: 32, pixelRatio: 2 }
  : undefined;
```

`styleOverrides: readonly LyraMapStyleOverride[] = []` applies `paint` and `layout` records by `layerId` to existing unowned style layers. Reassign fresh
descriptors to change desired state; unsupported or conflicting resources fail closed.

An override can also set `before: 'layer-or-group-id'` to move its matched basemap layers below a
native layer or public overlay group, or `before: null` to move them above all other layers.
Omitting `before` leaves placement unowned; removing it restores the original position relative to
surviving unowned successors. Active managed placement takes precedence. This uses native moves
only, without copying sources or recreating layers.
Selector matches move as one group in their original style order; explicit-id and earlier-selector
precedence applies to the entire entry, including placement. A concrete member used as an anchor
names its whole managed group. Missing anchors append with a dev-mode warning; self-anchors,
identity conflicts and cycles across basemap and owned groups reject before resource mutation.
Ordering-enabled overrides share the 128-group and 4,096-total-layer limits with owned overlays;
the existing 64-entry and 1,024-selector-match limits still apply.

A basemap subject absent from the current style is deferred, including its paint/layout overrides,
without failing readiness. Later reconciliation or style loading retries it, so one stable binding
can name alternative provider layer IDs without clearing and rebinding around a style change.
Observed absence discards the former restoration baseline. Owned subjects, invalid input, peer
errors and ordering cycles still fail.

Unrelated layers keep their relative order. Changing `before` retains the restoration baseline;
an observed external relocation updates it while the explicit placement remains authoritative.
An external relocation observed before the next reconciliation or just before removal wins over
the former baseline. During owned-resource reconciliation, changes solely relative to owned IDs
cannot be distinguished from controlled removal/recreation: controlled placement takes precedence,
while changes across surviving unowned basemap IDs can still establish a new baseline. A new style
captures a new baseline, and observed missing layers lose their old baseline. As with paint
overrides, an external remove-and-recreate under the same ID without an observable absence needs a new style generation
to distinguish the replacement. Basemap overrides cannot move generated or registered layers:
use those layers' own `before` field.

```js
map.styleOverrides = [{ sourceLayer: 'boundary', layerType: 'line', before: null }];
// Release placement ownership and restore surviving original positions.
map.styleOverrides = [];
```

An overlay layer's `source` may name a source of the basemap style itself rather than one of
`overlays.sources`, for example a vector tile source plus its `source-layer`, so you can add a
highlight or a restyled copy of basemap features without registering the source twice; the layer is
restored after every style swap whose new style still defines that source. Color-valued `paint`
strings in overlay layers and `styleOverrides` may be theme tokens (`var(--brand)`), `currentColor`
or CSS color functions (`oklch()`, `color-mix()`, `light-dark()`, …), also inside expressions. They
resolve against the host, convert to sRGB (engines parse only sRGB notations) and re-resolve when an
ancestor theme, class, style or color scheme changes; an unresolvable token fails closed like any
other invalid resource.

```js
map.overlays = {
  layers: [{ layer: { id: 'poi-highlight', type: 'circle', source: 'openmaptiles', 'source-layer': 'poi',
    paint: { 'circle-color': 'var(--lr-color-brand)', 'circle-radius': 6 } } }],
};
```

**Basemap selectors and the style catalog:** an `interactiveBasemapLayers` or `styleOverrides`
entry names one layer by `layerId`, or selects every layer of the current style whose `source`,
`sourceLayer` and `layerType` match the fields it gives (`LyraMapStyleLayerSelector`), for example
`{ sourceLayer: 'poi', layerType: 'symbol', paint: { 'icon-opacity': 0.4 } }`. An explicit id wins
over a selector and an earlier selector over a later one; an entry with both an id and a selector,
or with an empty selector, fails closed. Selectors re-match after each style swap, and a selector
may expand to at most 1,024 overridden layers. The read-only `styleLayers`
(`{ id, type, source?, sourceLayer? }[]`, at most 4,096) and `styleSources` (`{ id, type }[]`, at
most 1,024) list what the current `mapStyle` loaded, before the element added its own resources.
Both are frozen, empty until the style has loaded and replaced on every style swap; read them after
`lr-map-style-load` or `whenStyleReady()`.

`LyraMapDataLayer` includes GeoJSON and explicitly discriminated `vector`, `raster`, `image`, and
`canvas` descriptors. Tile descriptors use `source`; vector descriptors also require `sourceLayer`
and `render`. Image descriptors use `url` and canvas descriptors retain an `HTMLCanvasElement`;
both require four `coordinates` ordered top-left, top-right, bottom-right, bottom-left. External
layers accept `before`, `minZoom`, `maxZoom`, `opacity`, and `category`. GeoJSON and vector labels
use `label: LyraMapLabelOptions` with exactly one `field` or `expression`; text needs a style with
a glyph provider. A `haloWidth` above 0 without a `haloColor` draws the halo in
`--lr-color-surface`. Image/canvas interaction tests the full four-corner footprint, including
transparent pixels, and reports `sourceId` without inventing feature identity or `sourceLayer`.

For a retained canvas, change `redrawRevision` (default `0`, a nonnegative safe integer) in a
fresh `dataLayers` array after drawing. With `animate: false`, this uploads the new pixels once
without replacing the source or its layers. Repeating a revision does not request another upload.
An already animated canvas keeps its animation policy. Coordinate and revision changes can be
assigned together. Missing native upload support fails through the map's resource-error path.

Image-layer `url` also accepts strict base64 PNG/JPEG/WebP data URLs and blob URLs from the
current document origin. SVG and other local formats are rejected. Local image preparation has a
1 MiB byte limit, a 2,048-pixel per-axis limit, a 4,194,304-pixel limit and a 15-second deadline.
The map owns a separately validated object URL; it never revokes the caller's blob URL. Retained
local URLs share an 8 MiB encoded-byte retention budget, including older URLs awaiting native retirement.
This local-source budget is separate from the atlas-image budget used by `images` and `imageProvider`.
Keep an input blob URL available until preparation finishes. The owned URL survives style replay
and is released after its native use retires or the map disconnects. Tile and remote image URLs
are HTTP(S), or on the page's own custom-scheme origin (`app://host/...`); credentials and other
custom-scheme origins are refused. The vouching origin is the map's own window (after adoption into
another window, that window's); an opaque-origin document, such as a sandboxed frame, admits only
HTTP(S) sources.

Paint-only data-layer and choropleth changes request one repaint per synchronous mutation batch.
Equal paint produces no repaint; camera movement is not needed to show a metric or theme change.

**Interactions:** owned overlay layers enter hit testing only with `interactive: true`.
Migration: an overlay layer without the flag no longer receives `lr-map-click`, `lr-map-contextmenu`,
or feature enter/leave events, and `priority` alone does not enroll it. Add `interactive: true` to
each overlay layer that must stay clickable.
Data layers and the choropleth are interactive by default and accept `interactive: false`.
Interactive layers accept an optional `priority`. Enroll basemap layers explicitly through
`interactiveBasemapLayers`.
`lr-map-click`, `lr-map-contextmenu`, `lr-map-feature-enter`, and `lr-map-feature-leave` report routed interaction data;
every interaction detail, `lr-map-pick` included, carries `point` (container CSS pixels, as `project()`
reports) and viewport `clientX`/`clientY` (`LyraMapInteractionPosition`); a keyboard activation reports
the view centre. Enable `coordinateMenu` (attribute `coordinate-menu`, default false) for a
coordinate action menu on secondary click, the Context Menu key or Shift+F10 on the map canvas.
The copy action writes latitude then longitude with six dot-separated decimal places, whatever the
locale, and shows localized feedback. The longitude is wrapped into [-180, 180] after the view
has crossed a world copy, so the copied text, the event and the web link stay within ±180°.
A settled write emits `lr-map-coordinate-copy` with frozen `{ lngLat, text, success }`.
The copy item's `mapCopyCoordinates` string receives `{lat}` and `{lng}`, formatted for the
effective locale with six decimals, so `strings = { mapCopyCoordinates: 'Copy {lat}, {lng}' }`
shows the point. The default English text, `Copy latitude, longitude`, does not use them.
Set `mapsUrlTemplate` (attribute `maps-url-template`, default empty) to add a web link, for example
`https://www.openstreetmap.org/?mlat={lat}&mlon={lng}`. The menu inherits direction and can be
styled through `::part(coordinate-menu-popup)`. Prevent `lr-map-contextmenu` to veto opening.
The menu's own `lr-show`/`lr-hide`/`lr-select` lifecycle stays inside the map, it uses the map's
`strings`, and a menu that cannot open is dismissed instead of staying pending.
Escape returns focus to the canvas. Moving the map or clicking elsewhere dismisses the menu.

Open a custom menu at the pointer without touching the engine:

```ts
map.addEventListener('lr-map-contextmenu', (event) => {
  const { clientX, clientY, lngLat } = event.detail;
  menu.dataset.lngLat = lngLat.join(',');
  menu.showAt({ x: clientX, y: clientY });
});
```

legacy `lr-map-click` and cluster payloads remain available. `pickMode = false` (attribute `pick-mode`) enables a temporary
coordinate-picking session when set to true; `lr-map-pick` also supports keyboard center selection.
`keyboardActivation = false` (attribute `keyboard-activation`) opts in to keyboard activation: while
the map canvas has focus, an unmodified, non-repeated Enter or Space activates the interactive feature
at the view center (the camera center, inside any `cameraPadding`) through the same hit query and
priority as a click there, and emits `lr-map-click` with `trigger: 'keyboard'` (pointer clicks carry no
`trigger`). An empty center still emits a click without `feature`. It does nothing in pick mode, while
drawing is armed, or while the map is disabled or inert; unset, both keys are left to the browser.
`setFeatureState(target, patch)`, `getFeatureState(target)`, and `removeFeatureState(target, key?)`
use stable source/feature IDs and an optional `origin` (`choropleth`, `data-layer`, `overlay`, or
`basemap`). Check boolean admission and retain application state across source identity changes;
the first write returns `false` while the feature-state runtime loads (see **On-demand runtimes**).
`hash = false` opts out of URL camera synchronization; use true or a distinct string key to opt in.
With `hashFormat: LyraMapHashFormat = 'named'` (attribute `hash-format`) the camera is the
`#map=zoom/lat/lng[/bearing[/pitch]]` field (or the given key); other `&`-separated tokens are
preserved. `hashFormat = 'unnamed'` with `hash = true` reads and writes the raw engine's unnamed
form, `#zoom/lat/lng[/bearing[/pitch]]`, so existing deep links keep working: the camera is the
leading token without `=`, named fields after it are kept, and a fragment of named fields only gets
the camera prepended. A string `hash` under `'unnamed'` is invalid and shows the localized hash
message. An enabled `hash` delays map construction until URL ownership has loaded, so a valid
initial hash still sets the first camera, and it takes precedence over a queued initial
`fitBounds()`/`fitToData()` or a camera command (`jumpTo()`/`easeTo()`/`flyTo()`) queued before construction. Only a valid camera in the owned field or token suppresses that fit: an
absent, unrelated (`#section`) or malformed fragment leaves the fit to run, and a malformed owned
value is left untouched (no camera is written over it) until navigation replaces it.
`controls` also supports `geolocate` and `attribution` options; geolocation errors are sanitized in
`lr-map-geolocate-error`, and out-of-bounds reports use `lr-map-geolocate-out-of-bounds`. A
successful location, which only the user's activation of the geolocate button can start, emits
`lr-map-geolocate` with frozen `LyraMapGeolocateDetail { lngLat, accuracy }` (`accuracy` in metres),
again for each position update while the control tracks the user. Use it to store the position or
to compare it against your own bounds.
`lr-map-pointer-move` (frozen `LyraMapPointerDetail { lngLat, point }`) reports the mouse position
at most once per animation frame whatever lies under it, for tooltips and coordinate read-outs, and
`lr-map-pointer-leave` (detail `null`) follows when it leaves the map. `lr-map-feature-enter`,
`lr-map-feature-leave`, `lr-map-contextmenu` and `lr-map-pick` add `feature`, the hit as a detached,
deeply frozen GeoJSON `Feature` (`LyraMapFeature`) with its `[longitude, latitude]` geometry. That
geometry is the rendered one, so a large feature may be clipped to the tiles around the pointer, and
`geometry` is `null` above 100,000 coordinate values. Disconnecting the map clears its hover state without emitting
`lr-map-feature-leave` or `lr-map-pointer-leave`. Clear any tooltip or highlight when removing the map.

**Drawing:** `drawMode: LyraMapDrawingMode = 'none'` (attribute `draw-mode`) arms `line` or `polygon` drawing. The
controls render as soon as a mode is armed; the session starts once the drawing runtime has loaded
and the style is ready, and `whenIdle()` covers that load. Pointer
vertices and the keyboard center/undo/finish/cancel controls share one temporary session.
`undoDrawing()`, `completeDrawing()`, and `cancelDrawing()` return boolean admission.
`lr-map-draw-start`, `lr-map-draw-change`, `lr-map-draw-complete`, and `lr-map-draw-cancel` carry
immutable `LyraMapDrawingSnapshot` data (cancel adds a reason). Completion supplies geometry and
metrics: length in metres, area in square metres, and a geographic centroid. The 512-vertex cap
and simple-geometry, polar and antimeridian validation reject unsupported shapes. Persist the
completed snapshot in application state: temporary drawing resources are not a durable layer.
`editDrawing(snapshot)` explicitly starts editing a completed snapshot; completion does not
implicitly reopen it unless `drawingCompleteBehavior = 'edit'` (attribute
`drawing-complete-behavior`, reflected, default `'clear'`; an unsupported value normalizes to
`'clear'`) is set: then the completed shape stays on the map as
an edit session, opened synchronously right after `lr-map-draw-complete`, and finishing that edit
commits and clears it. `drawingFinishBehavior = 'clear'` (attribute `drawing-finish-behavior`,
reflected; an unsupported value normalizes to `'clear'`) set to `'keep'` makes Finish
(`completeDrawing()`) on any edit session commit (`lr-map-draw-complete`) and keep the edit open,
so the committed shape stays visible and editable and each later Finish commits again; cancel,
Escape or `cancelDrawing()` ends it. `drawingSticky = false` (reflected attribute `drawing-sticky`) set to `true`
keeps `drawMode` armed after a completion or a user cancel (cancel action, Escape,
`cancelDrawing()`), or re-arms it when the edit opened by `'edit'` ends (under `'keep'`, only once
it is cancelled), so the next shape starts at once without listeners re-assigning `drawMode`. The
sticky flag is read when that edit ends: clearing it while the edit is open leaves `drawMode` at
`'none'`. Pick mode, disabling and mode changes still disarm. Before the drawing runtime has loaded it returns `false` without reading the
snapshot and starts the load; await `whenIdle()` and call it again. Keyboard vertex handles and
pointer edits update the same session. Arrow keys move a focused vertex in screen direction in both
LTR and RTL, because the map canvas is never mirrored.
Use `whenIdle()` to await temporary rendering work.

While drawing, a dashed rubber band runs from the last vertex to the pointer (and, for a polygon,
on to the first vertex). A press within 12 CSS pixels of a polygon's first vertex, once it has three
vertices, completes it as clicking near the start does in common drawing tools. While the map
canvas has focus, Enter completes the drawing (or an edit) and Backspace removes the last vertex;
the canvas advertises them through `aria-keyshortcuts`, and the visible buttons remain the
discoverable path. A drawing or edit session survives a `mapStyle` swap: its temporary resources are
rebuilt on the new style and a captured vertex drag is released (the `style-change` cancel reason is
no longer reported). `lr-map-draw-change` fires for every intermediate drag position, so recompute
derived state on `lr-map-draw-vertex-end` (`LyraMapDrawingVertexEndDetail`, the snapshot plus the
moved vertex `index`), fired once when a drag that moved the vertex is released and after each
keyboard vertex move. Setting `drawingMeasurements` to `true` (attribute `drawing-measurements`;
default `false`) shows
localized, decorative on-map labels (`drawing-measurement`, with `data-kind` `segment`, `closing`,
`area` or `length`): every segment length, a polygon's closing segment and its area at the centroid,
and a line's total length; the same total is written beside the vertex count as `drawing-summary`
for assistive technology. Lengths are metres or kilometres through `Intl.NumberFormat` in the
component locale, areas `mapSquareMeters`/`mapSquareKilometers`. The temporary drawing, its rubber
band and the vertex handles use `--lr-map-drawing-color` (default: the brand accent), re-read after
a theme change.

**Anchored content:** `anchorLngLat` is the sole declarative open request for the `anchor` slot.
Its first coordinate loads anchor placement; placement, already asynchronous, follows that load.
`anchorBoundary?: LyraMapAnchorBoundary` accepts connected same-document elements (one element or
a dense array of at most 32). `anchorSafeArea?: LyraMapAnchorSafeArea` adds nonnegative finite
logical CSS-pixel edges (`blockStart`, `inlineEnd`, `blockEnd`, `inlineStart`); omitted edges are
zero, explicitly invalid edges fail closed. Placement intersects boundaries with the allocation
and retains its 8px padding. If the geographic target remains on the map but lies outside that
intersection, the panel shifts fully inside the available area; changing the safe area never
moves the map camera or changes `anchorLngLat`. An off-map target or collapsed allocation hides
the panel. `anchorClosable = false` (attribute `anchor-closable`) leaves content passive; enabling it adds a
close button and nonmodal Escape handling. `focusAnchor()` explicitly focuses eligible visible
content synchronously; `closeAnchor()` closes a currently visible anchor. Both return booleans.
`lr-map-anchor-close` reports `api`, `close-button`, or `escape`; focus return respects ownership.
The close button is exposed as `anchor-close`. `anchorCloseAppearance = 'text'` (attribute
`anchor-close-appearance`, reflected; `'text' | 'icon'`, unsupported values normalize to `'text'`)
keeps the bordered button showing the localized `close` string. `'icon'` renders the close button
`lr-map-anchor` uses: a borderless icon button whose accessible name is the localized `close`
string, showing the library close glyph inside part `anchor-close-icon` (replace the glyph through
the `anchor-close-icon` slot), with hover and press painted from
`--lr-map-popup-close-button-hover-bg`/`-hover-color` and `--lr-map-popup-close-button-active-bg`/`-active-color`,
so slotted and child anchors on one map can share a single close style:

```html
<lr-map anchor-closable anchor-close-appearance="icon"></lr-map>
```

The panel (`anchor`) is a column: the slotted content
scrolls inside `anchor-body` (`min-block-size: 0`) and `anchor-close` below it stays visible. A
consumer that moves `anchor-close` to the header corner through `::part(anchor-close)` sets
`--lr-map-anchor-close-reservation` to pad that logical edge of `anchor-body`. Both this surface
and `lr-map-anchor` use `--lr-map-anchor-bg`, `--lr-map-anchor-radius`, `--lr-map-anchor-padding`,
`--lr-map-anchor-shadow` and `--lr-map-anchor-body-overflow`, plus `--lr-map-anchor-color`,
`--lr-map-anchor-z-index` (replaces the automatic rank), `--lr-map-anchor-overflow` (the panel itself),
`--lr-map-anchor-close-inline-size`, `--lr-map-anchor-close-block-size` and `--lr-map-anchor-close-z-index`. To place the close action over a
card, set `--lr-map-anchor-close-position: absolute`, its logical offsets through
`--lr-map-anchor-close-inset-block-start` and `--lr-map-anchor-close-inset-inline-end`, and
optionally `--lr-map-anchor-close-margin: 0`. Use a uniform length for the padding token. For a rich card with
a fixed header and scrolling details, prefer an `lr-map-anchor` child: its close button owns its own
column at the block-start, inline-end corner, so the header never runs under it, and its `body`
scrolls. To keep such a card in the `anchor` slot, set `anchorFill = false` (attribute `anchor-fill`,
reflected) to `true`: `anchor-body` stops scrolling and becomes a column that shrinks the slotted
card to the panel, so the card's own details region (`flex: 1 1 auto; min-block-size: 0;
overflow: auto`) scrolls with no wrapper. The body then reserves no close room; the slotted content
inherits `--lr-map-anchor-close-reservation`, so the card pads only its header with it:

```html
<lr-map anchor-closable anchor-fill style="--lr-map-anchor-close-reservation: 2.5rem">
  <article slot="anchor" style="display: flex; flex-direction: column; min-block-size: 0">
    <h3 style="padding-inline-end: var(--lr-map-anchor-close-reservation)">Station 12</h3>
    <div style="flex: 1 1 auto; min-block-size: 0; overflow: auto">Long details</div>
  </article>
</lr-map>
```

Move the close action into the reserved header corner with
`lr-map::part(anchor-close) { position: absolute; inset-block-start: 0; inset-inline-end: 0; }`;
the positioned `anchor` panel is its containing block.

`anchorAvoid?: readonly Element[]` (property only) keeps anchors clear of application chrome
without measuring it: the map observes each element's size, page scrolling and the visual
viewport (once per animation frame), intersects each with the map and reserves the overlap on its
cheapest logical edge (a full-width header reserves `blockStart`, a full-height side sheet its
inline edge). The result is folded into `anchorSafeArea` edge by edge, the larger inset winning,
for the `anchor` slot and every `lr-map-anchor` child without its own `safeArea`. Clearing it,
removing an element or disconnecting the map releases the observers. `anchorAvoidGap` (attribute
`anchor-avoid-gap`, CSS pixels, default `0`) keeps that much extra room beyond each edge an
obstacle reserves, so a panel never sits flush against it; edges no obstacle reserves stay zero.
Overlaps are measured in the map's own CSS pixels, so a map inside a `transform: scale()` or CSS
`zoom` ancestor reserves the same insets as an unscaled one. When `anchorAvoid` overlaps the map,
an invalid `anchorSafeArea` (an explicitly `undefined` edge, an unknown key or a non-plain object)
still hides the anchor rather than being repaired by the merge.
Obstacles that are not rendered reserve nothing: detached, zero-size, `display: none` or
`visibility: hidden` (also inherited). A change to the `style`, `class` or `hidden` attribute of an
obstacle or of any ancestor it inherits visibility from re-measures it.

`anchorAvoidSides?: readonly LyraMapAnchorAvoidObstacle[]` (property only) names the side of an
obstacle anchors stay on, for chrome whose cheapest edge changes with its size: a floating search
bar whose results list opens becomes taller than it is wide, and the cheapest edge would then
squeeze the panel into a column beside it. Each `{ element, side }` entry is observed like an
`anchorAvoid` element; `side: LyraMapAnchorAvoidSide` is `'block-end'` (below it), `'block-start'`
(above it), `'inline-start'` or `'inline-end'` (before or after it in the map's reading direction,
so they swap under RTL), or `'auto'`, the cheapest edge (also used for an unknown side). An element
in both lists takes its side from `anchorAvoidSides`; one listed only there is added. Entries are
read once on assignment; assign a new array to change a side.

```ts
const search = document.querySelector('.search')!;
map.anchorAvoid = [document.querySelector('header.app-bar')!, search];
map.anchorAvoidSides = [{ element: search, side: 'block-end' }];
```

**Multiple anchored panels:** when several panels must be open at once, each opened and closed by
its own owner, use `lr-map-anchor` children (see its section below) instead of the single `anchor`
slot. They render through the `anchors` slot, are placed exactly like the slot anchor, and use this
element's `anchorSafeArea` and `anchorBoundary` while their own `safeArea` and `boundary` are
`undefined`. The two kinds coexist: `closeAnchor()`, `focusAnchor()` and `lr-map-anchor-close`
concern only the `anchor` slot, and the slot panel joins the children's paint and Escape order only
while the map places at least one child anchor.

**Initialization and image export:** `initialization: LyraMapInitialization = 'visible'` defers
construction until visible; `idle` schedules idle construction and `eager` requests immediate
construction. `interaction` waits for the first input on the element (pointer press, touch, wheel,
key press or click) and shows the localized `initialization-activate` button over the placeholder,
so keyboard and screen-reader users can start the map; focus moves to the map canvas when the map
was started from that button. `initializationDelay?: number` (attribute `initialization-delay`,
milliseconds) also starts an `interaction` map that long after it connected; leave it unset to wait
for input only. Until then `map` is undefined and `whenStyleReady()`/`whenIdle()` wait; camera
commands and fits queue as usual. Deferred UI exposes `initialization-placeholder` and
`initialization-control`.
Static `LyraMap.preload(engine)` loads the engine without constructing a map.
`exportImage(options?: LyraMapImageExportOptions): Promise<Blob>` captures the current native
frame with `type` of `image/png` (default), `image/jpeg`, or `image/webp`. Attribution is included
by default, including admitted source credits and custom attribution, in the control's
`attributionOrder` (custom credits first when `'declared'`); every credit is sanitized before
credits are compared by text, so a source credit that sanitizes to nothing fails the export with
`attribution-failed` in either order; preserve required credits
when sharing an export. DOM markers, popups and slotted overlays are excluded. Export waits for
current-frame readiness; handle rejection as `LyraMapImageExportError` with a sanitized `code`.
`lr-map-export-error` carries `LyraMapImageExportErrorDetail`, never raw renderer errors. The first
call loads the export runtime; options are still admitted when the call is made, and a runtime that
cannot load rejects with `capture-failed`. The credit strip is sized in CSS pixels of the map, so it
stays the same size on a high-density display, wraps at spaces (a single word wider than the strip is
split), and is drawn right-to-left, aligned to the right edge, inside an RTL map.

**Properties:**

- `engine: LyraMapEngine = 'modular'` — selects the optional `@aceshooting/lyra-map` companion.
  Set `engine="maplibre"` before connecting to explicitly use the full canonical `maplibre-gl`
  peer. A missing selected engine shows a localized fallback; it never selects another engine.
  Later changes take effect after disconnect/reconnect. Native compatibility includes the full
  engine payload and is a separate opt-in from the modular default.
- `center: readonly [number, number] = [0, 0]`
- `zoom: number = 2` — `center` and `zoom` are the declarative camera. Assigning either moves the
  map without emitting anything. When the camera settles after a user gesture, `fitBounds()` or a
  camera command (`flyTo()`/`easeTo()`/`jumpTo()`), the
  element writes that camera into both and reports it through `lr-map-view-change`, so its next
  update never resets it, and a later, different assignment still moves the map. Assigning a value
  the map already shows moves nothing, so echoing a reported camera back, however late, never stops
  an animation or gesture. An assignment that does interrupt one (a fit still animating, a
  gesture's inertia) applies the whole declared camera, `center` and `zoom` alike, so the axis you
  did not assign is not left wherever the interrupted movement stopped; with nothing in flight,
  only the assigned axis moves. Because both track the settled camera, a map rebuilt after a
  disconnect/reconnect opens at the last settled camera rather than the originally declared one.
  `center` is compared by value against the last value assigned: a new array holding the same two
  numbers (a parent re-render rebuilding its arrays) is not a new request, even after a gesture,
  fit or camera command, so it never pulls the map back over the user's pan. Assign a different
  value to move the map, or call `jumpTo({ center })` to re-centre on the value already assigned.
  **Behavior change:** an equal re-assignment used to re-centre the map after a pan.
- `minZoom?: number` (attribute `min-zoom`) and `maxZoom?: number` (attribute `max-zoom`) — camera
  zoom limits in `[0, 24]`, forwarded to the engine at construction and whenever they change.
  Unset keeps the engine's `[0, 22]` (`maxZoom` defaults to `minZoom` when that is above 22).
  Gestures, `zoom`, the URL `hash`, `flyTo()`/`easeTo()`/`jumpTo()`, and the `maxZoom` of
  `fitBounds()`/`fitToData()` are all clamped into them. Raising `minZoom` above the camera (or
  lowering `maxZoom` below it) moves the camera inside and writes the clamped value into `zoom`,
  without an `lr-map-view-change`. A non-finite value counts as unset; an explicit
  `minZoom > maxZoom` pair is ignored as a whole, with a development-mode warning.

  ```js
  mapEl.minZoom = 5;   // country view at most
  mapEl.maxZoom = 21;  // building level at least
  ```
- `cameraPadding?: LyraMapPadding` (attribute: false) — screen pixels (`top`, `right`, `bottom`,
  `left`; an omitted, negative or non-finite side is `0`) the camera is measured inside, applied to
  the engine persistently. Every fit (`fitBounds()`, `fitToData()`) frames inside it, and the
  `bounds` that `lr-map-view-change` and `lr-map-move` report is the visible box inside it, so a
  panel or toolbar covering part of the map does not hide what the map frames. Changing it keeps
  the geographic centre fixed, shifts the picture and is not reported as a camera change. Sides are
  physical, not logical.
- `canvasTarget?: LyraMapCanvasTarget` (property only) — a connected same-document ancestor
  element or `'viewport'` that the canvas fills. The host remains the usable rectangle: native
  controls, legend and toolbars stay in it, and the camera automatically adds the target-to-host
  insets. `cameraPadding` is additional space inside that rectangle; per-fit padding is additional
  to both. `getVisibleBounds()` and movement-event bounds use the padded host, while
  `getVisibleBounds({ padded: false })` explicitly reads the whole canvas. `project()`,
  `unproject()` and pointer positions remain canvas-local CSS pixels.

  ```ts
  import '@aceshooting/lyra-ui/components/lr-map.js';
  import type { LyraMapCanvasTarget } from '@aceshooting/lyra-ui/components/lr-map.js';

  const target: LyraMapCanvasTarget = mapElement.parentElement!;
  mapElement.canvasTarget = target; // The host occupies the uncovered part of this ancestor.
  mapElement.cameraPadding = { top: 12 }; // Extra breathing room inside the host.
  // Or use mapElement.canvasTarget = 'viewport' for the current visual viewport.
  mapElement.canvasTarget = undefined; // Restore the ordinary host-sized canvas.
  ```

  The allocation follows resize, scroll, layout and transform changes. Translation and positive
  axis-aligned scaling work beneath transformed, filtered and container-query ancestors without
  moving the canvas out of its shadow root. A target must contain the entire host rectangle;
  partial containment, an unrelated/disconnected target, rotation, skew, perspective or a
  reflected/zero scale restores ordinary host layout and removes the automatic insets. Ordinary
  ancestor overflow/paint clipping still applies; this option does not escape it or move content
  into the top layer. Use a containing panel whose clipping permits the intended paint extent.

  If authored padding collapses the usable region in an active extent, padded bounds return
  `null` and live fits return `false`; the engine keeps the valid automatic host inset until the
  padding becomes usable again. A per-fit padding that consumes the remaining region is also
  refused. Explicit whole-canvas bounds remain available. Changing the allocation preserves the
  geographic camera and emits no synthetic `lr-map-view-change`; clearing the option or
  disconnecting the map releases extent tracking. Leaving it unset preserves existing behavior.
- `renderWorldCopies?: boolean` (attribute: false) — forwarded to MapLibre when its map is
  constructed. Leave it unset to preserve MapLibre's own current default; set `false` before
  construction to stop repeating the world horizontally. This is a construction-time option, so a
  later change takes effect after the component is disconnected and reconnected.
- `refreshExpiredTiles: boolean = true` (attribute `refresh-expired-tiles`) — whether the
  constructed map re-requests raster, raster-DEM and vector tiles once their `Cache-Control` /
  `Expires` headers say they expired. The default forwards nothing, so the engine's own default
  (refresh, every tile loaded with `fetch()`) stays in force. Set `refresh-expired-tiles="false"`
  to keep expired tiles; plain raster tiles may then load through an image element, so a
  [Content Security Policy](#content-security-policy) can allow the tile host in `img-src`
  instead of `connect-src`. A `true`-defaulting boolean: write `"false"`, not attribute absence,
  to opt out. Construction-time only, like `renderWorldCopies`.
- `mapStyle?: LyraMapStyleSpecification | string` (attribute: false) — required before a map is
  constructed. Object assignments are detached and recursively frozen; create and reassign a new
  style to update it. `LyraMapStyleSpecification` is the peer-neutral structural subset accepted from
  MapLibre's `StyleSpecification`, including its string or multi-sprite form. No provider or style
  is selected implicitly: an unset, empty, or whitespace-only value renders the localized
  style-required failure and makes no tile/style request. Assign a hosted vector/raster style from
  a provider whose terms fit your application, or an explicitly network-silent style for local
  geometry. `LYRA_MAP_EMPTY_STYLE` (exported from `@aceshooting/lyra-ui` and the map module) is that
  style for the common case: a frozen `{ version: 8, sources: {}, layers: [] }` with no basemap, so
  a choropleth, `dataLayers` and markers draw on a blank canvas and no tile request is made. Assign
  it as is (`map.mapStyle = LYRA_MAP_EMPTY_STYLE`); build a new style object to add to it.
- `legendGradient: readonly (readonly [number, string])[] = []` (attribute: false, type
  `LyraMapLegendGradientStop[]`) — renders the legend as a **continuous** gradient bar with endpoint
  captions instead of (or alongside) the discrete `legend` swatches, which is the standard key for a
  choropleth whose `interpolate` fill is itself a continuous ramp. Takes the same `[value, color]`
  stop shape as `choropleth.stops`, so the usual assignment is `map.legendGradient =
  myChoropleth.stops` and the key cannot drift from the layer it describes. Stops are sorted
  ascending, bounded to 64, and filtered to finite values carrying a CSS-parsable color; fewer than
  two usable stops render no bar at all, since a one-stop "gradient" is a flat block that describes
  nothing. Each stop sits at its true proportion of the value range, so the bar shows the ramp the
  expression actually produces rather than evenly spacing unevenly-spaced values. A logarithmic
  choropleth renders bounded samples of the same exponential interpolation in the gradient rather
  than showing a misleading CSS-linear ramp. In development, independently authored
  `legendGradient` and `choropleth.stops` arrays that disagree produce a once-per-page warning;
  assigning the same stops (or deriving both from one source) avoids drift. Part names
  (`legend-gradient`, `legend-lo`, `legend-hi`) mirror `lr-heatmap`'s gradient legend, and the bar
  is `aria-hidden`/`inert` with the captions carrying the meaning. Mirrors under RTL
- `legendGradientLoLabel: string | null = null` (attribute `legend-gradient-lo-label`),
  `legendGradientHiLabel: string | null = null` (attribute `legend-gradient-hi-label`) — override
  the endpoint captions, which otherwise default to the lowest/highest stop value in the component's
  own locale-aware numeric formatting. Default endpoints and ticks show extra decimal places
  for small values and use scientific notation for very small nonzero values.
- `legendGradientTicks: readonly (number | LyraMapLegendGradientTick)[]` (attribute: false; the
  getter returns the frozen `LyraMapLegendGradientTick { value: number; label?: string }` list) —
  labelled marks under the `legendGradient` bar, each at its value's true position on the ramp
  (the bar and its marks share one track, so a logarithmic ramp keeps them at the data positions).
  A bare number is a mark labelled with the locale-formatted value; a `label` is caller data and is
  rendered verbatim. At most 16 marks are kept, sorted ascending and de-duplicated; a mark outside
  the ramp's lowest and highest stop, or a non-finite one, is not drawn, and without a gradient
  there is nothing to mark. Marks are positioned from the inline start, so they mirror with the
  flipped bar under RTL. Parts `legend-ticks` and `legend-tick`.
- `choroplethLegend: boolean = false` (attribute `choropleth-legend`, reflected) — derives the key
  from `choropleth` instead of a hand-built copy that can drift. A `'step'` ramp renders one swatch
  row per band in `legend-derived`: `< 20`, `20 – 50`, `≥ 50` (numbers formatted for
  `effectiveLocale`, each range wrapped in bidi isolates so it keeps its order in a right-to-left
  legend); an explicit `stepBaseColor` becomes its own `< first` band, otherwise the first band
  absorbs the values below the first threshold exactly as the fill does, and a lone stop without a
  base colour describes nothing so it adds no band. A `'linear'` or `'logarithmic'` ramp renders the
  gradient bar from `choropleth.stops` (a logarithmic one sampled as the fill is; stop colors pass
  the same CSS color admission as `legendGradient`, and fewer than two usable colors draw no bar) with the interior
  stop values as ticks, because a continuous ramp has no bands to list. When `choropleth.noData`
  is set, a hatched swatch (`data-pattern="diagonal"`, the non-colour cue) captioned with its
  `label`, or the localized "No data", ends the derived rows. Authored input wins where it overlaps:
  a non-empty `legendGradient` replaces the derived bar, an assigned `legendGradientTicks` (even
  `[]`) replaces the derived ticks, and `legend` rows render ahead of the derived rows. Derived rows
  are not interactive. Default off, so an unset map renders what it rendered before.
- `legend: readonly LyraMapLegendEntry[] = []` (attribute: false) — immutable defensive snapshots
  of `LyraMapLegendEntry { readonly color: string; readonly label: string; readonly pattern?:
  LyraMapLegendPattern }`, where `LyraMapLegendPattern` is `'solid' | 'diagonal' | 'dots' |
  'crosshatch'`. An omitted pattern defaults to `'solid'`. Use distinct patterns to supply a non-color
  cue for rows without an icon. An icon row uses its glyph shape as that cue. At most 100 valid rows,
  256 characters per label, and 8,192 aggregate label characters are retained. Colors are
  bounded before validation. The overlay scrolls within the map allocation.
  A row may also carry its own `value`: the category key that row stands for — the same string a
  `point.colors`/`point.icons` entry matches against `point.field`/`point.iconField`. It is
  trimmed, bounded to 256 characters (sliced, never ellipsized, so a bounded key still matches) and
  **retained** in the canonical readback; a non-string, empty or whitespace-only key leaves no
  `value` property on the frozen row at all. It is what makes a row operable under
  `legendInteractive`, and it does not count toward the label budget.
  A row may also carry `icon`, deliberately the same record a `point.icons` entry uses — hand the
  legend the very icon object its point layer renders and the key shows the symbol drawn on the
  map instead of describing it in colour alone. The **icon record's own** `value` is a separate
  field from the row-level one above: it is accepted so a pass-through needs no reshaping, and it
  is still left out of the canonical readback. A row's key is never derived from its glyph's, which
  would silently make a row interactive that the author never marked;
  `path`, `viewBox`, `mode`, `strokeWidth`, `lineCap` and `lineJoin` keep their point-icon meaning
  and their point-icon defaults, and the same validation applies (path data only, at most 8,192
  characters, positive `viewBox` dimensions). An unusable record is dropped and that row keeps
  rendering its colour swatch, exactly as a row that supplies no `icon` does.
  A row may finally carry a `group`: the section it belongs to, for a key that describes two
  layers at once and otherwise could not say which rows belong to which. The rule is pinned
  rather than inferred: **consecutive** entries sharing an identical `group` render as one section
  — a visible heading plus a `role="group"` that heading names — an entry with **no** `group`
  keeps its **declared** position rather than being hoisted above or sunk below a section, and a
  `group` that reappears after an interruption opens a *second* section rather than reordering
  rows to merge them. Declaration order is the one thing the legend never rewrites, because the
  order is itself information about the map. `group` is caller-supplied **data**: it renders
  verbatim and is never resolved through the locale catalogue. It is trimmed and bounded to 256
  characters (ellipsized, since it is rendered prose rather than a key matched against
  `point.field`); a non-string, empty or whitespace-only value leaves no `group` property on the
  frozen row at all, so an empty string means "ungrouped" instead of an empty heading. Like the
  row-level `value`, it does not count toward the aggregate label budget — the rendered total is
  already finite and stated: at most one heading per rendered row, so at most 100 of them. A
  section is not a row: the 100-row cap and the `legend-limit` summary count rows, never sections.
- readonly `legendProjection: LyraMapLegendProjection` — frozen `{ inputCount, renderedCount,
omittedCount, truncatedLabelCount, truncated }` result for the latest assignment. A truncated
  projection renders a localized visible `1–N of M items` summary rather than silently claiming
  the bounded rows are complete.
- `legendInteractive: boolean = false` (attribute `legend-interactive`, reflected) — opt-in: turns
  every legend row that carries a `value` into a keyboard-operable visibility toggle, and leaves a
  row without one inert. Unset, the legend renders exactly the read-only key it rendered before —
  no `button`, no extra attribute, and no extra MapLibre paint key. Each toggle is an independently
  tabbable native `button`, so Enter and Space are the platform's own activation and there is no
  roving tabindex: a 100-row interactive legend contributes 100 tab stops, exactly as a 100-series
  `lr-chart` legend does. Each interactive row also grows to the shared `--lr-icon-button-size`
  hit-area floor (WCAG 2.5.8), which the panel's existing `max-block-size` and scrolling contain.
- `legendControlRole: 'button' | 'checkbox' = 'button'` (attribute `legend-control-role`,
  reflected) — how each `legendInteractive` row's toggle presents itself to assistive tech; inert
  while `legendInteractive` is unset, exactly like the toggle itself. `'button'` renders
  `<button aria-pressed>`. `'checkbox'`
  renders the SAME `<button>` element with its implicit role overridden to `role="checkbox"` and
  `aria-checked` in place of `aria-pressed` — the swatch, the label, the click handler and the
  platform's own Enter/Space activation are unchanged, so `hiddenCategories`, the cancelable
  `lr-map-legend-toggle-request` veto, `group` sections and `legendCollapsible` all compose with either
  role. `aria-checked` tracks the same visibility flag `aria-pressed` does, inverted from
  `hiddenCategories`: a hidden category renders `aria-checked="false"`. Prefer `'checkbox'` when the
  legend reads as a checklist of independent show/hide toggles; prefer the `'button'` default when
  it reads as a set of filtering actions. An unsupported value normalizes back to `'button'`.
- `legendCollapsible: boolean = false` (attribute `legend-collapsible`, reflected) — opt-in: renders
  a `legend-disclosure` `button` inside the panel that collapses the key down to its header, so a
  large legend stops permanently covering part of the map. Unset, the panel renders exactly what it
  rendered before — no button, no `id` minted on the row list, and no `hidden` attribute anywhere.
  Collapsing hides the gradient bar, the rows, the `legend-limit` summary and the trailing `legend`
  slot; the `legend-start` slot and the disclosure itself stay visible, so a slotted header survives
  the collapse and the control that restores the key is never what the collapse hides.
- `legendPlacement: LyraMapLegendPlacement = 'bottom-start'` (attribute `legend-placement`, reflected) — where
  the legend panel sits: a logical corner (`bottom-start`, `bottom-end`, `top-start`, `top-end`) or
  centred on one logical edge (`top`, `bottom`, `start`, `end`); `start` is the right edge under RTL.
  Every placement clears the native control rows and `--lr-map-controls-inset-*`, also while pick,
  drawing or scene bars share the map. An unsupported value normalizes to `'bottom-start'`. Size and type it with
  `--lr-map-legend-inset-block`, `--lr-map-legend-inset-inline`, `--lr-map-legend-max-inline-size`,
  `--lr-map-legend-max-block-size` (a length or percentage; `none` removes the height limit while pick,
  drawing or scene bars are open), `--lr-map-legend-columns` (equal row columns, default 1),
  `--lr-map-legend-font-size`, `--lr-map-legend-font-family` (default `inherit`),
  `--lr-map-legend-inline-size` (auto-sized when unset and capped by the maximum), `--lr-map-legend-gap`, `--lr-map-legend-row-gap` (rows of one list or
  section only, default `--lr-map-legend-gap`), `--lr-map-legend-group-columns` (equal columns the
  rows of one group flow into, default 1), `--lr-map-legend-padding`, `--lr-map-legend-border`
  (border shorthand, default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`),
  `--lr-map-legend-radius`, `--lr-map-legend-bg`, `--lr-map-legend-shadow`, `--lr-map-legend-color`
  and `--lr-map-legend-swatch-size` — the same suffixes `lr-heatmap` and `lr-chart` use.
  `--lr-map-legend-toggle-padding` and `--lr-map-legend-disclosure-padding` (both default
  `var(--lr-size-2px) var(--lr-space-xs)`) pad the interactive `legend-toggle` rows and the
  `legend-disclosure` button; their minimum box stays the `--lr-icon-button-size` hit area, so
  shrink that floor through `--lr-icon-button-size-scope` rather than a part rule, or set
  `--lr-map-legend-toggle-min-height` and `--lr-map-legend-disclosure-min-height` (both default
  `var(--lr-icon-button-size)`, never below `--lr-size-24px`). `--lr-map-legend-toggle-font-weight`
  (default `inherit`) and `--lr-map-legend-disclosure-font-weight` (default
  `var(--lr-font-weight-semibold)`) set their weight, and `--lr-map-legend-group-heading-color`
  (default `var(--lr-color-text-quiet)`) and `--lr-map-legend-group-heading-padding` (default `0`)
  style each `legend-group-heading`.
- `legendFlow: LyraMapLegendFlow = 'row'` (attribute `legend-flow`, reflected) — `'row' | 'column'`,
  the order legend rows fill `--lr-map-legend-columns`. `'row'` places them across each row of an
  equal-column grid; `'column'` fills each column top to bottom before the next, so a sorted key
  reads down. Each group heading spans the full width above its own columns. Interactive rows keep
  the label and swatch inside one toggle in either flow. In `'column'` flow
  `--lr-map-legend-group-columns` does not apply; unsupported values normalize to `'row'`.
- `legendClearance: LyraMapLegendClearance = 'row'` (attribute `legend-clearance`, reflected) — which
  native control corners the legend clears. `'row'` lifts it above the tallest corner of the top and
  bottom rows; `'corner'` clears only the corners in its own logical column, so a `bottom-start`
  legend sits just above the bottom-start controls even when a tall zoom and geolocate stack fills
  the bottom-end corner. Centred `top` and `bottom` placements always clear the whole row. Keep a
  `'corner'` legend narrow enough (`--lr-map-legend-max-inline-size`) not to reach the other column.
  `'none'` reserves nothing for the controls: `--lr-map-legend-inset-block` and
  `--lr-map-legend-inset-inline` measure from the map edge alone (no control rows, no
  `--lr-map-controls-inset-*`), so `legend-clearance="none"` with
  `--lr-map-legend-inset-block: 48px` keeps the panel in a 48px footer lane; the panel may then
  overlap native controls. An unsupported value normalizes to `'row'`.
- `legendOpen: boolean = true` (attribute `legend-open`, reflected) — whether a `legendCollapsible`
  panel is expanded. It defaults **open**, so adding only `legendCollapsible` never hides an existing
  key, and it does nothing at all while `legendCollapsible` is unset. Because it is a
  `true`-defaulting boolean it uses a custom attribute converter, so `legend-open="false"` parses —
  the bare presence-based boolean form cannot express `false` at all — and the reflection follows the
  same converter: open (the default) reflects as an **absent** attribute and collapsed reflects as
  `legend-open="false"`. It is controlled public state and survives a disconnect/reconnect. Assigning
  it programmatically reconciles the rendered panel and emits nothing.
- `hiddenCategories: readonly string[] = []` (attribute: false) — the complete controlled set of
  muted category keys, mirroring `lr-chart`'s `hiddenDatasets`. Clone-owned and frozen; non-string,
  empty, whitespace-only and duplicate entries are dropped (first occurrence wins, matching
  `point.colors`), and at most 100 keys are retained. Honoured on the **first** render and the
  first MapLibre paint, not only after a user toggle, so a host can restore a saved selection. An
  empty array deliberately means every category is visible. It is controlled public state and
  survives a disconnect/reconnect. A hidden key that matches no category still counts toward the
  limit. With 100 keys saved, hiding another category still raises the toggle request. If the
  default action cannot add the key, the row stays visible and the map announces the limit.
  Assigning the list programmatically emits nothing.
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

**Getters:** `map: LyraMapInstance | undefined` → the underlying runtime `maplibregl.Map`, exposed
through the peer-neutral `getCanvas()`, `getCenter()`, `getZoom()`, `setCenter()`, `setZoom()`, and
`resize()` subset so merely importing Lyra does not require `maplibre-gl` declarations. A consumer
that installed the optional peer and needs its full imperative API can explicitly narrow the runtime
value to the selected engine's `Map` type. `LyraMapInstance.prepareFeatures?()` is present on the
modular engine and absent on canonical MapLibre, so guard it or narrow to the companion `Map`
before calling. Identity is preserved: `.map` is the engine instance, not a proxy.

Paint or layout changes made directly on the engine instance (for example
`map.setPaintProperty('background', 'background-color', '#f00')`) are rendered into the WebGL
buffer at once, but WebKit with `preserveDrawingBuffer: false` (MapLibre's default) can keep
presenting the previous frame until another frame is requested; this reproduces with plain
`maplibre-gl` and is not specific to `lr-map`. Chromium and Firefox present immediately. After a
direct engine mutation that must be visible without further interaction (a screenshot, an
export), call the narrowed engine's `map.triggerRepaint()` once. `lr-map` does not force a
repaint after every idle, because that would re-render forever.

For style-owned layers, set `interactiveBasemapLayers` to opt their IDs into the component's
hit routing and `lr-map-click` events. For queries outside that routing, narrow `.map` to the
selected engine's type and call `queryRenderedFeatures(point, { layers: [...] })`; `point` is a
screen position available from `project([longitude, latitude])`.

`markersTruncated: boolean` (read-only) is true, and the map shows a `limit` notice, when authored marker entries exceed the 2,000-entry
inspection ceiling; it does not count malformed rows skipped within that prefix.

The modular engine automatically prepares initial and replacement style requirements, including
projection and terrain. `<lr-map>` additionally awaits per-map main-thread and worker readiness
before adding generated choropleth or `dataLayers` sources and layers. New heatmap, clustering, and
symbol requirements are prepared when introduced. Failed or superseded preparations never apply
stale overlays, and disconnect aborts outstanding preparation.

For direct imperative mutations, call `await map.prepareFeatures(requirements, { signal })` with
actual `sources`, `layers`, `projection`, and `terrain` descriptors before introducing new families
through synchronous `addSource`, `addLayer`, `setProjection`, or `setTerrain` calls. Requirements use
`LyraMapFeatureRequirements`; `signal` is optional. A map constructed with `style: null` is initialized
by this per-map method before those mutations. Global `prepareStyle()` warms main modules only;
it does not replace per-map worker readiness. Same-family updates remain synchronous after readiness.

**Methods:** `LyraMap.preload(engine: LyraMapEngine = 'modular'): Promise<boolean>` starts the selected
optional-peer import without constructing a map or allocating a WebGL context. Pass `'maplibre'`
for an explicitly native element. It resolves to `false` when the selected peer is unavailable,
allowing an application to choose a fallback before connecting an element.

`updateSourceData(sourceId: string, diff: LyraMapSourceDataDiff): boolean` forwards a caller-authored
incremental GeoJSON diff to an applied `dataLayers` or choropleth public `sourceId`, or to an
applied `overlays` GeoJSON source ID. It returns
`false` before the source is ready, after disconnect, for an unknown source, or when the engine
lacks `updateData()`. Feature IDs must be stable and unique; the caller owns diff validity. The
diff is forwarded without cloning, and peer exceptions propagate. It does not change the controlled
properties. Automatic comparison history is invalidated before forwarding, so a later controlled
GeoJSON reassignment replaces the imperative state in full. Use this route for changes beyond the
automatic comparison ceiling.

`fitBounds(bounds: LyraMapBounds, options?: LyraMapFitBoundsOptions): boolean` frames a box
`[[west, south], [east, north]]` in the viewport: the way to show every current marker, or a
selected region, whenever the data set changes. Use it instead of calling the peer's own
`fitBounds()` through `map`, which the element neither knows about nor reports. Once the camera
settles, the element writes it into `center`/`zoom` and emits `lr-map-view-change` with
`source: 'fit'`, so declarative state stays in sync and the element never resets the fitted camera.

- `options.padding` — screen pixels kept clear around the box: one number for every side, or a
  `LyraMapPadding { top?, right?, bottom?, left? }`. The sides are the viewport's physical sides in
  both text directions, because the map's projected space is physical. A negative or non-finite
  side counts as `0`. Defaults to `0`.
- `options.maxZoom` — the highest zoom the fit may reach, so one marker or a tight cluster does not
  zoom to the street. Clamped into the zoom limits (`minZoom`/`maxZoom`, `[0, 22]` by default) when
  the fit runs; a non-finite value sets no ceiling beyond `maxZoom`.
- `options.animate` — defaults to `true`. The camera never animates under
  `prefers-reduced-motion: reduce`.
- The box and options are read as own data properties, without invoking getters or iterators; a
  coordinate must be a number.
- Latitudes lie in `[-90, 90]`, with `south <= north`, and longitudes in `[-180, 180]`. A box
  crossing the antimeridian takes either of MapLibre's forms: `west > east`, or `east` unwrapped
  past 180, up to one full turn east of `west` (`[[170, -10], [190, 10]]`, the form MapLibre's
  `LngLatBounds` produces). A single point is a valid zero-size box; pair it with `maxZoom`.
  Anything else (non-finite or non-number values, out-of-range coordinates, an inverted latitude
  span, the wrong shape) returns `false` without moving or queueing anything, with a
  development-mode warning.
- Callable before the map exists, whether the peer is still loading or an off-screen map has not
  been constructed yet. The most recent request is queued and applied without animation right
  after construction, unless `center` or `zoom` has been given a different value since the call.
  Re-assigning the value already held (a framework re-render building an equal array, say) keeps
  the queued fit.
- A `center`/`zoom` assignment made while a fit is still animating wins: the interrupted fit is
  neither written back nor reported, and the camera lands on the whole declared `center`/`zoom`.
- Returns `true` once the fit is running or queued, and `false` when the loaded peer cannot fit a
  box. When the padded box cannot fit the map's current size (padding wider or taller than the
  map), MapLibre leaves the camera where it is and logs its own warning: the call still returns
  `true`, and no `lr-map-view-change` fires.

`fitToData(options?: LyraMapFitBoundsOptions): boolean` frames everything the map draws: `markers`,
every `dataLayers` source and the `choropleth`, measured from the geometry the element has already
admitted (not from your raw values), so you no longer compute a box yourself. It is `fitBounds()` of
the union of their extents, with the same options, queueing, `cameraPadding`, write-back and
`source: 'fit'`. `maxZoom` defaults to `16`, so one marker does not zoom to the street; pass it
(a non-finite value for no ceiling) to change that. The extent is a plain west-to-east span, so data
on both sides of the antimeridian frames the long way round. Self-referencing or cyclic GeoJSON
and unreadable nodes (throwing getters, revoked proxies) are skipped rather than walked forever, and one call reads at most 5,000,000 array entries in order,
so leading features count first. `options` are read as own data properties, so a getter is ignored.
Returns `false`, doing nothing, when nothing with geometry is drawn. Assignments to `markers`/`dataLayers`/`choropleth` made in the same
tick are already counted.

`fitBounds()`, `fitToData()` and the camera commands below are not interrupted by a `center` or
`zoom` assignment made in the same tick: they run after the update that pushes that assignment, so
the order you wrote them in is the order they take effect (`el.center = x; el.fitBounds(box)` no
longer needs an `await el.updateComplete` in between). Their return value is `true` once accepted
or deferred. A deferred call is dropped when a different `center` or `zoom` is assigned after it in
the same tick (the newer intent wins, as for a call queued before construction) or when the element
is removed; a removed element whose engine is still being torn down returns `false`.

`flyTo(options)`, `easeTo(options)` and `jumpTo(options)` (`LyraMapCameraOptions { center?, zoom?,
bearing?, pitch?, duration? }`; each returns `boolean`) move the camera with the engine's own
commands, a curved flight, an eased animation and an immediate jump respectively. Use them instead of
calling the same methods through `map`, which the element neither knows about nor reports.

- Reduced motion: under `prefers-reduced-motion: reduce` (or a `data-lr-motion="reduce"` scope)
  `flyTo()` and `easeTo()` jump.
- Write-back: once the camera settles, the element writes it into `center`/`zoom` and emits
  `lr-map-view-change` with `source: 'command'`; it never moves the camera a second time to apply
  what it just wrote. `jumpTo()` is the explicit re-centre (an equal `center` re-assignment is a
  no-op).
- Every option is optional and an unusable one is ignored: `center` must be a finite
  `[longitude, latitude]` (clamped into range), `zoom` is clamped into the zoom limits
  (`minZoom`/`maxZoom`, `[0, 22]` by default), and `pitch` is clamped into `[0, 85]`.
  Very large bearings are reduced modulo 360 to preserve their orientation. A negative or
  non-finite `duration` uses the engine's default, and a longer one is capped at 60000 ms. With nothing
  usable the call returns `false` (and warns in development) without moving anything.
- Callable before the map exists: the most recent request (or `fitBounds()` call) is queued and
  applied without animation right after construction, unless `center` or `zoom` has been given a
  different value since. Returns `true` once the move is running or queued, `false` when the loaded
  engine has no such command.

`project(lngLat)` returns the `[x, y]` CSS pixel position of a `[longitude, latitude]` in the map's
container, and `unproject([x, y])` the inverse, so an overlay can sit on a coordinate; both read the
camera as it is now and return `undefined` before the map exists, for an input without two finite own
numbers, or when the engine cannot project. Pair `project()` with `lr-map-move` to keep an overlay glued to a moving
map.

`getVisibleBounds(options?: LyraMapVisibleBoundsOptions): LyraMapBounds | null` synchronously reads
the visible box as frozen `[[west, south], [east, north]]`. By default it is the box inside the
applied `cameraPadding`, the one `lr-map-move` and `lr-map-view-change` report; `{ padded: false }`
reads the whole viewport. `west` is wrapped into [-180, 180] and `east` keeps the span, so it can
exceed 180 across the antimeridian; latitudes are clamped to [-90, 90]. It returns `null` before the
engine exists or when the engine cannot report a box. Use it instead of reading bounds from `.map`:

```js
const box = mapElement.getVisibleBounds({ padded: false });
if (box) loadTiles({ west: box[0][0], south: box[0][1], east: box[1][0], north: box[1][1] });
```

There is deliberately no declarative `bounds` property. `center` and `zoom` already describe the
camera; a third camera input would need a precedence rule against them, and a framework that
rebuilds its arrays on every render would refit on every render, pulling the camera away from a user
who has just panned. A one-shot command whose result lands in `center`/`zoom` keeps one camera input.

```ts
import type {
  LyraMap,
  LyraMapBounds,
  LyraMapMarker,
  LyraMapViewChangeDetail,
} from '@aceshooting/lyra-ui/components/media/map/map.class.js';

let camera: LyraMapViewChangeDetail | undefined;
const mapEl = document.querySelector('lr-map') as LyraMap;
mapEl.addEventListener('lr-map-view-change', (event) => {
  // Keep the host's own camera state in step: { center, zoom, source, bounds }.
  camera = event.detail;
});

function showMarkers(markers: LyraMapMarker[]): void {
  mapEl.markers = markers;
  if (markers.length === 0) return;
  const lngs = markers.map((marker) => marker.lngLat[0]);
  const lats = markers.map((marker) => marker.lngLat[1]);
  const box: LyraMapBounds = [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
  mapEl.fitBounds(box, { padding: 48, maxZoom: 14 });
}

// The same, without computing the box, inside a toolbar that covers the left 320px:
mapEl.cameraPadding = { left: 320 };
mapEl.fitToData({ maxZoom: 14 });

// Camera commands report as `source: 'command'` and write back into center/zoom:
mapEl.flyTo({ center: [2.35, 48.85], zoom: 11 });

// Keep an overlay on a coordinate while the map moves:
mapEl.addEventListener('lr-map-move', () => {
  const point = mapEl.project([2.35, 48.85]);
  if (point) overlay.style.translate = `${point[0]}px ${point[1]}px`;
});
```

**Viewport-scoped data without the engine handle.** `lr-map-view-change` fires once per settled
camera with the visible `bounds` (inside `cameraPadding`), for gestures, fits and camera commands
alike, so a layer that fetches the visible area needs no `moveend` listener on `.map`. Abort the
superseded request at once and debounce the new one:

```ts
import type { LyraMap, LyraMapBounds } from '@aceshooting/lyra-ui/components/media/map/map.class.js';

const viewportMap = document.querySelector('lr-map') as LyraMap;
let pending: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
async function loadViewport(bounds: LyraMapBounds, zoom: number, signal: AbortSignal): Promise<void> {
  const [[west, south], [east, north]] = bounds;
  const response = await fetch(`/api/sites?bbox=${west},${south},${east},${north}&zoom=${zoom}`, { signal });
  if (!response.ok) throw new Error(`Sites request failed: ${response.status}`);
  const geojson = await response.json();
  if (!signal.aborted) viewportMap.dataLayers = [{ sourceId: 'sites', geojson }];
}
viewportMap.addEventListener('lr-map-view-change', (event) => {
  const { bounds, zoom } = event.detail;
  clearTimeout(timer);
  pending?.abort();
  if (!bounds) return;
  const { signal } = (pending = new AbortController());
  timer = setTimeout(() => {
    loadViewport(bounds, zoom, signal).catch((error: unknown) => {
      if (!signal.aborted) console.error('Could not load the sites', error); // or show it to the reader
    });
  }, 250);
});
```

| Native handle use | Public `lr-map` API |
|---|---|
| `map.on('moveend')` / `map.on('zoomend')` | `lr-map-view-change` (settled camera, any source), or the final `lr-map-move` report |
| `map.on('move')` | `lr-map-move`, at most once per frame |
| `map.getBounds()` / `map.getZoom()` / `map.getCenter()` | `event.detail.bounds`/`zoom`/`center`, `getVisibleBounds()`, the `center`/`zoom` properties |
| `map.project()` / `map.unproject()` | `project()` / `unproject()` |
| `map.queryRenderedFeatures()` at the view centre | `keyboardActivation` (an `lr-map-click` with `trigger: 'keyboard'`) or the `lr-map-pick` centre action |
| `map.on('click' / 'contextmenu')` + `project()` + `getBoundingClientRect()` | `lr-map-click` / `lr-map-contextmenu` `point`, `clientX`, `clientY` |
| `map.fitBounds()` / `flyTo()` / `easeTo()` / `jumpTo()` | the same-named element methods, which write back into `center`/`zoom` |

**Events:** `lr-map-pick-cancel-request` and `lr-map-pick-cancel` carry frozen `{ source: 'control' }`. The cancel button emits the cancelable request before leaving pick mode and the latter event after the change. Assigning `pickMode` stays silent.
- `lr-map-anchor-disconnect` reports a child anchor leaving its map with frozen `{ anchor, reason }` detail.
- `lr-map-layer-change` reports a user choice of basemap, overlay visibility or picker value (plus `selected` and `values` for a `multiple` picker).
- `lr-map-coordinate-copy` reports the settled clipboard write with frozen `{ lngLat, text, success }` detail.
- `lr-map-playback-progress` supplies
  `LyraMapPlaybackProgressDetail { readonly time: number; readonly index: number }`. Use `index`
  to look up the latest reached observation in the original list, such as an associated photo.
  Use `time` to synchronize an external scrubber. Normal playback updates up to about 12 times per
  second. Seeks and endpoints are delivered immediately.
- `lr-map-playback-ended` fires once when a running clock naturally reaches the final observation.
  It follows final progress with the same frozen `{ time, index }` values. `playbackPlaying` is
  false during the final progress event and the ended event. Update a final media preview from the
  ended event if the usual progress handler only renders while playing. Seeking, pausing, replacing,
  or disconnecting a track does not emit it.
- `lr-map-projection-change-request` and `lr-map-terrain-change-request` are cancelable and share the details of their corresponding change events. A veto or a property assignment from a request listener suppresses the default change.
- `lr-map-anchor-close-request` carries frozen `{ reason }` when the slotted anchor is dismissed with the close button, Escape or `closeAnchor()`. Vetoing the request preserves placement and focus.
- `lr-map-load` (fired once, after the underlying map's own `'load'`),
`lr-map-legend-toggle-request` (**cancelable**; frozen `LyraMapLegendToggleDetail { value, visible,
hiddenCategories }` — the activated row's category key, its proposed visibility, and the complete
proposed hidden set in the order it would be committed, with the array detached and frozen so a
listener cannot mutate the component's state through it). `preventDefault()` is a genuine veto, not
a notification: `hiddenCategories` is not written, the row's `aria-pressed` does not change, the
MapLibre paint is untouched, and nothing is announced — which is exactly what a host needs to own
the set and assign its own value instead. There is deliberately no second, confirmation event: the
committed state is `hiddenCategories`, which the host already observes, so a paired before/after
vocabulary would be permanent public surface nobody asked for. The event is a DOM-interaction
proposal only, so a programmatic `hiddenCategories` assignment reconciles without emitting it.
Also `lr-map-legend-panel-toggle-request` (**cancelable**; frozen
`LyraMapLegendPanelToggleDetail { open }` — the proposed `legendOpen` value), fired once when the
`legendCollapsible` disclosure is activated by pointer or by Enter/Space. It is the *panel's*
disclosure, not a *category's* visibility, so it deliberately does not reuse
`lr-map-legend-toggle-request`. `preventDefault()` is the same genuine veto: `legendOpen` is not
written, the rendered rows and the disclosure's `aria-expanded` do not change, so a host can own the
open state and assign its own value from `event.detail.open`. A programmatic `legendOpen` assignment
reconciles without emitting it, so a controlled host cannot loop. For either legend request, assigning
the controlled property in a listener takes precedence, even if the value stays the same. Removing
and reinserting the map during the request also cancels the pending change.
Also `lr-map-marker-activate` (cancelable; frozen `LyraMapMarkerActivationDetail { id, lngLat,
marker, source }`; `id` is the trimmed explicit identity or `undefined`, `marker` is the accepted
declarative snapshot, and `source` is `'pointer' | 'keyboard'`). The marker's popup toggles only
after the event has been dispatched, synchronously in the same click or keydown, and opening moves
focus to the popup's first focusable control. `preventDefault()` vetoes that toggle: the popup stays
open or closed as it was and focus stays where it is. A listener that moves focus itself (for
example to a rename field beside the map) keeps it: the popup still opens but does not take focus,
including when the listener waits for a component’s `updateComplete` before focusing its field.
The map checks focus again when the popup toggles, so no frame wait is needed. Also `lr-map-click`
(frozen `detail: { readonly lngLat: readonly [lng, lat], readonly point, readonly clientX,
readonly clientY, readonly feature?, readonly hit?, readonly target?, readonly origin?,
readonly sourceId?, readonly sourceLayer?, readonly noData?, readonly trigger? }`, `trigger` being
`'keyboard'` only for a `keyboardActivation`; the tuple is detached and recursively frozen, while
`feature` is the engine's hit feature passed by identity, not detached). `noData` is `true` only for a choropleth hit whose `field` value is missing,
`null` or not a number while `choropleth.noData` is configured, and is absent otherwise.
`feature` resolves against the choropleth fill layer **and** every applied `dataLayers`
fill/line/circle/cluster layer, topmost first — so a shape painted through `dataLayers` is
identifiable instead of being indistinguishable from empty space. `origin` is `'choropleth'`,
`'data-layer'`, `'overlay'`, `'basemap'` or `'cluster'`, and `sourceId` carries the authored
`dataLayers[].sourceId` for a data-layer or cluster hit (the native source ID for an interactive
`overlays` or `interactiveBasemapLayers` hit); both are `undefined` whenever `feature` is. A cluster hit is reported
separately because it is a synthetic aggregate rather than one of your features: its useful payload
is MapLibre's `point_count`/`point_count_abbreviated`/`cluster_id` properties, which is what a
zoom-to-cluster handler reads (or set `cluster.zoomOnClick` and let the element ease into it).
The count label is deliberately not hit-tested (it sits exactly on
the circle already queried and would only make the label the topmost hit), and a `kind: 'heatmap'`
layer is never queried at all — MapLibre returns no features for a rendered density surface.
Also `lr-map-view-change` (non-cancelable; frozen `LyraMapViewChangeDetail { center, zoom, source,
bounds? }`, `source` being `LyraMapViewChangeSource = 'user' | 'fit' | 'command'`), fired once each
time the camera settles after a user gesture (drag, wheel, touch, keyboard, Shift+drag box zoom, or
a standard peer navigation button), a `fitBounds()`/`fitToData()` call (`'fit'`), or a
`flyTo()`/`easeTo()`/`jumpTo()` call (`'command'`). `center` is `[longitude, latitude]` with the
longitude wrapped into `[-180, 180]`. `bounds` is the visible `[[west, south], [east, north]]` box
inside `cameraPadding` (`west` within `[-180, 180]`, `east` possibly past 180 across the antimeridian,
so `fitBounds()` accepts it back); it is absent when the engine cannot report bounds. The element has already written the camera into `center` and `zoom`
when it fires, so a host that mirrors camera state assigns the detail back, at any later time,
without moving the map. Assigning `center`/`zoom` reconciles without emitting it, so a controlled
host cannot loop, and camera moves made directly through `map` are not reported — which is why
`'user'`, `'fit'` and `'command'` are the only sources.
Also `lr-map-move` (non-cancelable; frozen `LyraMapMoveDetail { center, zoom, bounds? }`), fired at
most once per animation frame while the camera moves, whatever moves it (a gesture, an animation,
a camera command, a fit, a `center`/`zoom` assignment or a move made directly through `map`), and
once more when the move ends so the last position is never missed. It reports the camera as it is,
not a settled intent: use `lr-map-view-change` for where the camera came to rest, and this event to
keep an overlay in step with the map while it travels (pair it with `project()`). It stops when the
element disconnects.
Readiness: `lr-map-style-load` (frozen `LyraMapReadinessDetail { generation }`) fires once per
connection and style after generated and registered overlays, images, style overrides and their
asynchronous preparation are restored; `lr-map-idle` (same detail) fires after style readiness
whenever the peer and current component work are idle, including after later camera or source
updates. `generation` increases monotonically across reconnects and style replacements.
Interactions: `lr-map-feature-enter` and `lr-map-feature-leave` (frozen `LyraMapInteractionDetail
{ lngLat, point, clientX, clientY, hit?, feature? }`) report the pointer entering a different admitted feature and leaving the previous
one; `lr-map-pointer-move` (frozen `LyraMapPointerDetail { lngLat, point }`, at most once per frame) and
`lr-map-pointer-leave` (detail `null`) report the pointer itself. Assign `.hoverReadoutFormatter` to
show a cursor-following readout. The formatter receives a frozen `LyraMapHoverReadoutDetail`
with `lngLat`, container `point` and an optional admitted `hit`. Format `hit.properties` to show a
data layer or choropleth value. Use `lngLat` to sample application-owned raster or grid data even
without a hit. Return plain text to show, or return `null` or `undefined` to hide the readout.
It stays inside the map in either direction and clears on leave, blur, hidden layout, and
disconnect; a sample whose container point is not finite shows nothing. Under forced colors the
readout keeps a system-colored border. Keyboard focus on the map canvas inspects the camera center and associates
the result with the canvas description. Escape dismisses the readout.
`lr-map-contextmenu` (cancelable; interaction detail) reports a secondary click and preserves the native
context menu by default; `preventDefault()` vetoes the optional `coordinateMenu`. `lr-map-pick` (frozen
`LyraMapPickDetail { lngLat, point, clientX, clientY, hit?, feature?, trigger }`, `trigger` being
`'pointer' | 'keyboard'`) reports a pick-mode selection, a keyboard pick using the camera center.
`lr-map-anchor-close` (frozen `LyraMapAnchorCloseDetail { reason }`) fires after an open anchor
closes by `closeAnchor()`, its close button or Escape.
Drawing: `lr-map-draw-start` (after the first accepted vertex), `lr-map-draw-change` (after an
accepted vertex, undo or vertex edit) and `lr-map-draw-complete` (valid geometry with spherical
metrics) carry a frozen `LyraMapDrawingSnapshot`; `lr-map-draw-cancel` carries
`LyraMapDrawingCancelDetail`, the cancelled snapshot plus a stable `reason`; `lr-map-draw-vertex-end`
carries `LyraMapDrawingVertexEndDetail` once a vertex drag or keyboard move ends.
Location: `lr-map-geolocate` (frozen `LyraMapGeolocateDetail { lngLat, accuracy }`) after the
user-activated geolocate control locates the user.
Failures: `lr-map-geolocate-error` (`LyraMapGeolocateErrorDetail { code }`, a
`LyraMapGeolocationErrorCode`) and `lr-map-geolocate-out-of-bounds` (`{ code: 'out-of-bounds' }`)
expose no coordinates or native messages; `lr-map-export-error` (frozen
`LyraMapImageExportErrorDetail { code }`) reports a sanitized `exportImage()` failure.
Attribution: `lr-map-attribution-toggle` (`LyraMapAttributionToggleDetail { expanded }`) after the owned
attribution control's credits are shown or hidden. These notifications bubble and are composed.
Scene: `lr-map-projection-change` (frozen `LyraMapProjectionChangeDetail { projection, source:
'control' }`) and `lr-map-terrain-change` (frozen `LyraMapTerrainChangeDetail { terrain, source:
'control' }`) follow a component-owned globe or terrain control after the property is assigned;
programmatic assignments do not emit them, and `whenIdle()` resolves once the change applies.
`lr-map-scene-state` (frozen `LyraMapSceneStateDetail { revision, state, code? }`) reports accepted
scene status, with rejected updates keeping the previous accepted revision, and
`lr-map-scene-activate` (frozen `LyraMapSceneActivateDetail { id, kind, layerId?, source, position? }`)
reports activation of an interactive scene object without moving the camera, or a pointer click on
an `addMapCustomLayer()` layer (`kind: 'custom'` with its `layerId`).
Camera: `lr-map-camera-interrupt` (frozen `LyraMapCameraInterruptDetail { reason }`, a
`LyraMapCameraInterruptReason`) reports that something other than a `createMapCameraSession()`
session ended its viewpoint transition, tour or follow; see the camera sessions section below.

The outer marker-activation detail is frozen, while an opaque marker `unsafeHtml` value remains the
original supplied value at the MapLibre popup and marker-activation boundary. Treat it as trusted
markup as described above.

**Slots:** `anchor` — content placed at `anchorLngLat`, replacing a hand-positioned popup. It sits
above the point (flipped below near the top edge, shifted to stay inside the map), follows the point
through every camera move, resize and `anchorLngLat` change, and is hidden while `anchorLngLat` is
unset or unusable, the point is outside the visible map, or the map does not exist (before the peer
loads, after a failure or a disconnect). The element only places it: `part="anchor"` supplies a
default surface (padding, border, radius, shadow, above the legend and controls) and the slotted
content owns its semantics, labelling, close control and focus, so name it and manage focus as you
would any dialog or popup of your own. Positioning uses the library's shared popup positioner, in
the map's container, and the wrapper's size never depends on the placement, so it adds no layout
loop. Typical use: `map.addEventListener('lr-map-click', (e) => { card.hidden = false;
map.anchorLngLat = e.detail.lngLat; })`.
`anchor-close-icon` — replaces the default glyph of `anchor-close` under
`anchorCloseAppearance = 'icon'`; the button keeps its localized accessible name.
`anchors` — `lr-map-anchor` children; a direct child anchor assigns itself here. An element assigned
here may also wrap anchors (a framework component host, say); it renders inside the map, so it
should hold only anchors.
`legend` — custom legend content, rendered inside the legend panel's own layout so it
stays positioned with the map instead of floating beside it. Supplying it opens the panel even
when `legend` and `legendGradient` are both empty. `legend-start` — the same extension point at the
**top** of the panel: it renders ahead of the gradient bar and every projected row, where `legend`
renders after them, so a host-authored panel header is no longer forced to be a footer. Content in
it alone opens the panel too, and neither slot is ever made interactive by `legendInteractive`,
which only reaches rows projected from `legend`.
Several cards slotted into either slot stack in the panel's column, `--lr-map-legend-gap` apart, so a
second key (a gradient card under a categorical one) needs no measured offset:

```html
<lr-map legend-placement="top-end" style="--lr-map-legend-gap: var(--lr-space-s)">
  <section slot="legend">Population density</section>
  <section slot="legend">Rainfall</section>
</lr-map>
```

**CSS parts:** `base`, `container`, `layers-control`, `layers-trigger`, `layers-panel`, `coordinate-menu-popup` (the coordinate menu), `playback-controls` (the transport row),
`playback-toggle` (play/pause), `playback-position` (scrubber), `playback-time` (elapsed time and
duration), `playback-rate` (speed selector), `playback-follow-button` (camera-follow toggle),
`legend`, `legend-stack`, `legend-disclosure`, `legend-disclosure-icon`,
`legend-group`, `legend-group-heading`, `legend-swatch`, `legend-toggle`,
`legend-toggle-hidden`, `legend-gradient`, `legend-lo`,
`legend-hi`, `legend-ticks`, `legend-tick`, `legend-derived`, `legend-limit`, `anchor`,
`anchor-body`, `anchor-close`, `anchor-close-icon`, `hover-readout`, `marker`, `popup`, `popup-content`, `popup-close-button`, `attribution`,
`attribution-toggle`, `attribution-content`, `navigation`, `zoom-in`, `zoom-out`, `compass`, `scale`,
`geolocate`, `geolocate-control`, `controls`, `controls-top`, `controls-bottom`, `controls-top-left`, `controls-top-right`,
`controls-bottom-left`, `controls-bottom-right`, `zoom-in-icon`, `zoom-out-icon`, `compass-icon`,
`geolocate-icon`, `geolocate-waiting`, `geolocate-active`, `geolocate-background`, `geolocate-error`,
`globe-control`, `globe-button`, `globe-icon`, `terrain-control`, `terrain-button`, `terrain-icon`,
`attribution-link`, `attribution-expanded`, `controls-attribution-expanded`,
`configuration-error`, `limit` (localized notice shown while only the first 2,000 markers or the first 16 open
`lr-map-anchor` children are placed), `error`, `scene-panel`, `scene-toggle`, `scene-list`, `scene-item`,
`scene-pagination`, `scene-status`.

| Scene part | Description |
| --- | --- |
| `scene-panel` | Accessible section containing accepted scene text controls and status. |
| `scene-toggle` | Native button that expands or collapses the scene object list; its visible name stays `mapScene` (`Scene objects`) while `aria-expanded` reports the state. |
| `scene-list` | List containing the current page of accepted scene objects. |
| `scene-item` | An object's interactive native button or noninteractive text row. |
| `scene-pagination` | Previous/next page buttons and localized page summary, present when more than one page exists. |
| `scene-status` | Localized accepted-scene or rejected-update status text. |

Before native construction, `initialization-placeholder` is the stable surface and
`initialization-skeleton` is its decorative skeleton. `initialization-controls` also exposes `controls`;
its rows expose `controls-top` and `controls-bottom`, and each `initialization-corner` also exposes its
matching corner token. `initialization-control` outlines explicitly requested controls, with
`initialization-navigation`, `initialization-scale`, `initialization-geolocate`,
`initialization-attribution`, `initialization-globe` or `initialization-terrain` identifying the kind.
Placeholder corners and order follow those options;
implicit default attribution has no placeholder. Once the map is constructed, the activation surface
and skeleton are gone, but `initialization-controls` stays (`aria-hidden`, inert, no pointer events)
with outlines only for requested controls whose lazy code is still installing. Those controls load and
install in one pass, so their outlines are removed together when the pass settles, whether every
control installed or one failed; a later `controls` change replaces them and disconnecting clears them.
Already installed controls gain no outline. Outlines paint with the same glass or solid surface material
as the installed controls, so the swap does not change their fill. For `initialization="interaction"`,
`initialization-activate` starts the map and `initialization-activate-label` styles its visible label.
Hiding that label retains the button's localized accessible name. Three tokens cover the same
without part rules: `--lr-map-initialization-placeholder-bg` (default `transparent`) fills the
placeholder, `--lr-map-initialization-skeleton-display: none` suppresses the skeleton (default
`inline-block`), and `--lr-map-initialization-activate-label-display: none` hides the visible prompt
(default `inline`) while the covering button keeps its name. Pick mode renders `pick-controls` with
`pick-center` and `pick-cancel`; draw mode renders `drawing-controls` with `drawing-add`,
`drawing-undo`, `drawing-complete`, `drawing-cancel` and the `drawing-status` vertex count (plus
`drawing-summary` with `drawingMeasurements`; after the controls first render, later changes to
either are announced politely, coalesced while a vertex is dragged), vertex editing renders `drawing-handles` containing
one `drawing-vertex` per editable vertex, and `drawingMeasurements` renders `drawing-measurements`
holding the `drawing-measurement` labels.
Configuration problems (hash, control, export, data-layer, feature-state and drawing messages) render as stacked
`configuration-error` banners above the map. Pick and drawing action bars reserve space for the legend,
scene panel and native corner controls. When a focused action disappears, focus moves to a surviving
action, the map canvas or the initialization button. Disabling the map also disables marker activation
and legend toggles.
The compact attribution summary has a decorative, current-color information glyph and retains
MapLibre's accessible name, keyboard/touch disclosure behavior and attribution links. To make
only this control compact, scope the shared target-size token to its public wrapper:

```css
lr-map::part(attribution) { --lr-icon-button-size: var(--lr-size-24px); }
```

Keep that target at least 24px in both axes. This leaves navigation controls at their existing size.

Tokens alone, without part rules, give a round credits button that opens into a panel in its corner,
and a scale that is centred text without a ruler:

```css
lr-map {
  --lr-map-attribution-toggle-size: 2.25rem;
  /* Half the button: a circle while closed, rounded panel corners while open. */
  --lr-map-attribution-radius: 1.125rem;
  --lr-map-attribution-compact-padding: 0;
  --lr-map-attribution-expanded-padding: var(--lr-space-xs) var(--lr-space-s);
  --lr-map-attribution-max-inline-size: 20rem;
  --lr-map-scale-bar-display: none;
  --lr-map-scale-radius: var(--lr-radius-pill);
}
```

```ts
map.controls = { scale: true, attribution: { compact: true, initialExpanded: false } };
```

The credits wrap inside the panel, beside the button, in either text direction and in any corner
(`controls.attribution.position`). Add `--lr-map-attribution-border` and
`--lr-map-attribution-shadow` for a frame; `--lr-map-scale-min-inline-size` widens the scale around
its centred text. Leave `--lr-map-attribution-toggle-radius` and `--lr-map-control-radius` unset, or
set the first to `var(--lr-radius-pill)`, to keep the hover fill round.

`geolocate-control` targets the native geolocation control's whole wrapper; `geolocate` remains its
button. Apply layout offsets to the wrapper to avoid enlarging the button's painted group.
`attribution-content` targets the credits inside `attribution`, separately from `attribution-toggle`.
For example, a host can place a bounded, scrollable credits panel above the compact toggle without
changing the control's footprint when it opens:

```css
lr-map::part(geolocate-control) { margin-block-end: var(--lr-space-2xl); }
lr-map::part(attribution-content) {
  position: absolute;
  inset-inline-end: 0;
  inset-block-end: calc(100% + var(--lr-space-xs));
  inline-size: var(--lr-size-16rem);
  max-block-size: var(--lr-size-8rem);
  overflow: auto;
  background: var(--lr-color-surface);
}
```

Choose panel bounds that fit the map's allocation and keep required provider credits reachable.

`controls` targets the native control container; `controls-top` and `controls-bottom` are independent
row grids. `controls-top-left`, `controls-top-right`,
`controls-bottom-left` and `controls-bottom-right` target its corners. Their names match the control
position vocabulary; positioning follows the inherited text direction. Use these parts for corner
insets, gaps and responsive layouts. Icon parts target the native spans: styling `compass-icon`
preserves the engine's bearing rotation. Geolocation button state adds `geolocate-waiting`,
`geolocate-active`, `geolocate-background` or `geolocate-error` tokens as applicable.
`attribution-link` reaches each credit link. While credits are expanded, `attribution-expanded`
is added to the attribution wrapper, toggle and content, allowing each surface to be styled directly.

`--lr-map-scale-bar-display` defaults to `block`; set it to `none` to hide the ruler while retaining
the distance text. For example:

```css
lr-map { --lr-map-scale-bar-display: none; }
lr-map::part(controls-bottom-right) { gap: var(--lr-space-s); }
lr-map::part(compass-icon) { color: var(--lr-color-brand); }
lr-map::part(attribution-link) { padding-inline: var(--lr-space-xs); }
lr-map::part(attribution-toggle) { background: transparent; }
```

Corner spacing also includes each control's margin; reset those public wrapper margins when
replacing them with a corner gap. Keep required credits visible and controls within the map.

When any attribution in the container is expanded, `controls-attribution-expanded` is added to
that container, both rows and all four corners. Compound part selectors can therefore reflow the
corners without observing shadow DOM. This bounded example stacks the two bottom corners on narrow
viewports; choose the breakpoint and footer reservation for the application:

```css
@media (max-width: 40rem) {
  lr-map::part(controls controls-attribution-expanded) {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: var(--lr-space-s);
  }
  lr-map::part(controls-top controls-attribution-expanded),
  lr-map::part(controls-bottom controls-attribution-expanded) { display: contents; }
  lr-map::part(controls-bottom-left controls-attribution-expanded),
  lr-map::part(controls-bottom-right controls-attribution-expanded) { position: static; }
  lr-map::part(controls-bottom-left controls-attribution-expanded) { align-self: flex-start; }
  lr-map::part(controls-bottom-right controls-attribution-expanded) { align-self: flex-end; }
}
```

Map content is clipped to its allocation. The host application owns stacking relative to page
siblings and the stacking contexts established by its ancestors.

`legend` is a localized `role="group"` containing a real list associated to the map canvas with
`aria-describedby`; each entry is a `listitem`, decorative swatches are inert/accessibility-hidden,
and the overlay is bounded to the map allocation with scrolling and long-label wrapping.
A swatch rendering an entry's `icon` carries `data-icon="true"`, paints the glyph in that entry's
own colour through `currentColor`, and drops the colour block, its border and the `pattern`
overlay — all three would sit on top of the shape they identify. The glyph stays decorative: the row's
visible label carries its meaning. That association is advertised only while it is true — while
the selected optional map peer is still loading, and after any failure, there is no map
container in the tree, so `legend` withholds `aria-controls` rather than leaving a dangling
idref.
Under `legendInteractive`, a row carrying a `value` wraps its swatch and label in a
`legend-toggle` `button` with `aria-pressed` rendered as the literal `"true"`/`"false"` — never
omitted, because a missing attribute reports "not a toggle button" rather than "unpressed". Setting
`legendControlRole="checkbox"` renders the SAME `button` with `role="checkbox"` and `aria-checked`
(also always the literal `"true"`/`"false"`) in place of `aria-pressed`, and nothing else about the
row changes. The button's accessible name is its own visible label (caller-supplied data, so
deliberately not localized), scoped by the legend's own localized group name; no `aria-label`
restates the state, which would make assistive tech announce it twice. A hidden row's button
additionally carries the
`legend-toggle-hidden` token — state lives in the part name, so `::part(legend-toggle-hidden)` is a
reachable hook — and dims only its `aria-hidden` swatch while re-colouring the label through the
quiet text token, so the label keeps AA contrast rather than fading with the whole button. In
forced colors the hidden row falls back to `line-through`, which survives a system-color collapse.
Each activation is announced through the shared light-DOM polite live region, using the same
`legendTypeShown`/`legendTypeHidden` strings `lr-graph-legend` announces with.
Under `legendCollapsible`, `legend-disclosure` is a native `button` whose **visible localized text
is its accessible name** and whose `aria-expanded` renders the literal `"true"`/`"false"` — never
omitted — with `aria-controls` naming the row list in the same shadow root (idrefs do not cross
shadow boundaries, so this is deliberately not an idref into the light DOM). It carries the shared
`--lr-icon-button-size` hit-area floor, and `legend-disclosure-icon` is the decorative chevron it
rotates: the shared icon set ships one right-pointing glyph and asks callers to rotate the wrapping
part, so collapsed points along the reading direction and expanded points down in both directions.
The rotation runs on `--lr-transition-fast`, which the token layer already flattens under
`prefers-reduced-motion`. A collapsed panel hides its gradient, rows, `legend-limit` summary and
trailing `legend` slot with the plain `hidden` attribute, so they leave layout, the accessibility
tree and the tab order together.
When at least one entry carries a `group`, each consecutive run renders inside `legend-group`
(`role="group"`, named by its own `legend-group-heading` through `aria-labelledby`) and **each run
gets its own `role="list"`**, because a `list` may only own `listitem`s — a `group` sitting directly
inside the outer list is an `aria-required-children`/`aria-required-parent` violation. The outer
container therefore drops its own `role` in that case; a legend with no groups keeps the single
`role="list"` it has always had. Row `aria-posinset`/`aria-setsize` stay whole-key values inside a
section: `aria-setsize` already reports the *input* count so a bounded key stays honest, and a
dropped row carries no attributable group, so a section adds a labelled sub-region without
renumbering the key.
`legend-limit` is the localized bounded-projection summary. If every authored row is rejected, it
displays the localized empty state. The five peer-chrome parts project stable Lyra names onto MapLibre-generated DOM without erasing peer-supplied part tokens;
`marker` retains a 24px minimum target in both axes even when a peer/custom marker has no intrinsic
content size. `popup-close-button` is the generated close control on an open marker popup, named `Close {label}`
(`mapCloseWithLabel`) with the marker's label so several open popups stay distinguishable. `error` is ordinary localized visible
text rendered in place of `container` for four distinct states: explicit style required, optional
peer unavailable, owner-realm WebGL2 unavailable, or initialization failed. A post-mount failure is
appended to the document's pre-mounted `[data-lr-live-region="assertive"]` sink rather than making
shadow chrome live; raw caught errors are never exposed.

**Standard peer controls:** after `lr-map-load`, narrow `.map` to the selected engine's `Map`.
For the default engine, import `NavigationControl` from `@aceshooting/lyra-map/controls/navigation`
and `ScaleControl` from `@aceshooting/lyra-map/controls/scale`, then use `addControl(new NavigationControl(), 'bottom-right')` and
`addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')`. No document-level peer CSS or
shadow-root modification is needed: navigation buttons, compass glyph, scale bar and control
corners are styled with Lyra tokens. The corners follow inline start/end under RTL. The legend
reserves vertical room for these controls and attribution, including after resize or removal.
Attribution also reserves legend space when it is the only control. Opposing occupied corners
share the available width, so expanded attribution wraps without covering a scale or navigation
control on the other side; controls stay aligned to their logical edge in both text directions.
Prefer the declarative `controls` property (`controls = { navigation: true, scale: { unit: 'metric' } }`),
which does the dynamic import, `addControl()` and removal for you; the imperative route below stays
supported for controls it does not cover, such as fullscreen.
Navigation exposes `navigation`, `zoom-in`, `zoom-out`, and `compass` parts; the scale exposes `scale`.
Button names update through `zoomIn`, `zoomOut`, and `mapResetNorth` locale strings. MapLibre retains
keyboard activation, compass rotation, zoom limits, scale units and viewport updates. No controls
other than default attribution are created until declared in `controls` or added by the application.

Navigation, scale, attribution and the legend follow the surrounding Glass or Solid surface
treatment. Their decorative filtering leaves native control behavior and map data paint intact.
The legend keeps its material stationary while its public surface scrolls. Solid, unsupported
filtering, reduced transparency, increased contrast and forced colors use opaque surfaces.
Remove opaque `background` overrides on these parts to allow the shared material to paint;
geometry and foreground overrides remain available through the existing public parts and tokens.

**Themeable custom properties:**

- `--lr-map-height` (default `var(--lr-size-24rem)`) — host block size, shared with the optional
  pre-upgrade reservation stylesheet. An explicit outer `block-size` still wins.
- `--lr-map-choropleth-fill-opacity` (default `0.75`) — fill opacity for the declarative
  `choropleth` layer and polygon fills in every `dataLayers` entry, a number or percentage clamped
  into `[0, 1]`. It intentionally inherits from
  an ancestor, so one scoped declaration rethemes every nested map without setting each host.
- `--lr-map-hidden-category-opacity` (default `0.15`) — opacity a category listed in
  `hiddenCategories` is muted to in the rendered MapLibre paint: `circle-opacity` and
  `circle-stroke-opacity` on the points layer and `icon-opacity` on the point-icon symbol layer.
  On categorized lines and polygon outlines, the token multiplies the configured `line-opacity`.
  Like the fill-opacity token it is read from the resolved cascade on every paint, because MapLibre
  draws to a WebGL canvas the CSS cascade never reaches, and it inherits from an ancestor. A
  `kind: 'heatmap'` entry is out of scope: a density surface has no per-category field to mute.
- `--lr-map-legend-hidden-swatch-opacity` (default `0.5`) — opacity of a hidden interactive legend
  row's decorative swatch. Only the `aria-hidden` swatch dims; the label re-colours through
  `--lr-color-text-quiet` instead, so it never drops below 4.5:1.
- `--lr-map-drawing-color` (default `var(--lr-color-brand)`) — color of the temporary drawing, its
  rubber band and the vertex handles. Read from the resolved cascade, so a theme change repaints it.
- `--lr-map-popup-close-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and
  `--lr-map-popup-close-button-hover-color` (default `var(--lr-color-brand)`) — hover background
  and foreground of `popup-close-button`.
- `--lr-map-popup-close-button-active-bg` (default `color-mix(in oklab,
var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`) and
  `--lr-map-popup-close-button-active-color` (default `var(--lr-color-brand)`) — pressed
  background and foreground of `popup-close-button`.
- Scale, attribution, overlay-row, legend-toggle, and numeric tokens — `--lr-map-scale-line-height`
  (with centered `inline-flex` scale layout), `--lr-map-scale-font-variant-numeric`,
  `--lr-map-tabular-nums` (default `tabular-nums`), `--lr-map-scale-backdrop-filter`,
  `--lr-map-control-backdrop-filter`, `--lr-map-control-corner-direction`,
  `--lr-map-control-corner-gap`, `--lr-map-control-row-align`, `--lr-map-attribution-link-gap`,
  `--lr-map-attribution-link-row-gap`, `--lr-map-attribution-shadow`,
  `--lr-map-attribution-backdrop-filter`, `--lr-map-attribution-content-display`,
  `--lr-map-attribution-popover-position`, `--lr-map-attribution-popover-inset-block-end`,
  `--lr-map-attribution-popover-inset-inline-end`, `--lr-map-attribution-popover-inline-size`,
  `--lr-map-attribution-popover-max-block-size`, `--lr-map-attribution-popover-overflow`,
  `--lr-map-attribution-popover-padding`, `--lr-map-attribution-popover-border`,
  `--lr-map-attribution-popover-radius`, `--lr-map-attribution-popover-bg`,
  `--lr-map-attribution-popover-shadow`, `--lr-map-attribution-popover-backdrop-filter`,
  `--lr-map-legend-backdrop-filter`, `--lr-map-legend-toggle-gap`,
  `--lr-map-legend-toggle-radius`, `--lr-map-legend-toggle-color`,
  `--lr-map-legend-toggle-hover-bg`, `--lr-map-legend-toggle-active-bg`,
  `--lr-map-anchor-close-color`, and `--lr-map-anchor-close-radius`.
- Shared tokens — `--lr-space-xs/-s`, `--lr-color-surface`, `--lr-color-border` (the navigation
  control group), `--lr-color-border-subtle` (popup, legend and legend-limit rule edges),
  `--lr-shadow`, `--lr-radius`.

### Content Security Policy

These are the directives the default modular engine (`@aceshooting/lyra-map`) and the component
need, by resource. Merge them into the application's existing policy.

| Resource | How it loads | Directive |
| --- | --- | --- |
| Renderer modules and feature chunks | dynamic `import()` from the application's origin | `script-src 'self'` |
| Renderer worker (same-origin URL from `lyraMapWorkerPlugin()`) | `new Worker(url, { type: 'module' })` | `worker-src 'self'` (falls back to `child-src`, then `script-src`) |
| Worker served from another origin | a `blob:` module that imports it | `worker-src blob:` plus that origin in `script-src` |
| Worker in a sandboxed (opaque-origin) frame | a `data:` module that imports it | `worker-src data:` |
| Style JSON, TileJSON, glyph PBFs, sprite JSON and PNG, style `font-faces` files | `fetch()` on the page | `connect-src` |
| Vector tiles, GeoJSON `data` URLs | `fetch()` inside the worker | `connect-src` (see the worker note below) |
| Raster and raster-DEM tiles, image sources | `fetch()` | `connect-src` |
| Plain raster tiles with `refresh-expired-tiles="false"` | `<img crossorigin>` | `img-src` |
| Video sources | `<video>` | `media-src` |
| Navigation, compass and geolocate control icons | CSS `data:` SVG masks | `img-src data:` |
| `images` / `imageProvider` URLs | CORS `fetch()`, then decoded through an `<img>` from a `blob:` (raster) or `data:` (SVG) URL | `connect-src` for the host, `img-src blob: data:` |
| Image-layer `blob:` or `data:` URLs | the component decodes it through a `blob:` URL that the engine then fetches | `connect-src blob:`, `img-src blob:` |

Sprites decode with `createImageBitmap()` and need no `blob:` source; only a browser without that
API falls back to an `<img>` from a `blob:` URL. Style `font-faces` files are fetched and
registered from their bytes, so they need `connect-src`, not `font-src`. Raster-DEM tiles, tiles
behind a custom protocol, and tiles whose request a transform gives headers other than `Accept`
always use `fetch()`, even with `refresh-expired-tiles="false"`; image elements still require the
tile host to send CORS headers.

A worker started from a network URL runs under the policy delivered with **its own script
response**, not the page's. Serve the same `Content-Security-Policy` header on the emitted worker
chunk (and its imported modules) so vector-tile and GeoJSON requests stay restricted. A `blob:` or
`data:` worker inherits the page's policy.

The map sets its own element styles through the CSSOM, so it needs no `style-src 'unsafe-inline'`;
see [Content Security Policy: `style-src`](../shared/styles-and-tokens.md#content-security-policy-style-src)
for the library-wide rule and its exceptions.

A minimal policy for one vector-tile host whose style, glyphs and sprites live there, merged into
an application served from its own origin:

```http
Content-Security-Policy: script-src 'self'; worker-src 'self';
  connect-src 'self' https://tiles.example.com; img-src 'self' data: blob:
```

Add `https://tiles.example.com` to `img-src` only for raster tiles loaded with
`refresh-expired-tiles="false"`, and `blob:` to `connect-src` only for image layers with local
`blob:`/`data:` URLs. Pages enforcing Trusted Types call `setTrustedTypesPolicy()` from
`@aceshooting/lyra-map` before the first map is constructed. That policy covers the engine's worker
URL and its own HTML sanitizer only: credits with a link, marker popups with `unsafeHtml` and map
exports can still fail on such a page. `engine="maplibre"` uses the native peer's own worker setup;
apply that engine's CSP guidance to it.

### Migrating a raw engine map to `lr-map`

Move the map's desired state into the component before connecting it. Keep `mapStyle` for the
basemap and `overlays` for application-owned native sources and layers. The component prepares the
modular features, installs those resources and restores them after each style replacement.

| Raw engine operation | Component-owned equivalent |
| --- | --- |
| `new Map({ style, center, zoom })` | `mapStyle`, `center`, `zoom` and the element's allocation |
| `addSource()` / `addLayer()` and style-load replay | `overlays.sources` / `overlays.layers`, or `dataLayers` for the documented data-layer models |
| `addImage()` / missing-image listener | `images` / `imageProvider` |
| Basemap `setPaintProperty()` / `setLayoutProperty()` / `moveLayer()` | `styleOverrides` with a basemap `layerId` or selector; `before` controls placement |
| Camera moves and fitting | `flyTo()`, `easeTo()`, `jumpTo()`, `fitBounds()` and `fitToData()` |
| Polling `isStyleLoaded()` and installing a style-load listener | `whenStyleReady()` for style restoration; `whenIdle()` for subsequent resource/render work |

For example, this overlay remains owned when the basemap changes:

```ts
import {
  LYRA_MAP_EMPTY_STYLE,
  type LyraMapStyleSpecification,
} from '@aceshooting/lyra-ui/components/lr-map.js';

const mapEl = document.createElement('lr-map');
mapEl.setAttribute('aria-label', 'Locations');
mapEl.style.blockSize = '24rem';
mapEl.initialization = 'eager';
mapEl.mapStyle = LYRA_MAP_EMPTY_STYLE;
mapEl.center = [2.35, 48.85];
mapEl.zoom = 10;
mapEl.overlays = {
  sources: [{
    id: 'locations-source',
    source: {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature', id: 'location-1', properties: {},
          geometry: { type: 'Point', coordinates: [2.35, 48.85] },
        }],
      },
    },
  }],
  layers: [{
    interactive: true,
    layer: {
      id: 'locations-circles', type: 'circle', source: 'locations-source',
      paint: { 'circle-color': 'var(--lr-color-brand)', 'circle-radius': 6 },
    },
  }],
};
document.body.append(mapEl);
await mapEl.whenStyleReady();
await mapEl.whenControlsReady();

async function replaceBasemap(style: LyraMapStyleSpecification): Promise<void> {
  mapEl.mapStyle = style;
  await mapEl.whenStyleReady();
  // The component has restored locations-source and locations-circles.
}
```

Configure the companion worker as shown below before running this example. Handle rejected
readiness promises when navigation disconnects the element, a newer style supersedes the request,
or resource preparation fails. After reassigning overlay data or mutable paint/layout on the same
style, await `whenIdle()` before relying on the rendered result.

Keep the application snapshot authoritative and assign fresh `overlays`, `images` and
`styleOverrides` values when they change. An incremental `updateSourceData()` call does not rewrite
that snapshot: the next style replacement restores the controlled source data. Keep source, layer
and image IDs distinct from the basemap and component-generated resources. A `before` anchor must
be valid for the replacement basemap too; omit it when no shared anchor exists.

Remove the old callbacks that re-add these same resources on every style load. Use
`lr-map-style-load` to observe completed restoration. Direct mutations through the `map` getter
remain outside declarative ownership; move resources that must survive basemap changes into the
properties above. Retain application selection state across source identity changes, and check
boolean admission when applying it through `setFeatureState()`.

**Optional peer deps:** the default is `@aceshooting/lyra-map` `^1.5.2 || ^2.0.0` (lazy-loaded). Install and
configure the companion's Vite plugin so the engine and module worker share the same emitted
feature graph:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { lyraMapWorkerPlugin } from '@aceshooting/lyra-map/vite';
export default defineConfig({ plugins: [lyraMapWorkerPlugin()] });
```

Other bundlers (esbuild, webpack 5, Rspack) have no plugin: build `@aceshooting/lyra-map/worker`
as its own ES-module entry with a stable filename (esbuild `entryPoints` with `splitting` and
`format: 'esm'`; webpack and Rspack a second `entry` with `experiments.outputModule` and
`output.module`), then call `setWorkerUrl()` from `@aceshooting/lyra-map` with that same-origin
URL before the first map is constructed. Build the URL from `document.baseURI`, not
`new URL('./x', import.meta.url)`, which webpack and Rspack rewrite into an asset. The complete
verified configurations are in the `@aceshooting/lyra-map` README ("Other bundlers").

The plugin configures the worker as the selected renderer is bundled; application startup needs
no companion pre-import or readiness gate. Configure one plugin instance per application build,
including when a workspace re-exports it. For an optional warm-up when navigation intent is known:

```ts
import { LyraMap } from '@aceshooting/lyra-ui/components/lr-map.js';

void LyraMap.preload();
```

`preload()` starts the selected engine import without constructing a map, creating a WebGL context
or waiting for a style. It is optional and does not replace worker configuration or an element's
`whenStyleReady()` / `whenIdle()` promises. Await its boolean result only when the application needs
to choose its own fallback; `false` means that the selected engine could not load. For an element
that will use `engine="maplibre"`, warm that engine with `LyraMap.preload('maplibre')` instead.

The plugin disables document module-preload helpers for chunks also imported by workers. See the
companion README for Rollup/Rolldown integration or the explicit `setWorkerUrl()` override. Missing
worker configuration fails visibly. Importing the companion during SSR is safe; worker creation
occurs in the browser.

`<lr-map>` styles the generated canvas, marker, popup, and control DOM inside its shadow root;
a page-level map stylesheet is neither required nor able to reach those nodes. The explicit
`engine="maplibre"` choice uses the separate optional `maplibre-gl` `>=5 <7` peer. Canonical v6 needs
its own bundler-specific module-worker URL; v5's standard build includes its worker. A rejected engine
import (a network or chunk failure) is retried by the next map that connects; an installed engine
missing a capability the map needs is not.

With the default companion configured:

```html
<lr-map center="[2.35, 48.85]" zoom="10"></lr-map>
<script type="module">
  const m = document.querySelector("lr-map");
  m.mapStyle = { version: 8, sources: {}, layers: [] }; // explicit, network-silent baseline
  m.choropleth = {
    sourceId: "regions",
    geojson: myGeoJson,
    field: "value",
    stops: [
      [0, "#cde2fb"],
      [100, "#0969da"],
    ],
  };
  m.legend = [
    { color: "#cde2fb", label: "Low", pattern: "solid" },
    { color: "#0969da", label: "High", pattern: "diagonal" },
  ];
  m.markers = [{ lngLat: [2.29, 48.86], label: "Eiffel Tower" }];
  m.renderWorldCopies = false;
  m.addEventListener("lr-map-marker-activate", (e) =>
    console.log(e.detail.id, e.detail.lngLat)
  );
  m.addEventListener("lr-map-click", (e) =>
    console.log(e.detail.feature?.properties)
  );
</script>
```

### Moving from full MapLibre to the modular engine

For an existing `lr-map`, install the compatible `@aceshooting/lyra-map` companion, add
`lyraMapWorkerPlugin()` to the Vite configuration above, and set `engine="modular"` before the
element connects (or omit `engine`, whose default is `modular`). Existing style descriptors and
component-owned overlays keep the same shape. Changing `engine` on a connected element takes
effect only after disconnect/reconnect.

Register custom protocols through `@aceshooting/lyra-map` when using the modular engine; protocol
registrations on `maplibre-gl` belong to that other engine. Declarative component resources prepare
their required feature families automatically. Any remaining direct `map.addSource()` /
`map.addLayer()` / projection / terrain mutations must await the modular map's
`prepareFeatures()` with their real descriptors first, as described above.

The modular plugin does not configure full MapLibre's worker. If an element still explicitly uses
`engine="maplibre"`, retain that engine's setup. For Vite and MapLibre v6:

```ts
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  LYRA_MAP_EMPTY_STYLE,
} from '@aceshooting/lyra-ui/components/lr-map.js';

setWorkerUrl(workerUrl);
const nativeMapEl = document.createElement('lr-map');
nativeMapEl.engine = 'maplibre';
nativeMapEl.mapStyle = LYRA_MAP_EMPTY_STYLE;
nativeMapEl.style.blockSize = '24rem';
document.body.append(nativeMapEl);
```

Run worker setup before connecting any full-engine element. MapLibre v5's standard build includes
its worker; other build variants and bundlers have their own setup (see
https://maplibre.org/maplibre-gl-js/docs/#esm). Remove the full-engine worker import and dependency
only when no remaining consumer uses them. The component styles its own shadow DOM for either
engine; keep a page-level engine stylesheet only for raw maps that still need it. Deploy the
modular renderer, worker and every emitted feature chunk together.

**Known gotchas:**

- Construction is transactional. A constructor/setup/get-canvas failure removes any partially
  created peer instance, renders only the localized initialization failure, and can retry after a
  new style or reconnect without an unhandled promise rejection. Capability probes and error
  constructors come from the current owner document, including after same-origin adoption.
- Every marker handles Enter and Space as button activation. Both cancel their keydown whether or
  not a popup exists (no page scroll, no peer keypress toggle); the component emits exactly one
  cancelable `lr-map-marker-activate` and then toggles the popup once unless it was prevented.
- clearing or swapping the choropleth no longer leaks the old layer: setting `choropleth =
undefined`, or changing `choropleth.sourceId` to a different value, now calls `removeLayer`/
  `removeSource` on whatever was previously applied before adding the new one (or nothing, if
  cleared).
- `mapStyle` changes after construction now call `setStyle()` (in addition to `center`/`zoom`
  already calling `setCenter`/`setZoom`) — the choropleth and `dataLayers` are both automatically
  re-applied once the new style's own `'style.load'` fires, since a style change wipes every
  layer/source maplibre-gl knows about.
- Point markers now have a declarative API (`markers`, above) with popup support — narrowing the
  runtime `.map` value and manually constructing `new maplibregl.Marker()` are no longer the only
  way to place pins.
- A marker uses `label` as its accessible name, then visible text extracted from trusted
  `unsafeHtml`, and then the localized marker name. Popup ownership is exposed through
  `aria-controls`/`aria-expanded`; an open popup is a named
  `role="dialog"` and its localized close button exposes `part="popup-close-button"`. The map
  canvas, markers, popups, and MapLibre's own control strings all follow the component's effective
  locale.
- Ancestor theme-attribute and custom-property changes repaint the already-applied choropleth and
  data-layer colors/opacities in place. This does not recreate MapLibre sources/layers, replace the
  style, or reset the current viewport.
- Clicking does not select or highlight a feature automatically. Use `setFeatureState()` with
  feature-state-aware paint for application-owned selection, or assign `anchorLngLat` and slotted
  anchor content to show feature details. Marker popups remain available through `unsafeHtml`/`label`.
- `LyraMapLegendEntry.color` is validated against a strict CSS-color-syntax allowlist before being applied
  to the legend swatch's `background-color`, rejecting anything that isn't recognizable color syntax
  (notably `url(...)`, which `background` also accepts and would otherwise fetch as soon as the
  swatch renders). The `pattern` remains distinct in forced colors through solid, dashed,
  dotted, and double border/shape encodings.
- While the selected map peer is resolving, the base exposes `aria-busy="true"` and shows a
  decorative `<lr-skeleton shape="rect" announce="false">` in place of the map container. The host
  mirrors the base's busy state unless the application has set its own `aria-busy` value.
  Ordinary sr-only text preserves the localized `loading` label without creating a shadow live
  region.
- `initialization='visible'` (the default) waits for the element to intersect the viewport before
  constructing its map and WebGL context. `idle` and `eager` select the other admission modes.
  Deferred construction shows the localized initialization placeholder; `map` remains undefined
  and `lr-map-load` waits for construction. Without `IntersectionObserver`, visible admission
  proceeds once the peer and caller inputs are ready.
- Busy state follows construction, not deferral. Once the viewport check reports the element
  off-screen (or, for `interaction`, until the first input), the map is deferred: host and base
  read `aria-busy="false"` even while the peer prefetches. From admission (scrolled into view,
  idle time, `eager`, input) until the map is built they read `"true"`; afterwards `"false"`. Tell
  the states apart without a separate signal: deferred is `aria-busy="false"` with `map` undefined
  and no `error` part; loading is `aria-busy="true"`; built is `map` defined
  (`lr-map-load` fired, `whenStyleReady()` settled). `idle` waits at most about a second, so it
  counts as loading. Before the first viewport report a `visible` map reads `"true"`, so an
  on-screen map never flips to `"false"` before it loads.
- Once constructed, the owner realm's `ResizeObserver` watches the rendered map container and calls
  the current peer's `resize()` on allocation changes. It is replaced on reconnect/adoption and
  disconnected before peer teardown, so a stale delivery cannot resize a removed map. Browsers
  without `ResizeObserver` retain MapLibre's own window-resize behavior.

---

### Geographic scene input and text fallback

The property-only `scene` accepts a `LyraMapScene` with an `objects` array of `marker`,
`path`, `arc` and `model` records. Every object has a unique exact-string `id` and a required
plain-text `label`. Positions use `{ lngLat: [longitude, latitude], altitude?,
altitudeReference? }`; altitude is in meters and defaults to 0 above `sea-level`, with `terrain`
as the other reference. Model sources use `{ format, bytes }` or `{ format, src }`, with formats
`gltf`, `glb`, `stl`, `obj`, `ply`, `xyz` and `pcd`. Use a property binding, never an attribute.

Optional descriptor fields use these admission defaults:

| Field | Default |
| --- | --- |
| Position `altitude` / `altitudeReference` | `0` meters / `'sea-level'` |
| Object `color` / `opacity` | No authored color override / `1` |
| Object `interactive` / `showLabel` | `true` / `false` |
| Marker `radius` | `6` |
| Path `interpolation` / `width` | `'great-circle'` / `2` |
| Arc `width` | `2` (`height` is required) |
| Model `metersPerUnit` / `orientation` | `1` / identity `[0, 0, 0, 1]` |

Opacity must be between 0 and 1; radius, width and model scale must be positive. Model orientation
is a scalar-last quaternion normalized during admission. Model fields describe requested rendering,
which is not yet drawn. `interactive` controls text-row activation; `showLabel` does not hide the
required label from the text fallback, and rendered labels are not drawn.

```ts
import '@aceshooting/lyra-ui/components/lr-map.js';
import type { LyraMapScene } from '@aceshooting/lyra-ui/components/lr-map.js';

const scene: LyraMapScene = { objects: [
  { kind: 'marker', id: 'station', label: 'Central station',
    position: { lngLat: [6.134, 49.6] }, interactive: true },
] };
const map = document.querySelector('lr-map')!;
map.scene = scene;
```

Accepted scenes are drawn on the map and keep the accessible text fallback. Markers render as
geographic circles through the optional `@aceshooting/lyra-map/scene` bridge. Paths and arcs render
as one scene-owned GeoJSON source and line layer, with each object's resolved `color` (default: the
accent token), `width` in CSS pixels and `opacity`. Markers draw above lines. Models are not fetched,
parsed or drawn. Existing `markers`, `dataLayers`, projection and terrain configuration remain
separate APIs.

Path `interpolation: 'great-circle'` follows the shortest route on the globe, sampled at most one
degree apart; `'linear'` joins vertices straight in longitude/latitude. Both cross the antimeridian
the shorter way. An arc follows the great circle from `start` to `end`; its altitude interpolates
linearly between the endpoint altitudes and adds a parabolic rise of `height` meters (`0` to
`100,000,000`, like position altitude), `height * 4t(1 - t)`, peaking at the midpoint. Generated
vertices carry that altitude as the third GeoJSON coordinate.

A path or arc at zero altitude against the displayed surface (`sea-level` without terrain, or
`terrain`) drapes on the flat line layer. Any other altitude, a nonzero arc `height`, or `sea-level`
geometry while terrain is displayed is drawn in 3D at its authored altitude through the custom
layer bridge of `@aceshooting/lyra-map/scene` (see [Custom 3D layers](#custom-3d-layers)), which
loads on first use. Its screen width stays `width` CSS pixels, depth tests against the map, and
globe horizons hide the far side. `terrain` altitude adds displayed terrain height from the engine's
elevation query. All positions on a path and both endpoints of an arc must use the same altitude
reference. A mixed reference rejects the entire scene assignment.

At the current tile zoom, the 3D layer splits long segments into pieces spanning at most 1.5 tiles
on either axis. It allows up to 262,144 pieces across all nontransparent elevated paths and arcs.
If this limit is exceeded, or the bridge is missing or fails to load or render, the layer falls back
to ground tracks for the whole scene revision and reports `partial` with code `altitude`. Changing terrain re-evaluates
this. A style replacement reinstalls scene lines after the new style loads, and a 3D renderer that
failed against the previous style is retried; WebGL context loss reports `context-lost` and
reinstalls the lines once the restored style loads. Clearing the scene, removing every path and arc,
or disconnecting the map removes them. 3D lines are drawn in runs that each stay within a few tiles
of their own origin, so lines spanning many tiles at higher zooms keep their shape; a segment with
one endpoint behind the camera draws its visible part. Marker colors that cannot be resolved, and
marker renderer `limit`/`engine` errors before installation, report `unavailable` rather than
staying `loading`.

A connected assignment snapshots and admits input synchronously before returning. A detached
assignment is accepted on connection in that document's realm. Assign a new scene object to
request an update; mutating an existing graph in place is not an update API. Invalid updates
retain the last accepted rows and report the rejected update. `{ objects: [] }` accepts an empty
scene; `undefined` clears accepted ownership. Leaving `scene` unset preserves existing behavior
and adds no scene panel.

Direct source bytes are copied on admission. Reusing the same source record with unchanged
metadata reuses its owned snapshot, including after its original buffer detaches. Replace the
source record to supply new content. Clearing, disconnecting or adopting the map revokes that
reuse; reconnect accepts current authored input again. Relative source URLs resolve against the
connected owner document; acceptance alone does not fetch them.

Admission rejects the complete update rather than truncating it:

| Input | Ceiling |
| --- | --- |
| Objects / model objects per scene | 2,000 / 32 |
| Authored positions per scene / positions per path | 65,536 / 4,096 |
| Generated path and arc vertices per scene | 262,144; great-circle sampling coarsens to fit, and code `limit` is reported otherwise |
| ID / required label / optional color | 1–1,024 / 16,384 / 1,024 UTF-16 units |
| Model `src` / resolved absolute source URL | 1,048,576 UTF-16 units each |
| Aggregate authored IDs, labels, colors and model `src` occurrences | 4,194,304 UTF-16 units per request |
| Aggregate resolved source URLs | 4,194,304 UTF-16 units per source stage |
| Library-owned encoded source snapshots, including staged replacements and retained associations | 64 MiB shared per connection |

A marker/model counts as one authored position and an arc as two. Text field limits apply before
trimming or resolution; repeated authored references may count again. Resolved URL accounting
counts each source-record association once, including reused associations, while distinct records
count separately. These are admission limits, not a total JavaScript heap bound; the public
property still retains caller input, including a rejected assignment. Generated geometry and
rendering resources need separate limits.

The expandable text panel pages accepted objects with at most 100 rows rendered at once.
Interactive rows support pointer, Enter and Space activation without implicitly panning; other
rows remain text. Caller labels render as text. Style the surface with `scene-panel`,
`scene-toggle`, `scene-list`, `scene-item`, `scene-pagination` and `scene-status` parts.

`lr-map-scene-state` emits immutable `{ revision, state, code? }` detail against the accepted
revision. Accepted empty input and clear report `empty`. Nonempty input reports `loading`, then
one settled state: `ready` when every object is installed on the map exactly; `partial` with a code
when some objects are missing or approximated; or `unavailable` with a code when nothing could be
drawn. Codes are `altitude` (drawn as a ground track because the 3D bridge is unavailable or the layer exceeds its piece limit), `model` (models are not drawn), `engine` (the
map, its optional scene renderer or a native layer failed), `limit` (generated geometry exceeds the
vertex limit) and `context-lost` (the WebGL context is lost; drawing resumes on restore). When
several apply, the most significant is reported in that reverse order, `context-lost` first. A
settled state can change again on a style replacement, terrain change or context loss. `ready`
means installed, not visible: the viewport, terrain and occlusion still apply. Rejected input
reports `error` with `invalid` or `limit` while retaining the previous accepted revision, and
renderer progress does not replace that report until a new scene is accepted. `loading` and
`ready` are not announced; `partial` is announced politely and `unavailable`, `empty` and `error`
assertively. The `scene-status` part shows the current text except when `ready`. `lr-map-scene-activate` emits immutable `{ id, kind, layerId?, source,
position? }` detail, with `source: 'pointer' | 'keyboard'`; positional marker/model actions include
the accepted geographic position. A pointer click that a custom 3D layer's `pick()` hits reports
`kind: 'custom'`, the hit `id`, the layer's `layerId` and the hit's optional `position`. Both events bubble, are composed and are noncancelable.

### Declarative globe and terrain configuration

`lr-map.projection` accepts `'mercator'` or `'globe'`. Leaving it unset preserves the projection
in `mapStyle`, including a native projection expression. Clearing an override restores the
captured configuration of the **current** style; an asynchronous style replacement establishes
a new baseline after that replacement actually loads. Removing the `projection` attribute or
assigning `undefined` releases ownership. Invalid projection strings normalize to unset.

The property-only `terrain` accepts `{ source, exaggeration? }`. `source` must name an existing
`raster-dem` source in the current `mapStyle`; the component never adds a DEM provider or removes
caller-owned sources. Exaggeration defaults to 1 and accepts finite numbers greater than or equal
to zero, with no upper cap. Assign `null` to disable terrain explicitly, or `undefined` to restore
the current style's terrain. The record is snapshotted on assignment; replace the record to change
it. The new settings do not change the existing camera, overlay or control ownership contracts.

```ts
import '@aceshooting/lyra-ui/components/lr-map.js';
import type { LyraMapTerrain } from '@aceshooting/lyra-ui/components/lr-map.js';

const map = document.querySelector('lr-map')!;
// Supply mapStyle with a raster-dem source named "elevation" before enabling terrain.
const terrain: LyraMapTerrain = { source: 'elevation', exaggeration: 1.5 };
map.projection = 'globe';
map.terrain = terrain;
await map.whenIdle();

map.terrain = null;       // Disable terrain, preserving its source.
await map.whenIdle();
map.projection = undefined;
map.terrain = undefined;  // Restore this style's original configuration.
await map.whenIdle();
```

Initial overrides and style-replacement replay are included in `whenStyleReady()` and
`lr-map-style-load`. A same-style change leaves that completed style barrier alone; await
`whenIdle()` for each new configuration. An equal effective configuration does not call the
native setters again. Superseded preparation cannot mutate a newer style or a disconnected map.

Unsupported capabilities, malformed terrain or a missing/wrong-kind elevation source reject
readiness with `MapReadinessError` and show the existing localized map fallback. Native setters
are not an atomic transaction; a failed application retires the map instead of reporting a
partially configured scene as ready. Reconnect or assign a valid `mapStyle` to retry. Do not
mutate native projection/terrain while the matching declarative override owns it; clear the
override first. Native toolbar controls are not added by these properties: compose ordinary
Lyra buttons and a slider around the map, or opt into the component-owned toggles below. Terrain exaggeration is
a display scale, not a physical simulation.

### Component-owned globe and terrain controls

`controls.globe` accepts `true` or `{ position?, order? }`. `controls.terrain` accepts
`false` or `{ source, exaggeration?, position?, order? }`; the source is required and `true`
is not accepted. Both default to `top-right`, order 0. Equal-order controls read navigation,
scale, geolocate, globe, terrain, attribution. Existing corner mirroring follows RTL.

```ts
map.controls = {
  globe: true,
  terrain: { source: 'elevation', exaggeration: 1.5 },
};
```

Installing or changing these controls does not change the scene. Activation first emits the
cancelable `lr-map-projection-change-request` or `lr-map-terrain-change-request` with the same
detail; unless a listener prevents it or assigns the property itself, it assigns `projection`
or `terrain`, then emits a noncancelable event: `lr-map-projection-change` carries
`{ projection, source: 'control' }`; `lr-map-terrain-change` carries
`{ terrain, source: 'control' }`. Await `whenIdle()` for application. Programmatic changes and
style replay do not emit either event. A controlled application can synchronously reassign the
property in the event handler; its latest assignment wins.

Pressed state reflects settled native configuration. Literal globe is pressed, mercator is not;
expression-valued projection is mixed. Transition metadata does not change a literal's state.
The terrain toggle disables any active terrain, including a different source; enabling uses its
configured source and scale. A missing enable source disables that action with localized feedback;
disabling active terrain remains available. Source availability recovers after style/source updates.
Controls are disabled while scene changes are pending. `whenControlsReady()` covers installation,
not terrain tiles or scene application. Showing a control never downloads or guesses a DEM source.

Use `globe-control`, `globe-button`, `globe-icon`, `terrain-control`, `terrain-button` and
`terrain-icon` parts for the owned chrome. Labels use `mapGlobe` and `mapTerrain` localization keys.

### Saved viewpoints, camera tours and following

Import `createMapCameraSession` from `@aceshooting/lyra-ui/map-camera-session.js`. It registers no
element and loads no engine; register `lr-map` separately. Create a session after
`whenStyleReady()` resolves on a connected map. One session owns a map's camera at a time.

```ts
import '@aceshooting/lyra-ui/components/lr-map.js';
import { createMapCameraSession, type MapViewpoint } from '@aceshooting/lyra-ui/map-camera-session.js';
import { createSimulationClock } from '@aceshooting/lyra-ui/simulation-clock.js';

const map = document.querySelector('lr-map')!;
await map.whenStyleReady();
const camera = createMapCameraSession(map);

const saved: MapViewpoint = camera.capture();     // { center, zoom, bearing, pitch }, frozen
camera.restore(saved, { kind: 'fly', duration: 1200 });

const start = Date.UTC(2026, 0, 15, 12);
const clock = createSimulationClock({ range: [start, start + 60_000], instant: start });
camera.tour(clock, { keyframes: [
  { instant: start, view: saved },
  { instant: start + 20_000, view: { center: [2.35, 48.86], zoom: 9, bearing: 30, pitch: 45 } },
  { instant: start + 60_000, view: saved, interpolation: 'hold' },
] });
clock.play();

map.scene = { objects: [{ kind: 'marker', id: 'relay-1', label: 'Relay 1', position: { lngLat: [-3, 48.2] } }] };
camera.follow({ objectId: 'relay-1', mode: 'ground', zoom: 7 });

map.addEventListener('lr-map-camera-interrupt', event => showReason(event.detail.reason));
camera.subscribe(snapshot => render(snapshot.mode, snapshot.active, snapshot.reason));
// When the application scope ends:
camera.dispose(); clock.dispose();
```

`capture()` returns the current camera as a detached frozen `MapViewpoint`. `restore(viewpoint,
transition?)` validates the whole viewpoint (longitude in `[-180, 180]`, latitude in `[-90, 90]`,
finite zoom and bearing, pitch in `[0, 85]`) and moves with `kind: 'jump'` (the default), `'ease'`
or `'fly'`; `duration` is milliseconds, finite and at least 0. The map's zoom limits clamp zoom.

`tour(clock, tour)` samples 1 to 1,024 keyframes whose `instant` values strictly increase, on the
clock's delivered instants; the gap between instants is each segment's duration. Linear segments
interpolate centre, zoom, bearing and pitch, with longitude and bearing taking the shorter way
round; `interpolation: 'hold'` keeps a keyframe until the next one. Before the first keyframe the
tour holds it, and after the last it holds the last. Seeking, pausing and the clock rate apply
directly. The tour stays active at the range end until another action, `stop()` or an
interruption; disposing the clock ends it with reason `engine`.

`follow({ objectId, mode: 'ground', zoom?, bearing?, pitch? })` centres an accepted `scene`
marker or model and moves again each time an assigned `scene` changes that object's accepted
position. Following needs no scene rendering: it reads accepted geography. Omitted axes keep the
camera's values from the start of following. A missing object keeps following armed with
`trackingStatus: 'missing'`; a path or arc fails with `invalid-follow`. Drive a moving object from
the shared clock by assigning a new `scene` from a clock subscription.

Each new `restore()`, `tour()` or `follow()` replaces the previous action without an interrupt
event; `stop()` ends it in place. A drag, wheel, touch, box-zoom or keyboard gesture ends the action
and lets the gesture continue; `flyTo()`, `easeTo()`, `jumpTo()`, `fitBounds()`, `fitToData()` or a
different `center`/`zoom` assignment ends it as `external`; a `mapStyle`, `projection` or `terrain`
change ends it as `style` and stops its animation; a lost rendering context ends it as `engine`. In
each case the session snapshot becomes `{ mode: 'idle', active: false, reason }` and the map emits
`lr-map-camera-interrupt` once, after ownership settles, so a listener can start a newer action. A
map without a session never emits it. Re-assigning an equal `center`/`zoom` mirror does not
interrupt.

Under `prefers-reduced-motion: reduce` or `data-lr-motion="reduce"`, `restore()` jumps instead of
animating, a tour holds each keyframe instead of interpolating, and following centres the object
once and then holds still. A motion preference change while an animated restore runs completes it
as a jump.

Disconnecting or adopting the map disposes the session permanently with reason `disconnect`; create
a new session after the map reconnects and its style is ready. `dispose()`, or aborting
`options.signal`, releases the camera; both are idempotent. Methods on a disposed session throw
`disposed`.

`snapshot` and `subscribe(listener, { signal? })` report frozen `MapCameraSessionSnapshot`
records: `mode` (`'idle' | 'viewpoint' | 'tour' | 'follow'`), `active` and `reason`
(`MapCameraSessionReason`: `'initial' | 'start' | 'complete' | 'stop' | 'user' | 'external' |
'style' | 'disconnect' | 'engine' | 'disposed'`). Follow snapshots add `objectId`, `followMode`,
`trackingStatus` (`'pending' | 'ground' | 'missing' | 'unavailable'` while ground following),
`corrections` and an optional `unavailableReason`. A listener runs once on subscription.

Failures throw `MapCameraSessionError` synchronously and leave the running action unchanged. Its
`code` is `MapCameraSessionErrorCode`: `'unsupported-map'` (a connected element without camera
support), `'inactive-map'` (disconnected), `'already-bound'` (another session owns the camera),
`'unavailable'` (style not ready, pending camera work, or a refused engine command),
`'invalid-viewpoint'`, `'invalid-tour'`, `'invalid-follow'`, `'invalid-clock'`,
`'invalid-options'` or `'disposed'`. Input records must be plain own-data objects; accessors and
unknown fields are rejected without being read.

### Custom 3D layers

Import `addMapCustomLayer` from `@aceshooting/lyra-ui/map-custom-layers.js` to add a trusted WebGL2
effect, such as a beam, coverage cone, cloud or particle system, to a connected `lr-map`. It
registers no element; the bridge loads from the optional `@aceshooting/lyra-map/scene` entry on
first use, so ordinary `lr-map` imports never load it. Rendering a beam or cone does not compute its
physical validity; that stays application logic.

```ts
import '@aceshooting/lyra-ui/components/lr-map.js';
import { addMapCustomLayer, type LyraMapCustomLayer } from '@aceshooting/lyra-ui/map-custom-layers.js';

const beam: LyraMapCustomLayer = {
  id: 'uplink-beam', label: 'Uplink beam',
  create(context) {
    const { gl } = context;          // the map's own WebGL2 context
    const vao = gl.createVertexArray();
    let program: WebGLProgram | undefined;
    return {
      render(frame) {
        const top = frame.geographic.resolve({ lngLat: [6.13, 49.61], altitude: 20_000 });
        if (top.status !== 'resolved') return;
        const origin = context.geographic.frameFor(top);
        const shader = frame.geographic.shader(origin);       // prelude, defines, uniforms
        const xyz = frame.geographic.encode(top, origin);     // tile-local x, y and meters
        program ??= compile(gl, shader);                      // your GLSL body calls lrProjectPosition()
        upload(gl, program, shader.uniforms, xyz);
        gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 36);
      },
      dispose() { if (!gl.isContextLost()) gl.deleteVertexArray(vao); },
      pick: async ([x, y], revision) => null,
    };
  },
};
const map = document.querySelector('lr-map')!;
const layer = addMapCustomLayer(map, beam, { onStateChange: ({ state, code }) => console.log(state, code) });
map.addEventListener('lr-map-scene-activate', event => {
  if (event.detail.kind === 'custom') select(event.detail.layerId, event.detail.id);
});
layer.remove();
```

- **Geographic transforms.** Positions are `{ lngLat, altitude?, altitudeReference? }` in degrees
  and meters. `resolve()` returns meters above sea level; `terrain` adds the displayed terrain
  height (including exaggeration) from the engine's elevation query, reporting `terrain-pending`
  until its DEM tile loads and `terrain-unavailable` without terrain. `frameFor()` picks a tile
  origin in the world copy nearest the view, `encode()` returns tile-local `[x, y, meters]` for it,
  `fromEnu()` offsets a resolved position by east/north/up meters, and `project()` returns CSS
  pixel `point` and `visible`. Frame services expire when `render()` returns; keep what `pick()`
  needs.
- **Shared camera.** `shader(origin)` returns GLSL ES 3.00 `defines`, `vertexPrelude`,
  `fragmentPrelude` and `uniforms` (projection matrices, tile Mercator coordinates, clipping plane,
  globe transition). Prefix your shaders with them and call `lrProjectPosition(vec3)`. The same code
  draws in Mercator, globe and the transition between them; on a globe forward
  `lrHorizonPosition()` and discard where `lrHorizonOccluded()` returns true. The layer draws in
  the map's 3D pass with its depth buffer and premultiplied alpha blending. `frame` also carries
  CSS `width`/`height`, `pixelRatio`, `time`, `revision` and the map's `reducedMotion`; stop
  animation when it is true.
- **Lifecycle.** `create()` runs for each mount epoch: on first install, after a `mapStyle`
  replacement and after WebGL context restoration. The previous instance is disposed first, so
  allocate GL objects in `create()` or lazily in `render()`. A lost context disposes the instance
  without GL work (`context.gl.isContextLost()` is true) and reports `unavailable` with
  `context-lost`; restoration reinstalls it. `remove()` and disconnecting the map dispose it and
  report the final `removed` state. Never resize the canvas or lose the context yourself.
- **Status.** `handle.status` and `onStateChange` report `loading`, `ready` after a completed frame,
  `unavailable` with `engine` (the optional bridge did not load or the map engine refused the
  layer), `render` (a callback threw; the layer stays retired until the next style replacement),
  `invalid`, `context-lost`, or a code the layer reports through `context.reportState()`, and
  `removed`. `ready` does not assert visible pixels.
- **Picking.** A pointer click calls `pick(point, revision)` with CSS pixels; a hit `{ id,
  position? }` emits `lr-map-scene-activate` with `kind: 'custom'`. `handle.pick(point)` asks
  directly. Results resolve `null` after the view, epoch or layer changed.

Both the modular engine and `engine="maplibre"` support the bridge; it needs `@aceshooting/lyra-map`
installed. `requestRender()` schedules a frame for animation and `setVisible(false)` skips drawing.
The layer descriptor is snapshotted once; `id` and `label` are nonblank strings and `before` names
an existing style layer to render beneath. A malformed descriptor or an element that is not a
connected `lr-map` throws `TypeError`. Custom layers add no text alternative: describe what they show
in the surrounding page or scene list.
