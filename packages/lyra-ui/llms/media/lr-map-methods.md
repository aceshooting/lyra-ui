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
