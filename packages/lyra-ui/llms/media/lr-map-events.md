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
