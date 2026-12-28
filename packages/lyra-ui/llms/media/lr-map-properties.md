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
  [Content Security Policy](./lr-map-setup-and-migration.md#content-security-policy) can allow the tile host in `img-src`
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
