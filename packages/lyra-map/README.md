# Lyra Map

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-map.json)](https://codecov.io/gh/aceshooting/lyra-ui)

`@aceshooting/lyra-map` provides a modular renderer derived from MapLibre GL JS. It keeps the
Map, Marker, Popup, control, source, event, and helper APIs available while loading rendering
features as a style needs them. The renderer and its module worker share content-addressed
JavaScript modules.

## Vite setup

Install the package and add its worker plugin to the application build:

```ts
import { defineConfig } from 'vite';
import { lyraMapWorkerPlugin } from '@aceshooting/lyra-map/vite';

export default defineConfig({ plugins: [lyraMapWorkerPlugin()] });
```

Configure one plugin instance in the application build, including when a workspace package
re-exports this setup. Its worker chunk name defaults to `map-worker`; Vite controls the final
hashed filename. Advanced `workerEntry` and `packageName` options retain their documented defaults.
Watch rebuilds start a fresh bridge count; multiple bridges in one build remain an error.

The plugin supports Vite 8 development and production builds. It disables Vite's document-based
module preload helper because the same modules also execute in workers. It excludes this package
from development dependency optimization and uses Vite's worker URL handling during development.

## Other bundlers (esbuild, webpack, Rspack)

Only Vite has a plugin. Any other bundler needs the same two things: build the package's worker
entry (`@aceshooting/lyra-map/worker`) as its own ES-module entry with a predictable filename, and
point the renderer at it with `setWorkerUrl()` before the first map is constructed. The worker's
shared modules are emitted beside it by the bundler.

```ts
import { Map, setWorkerUrl } from '@aceshooting/lyra-map';

// Same directory as the application bundle; use any same-origin URL your build serves.
setWorkerUrl(new URL('map-worker.js', document.baseURI).href);
```

Build the worker entry next to the application entry:

```js
// esbuild.build.mjs
import { build } from 'esbuild';

await build({
  entryPoints: { app: './app.mjs', 'map-worker': '@aceshooting/lyra-map/worker' },
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2022',
  minify: true
});
```

```js
// webpack.config.mjs (webpack 5); the Rspack config is identical (@rspack/core 2)
import { resolve } from 'node:path';

export default {
  mode: 'production',
  target: ['web', 'es2022'],
  entry: { app: './app.mjs', 'map-worker': '@aceshooting/lyra-map/worker' },
  experiments: { outputModule: true },
  output: { path: resolve('dist'), filename: '[name].js', module: true, chunkFormat: 'module' }
};
```

Notes:

- The worker must be emitted as an ES module (`format: 'esm'`, or `output.module` with
  `experiments.outputModule`); the renderer starts it with `{ type: 'module' }`. Do not copy
  `dist/worker.mjs` as a plain asset: its imports would not resolve.
- Use a stable worker filename (`[name].js`, no hash), or write the hashed name into the URL you
  pass to `setWorkerUrl()`. Deploy every chunk the worker imports together with the application
  bundle, and send the worker CSP headers described below.
- webpack and Rspack report "dynamic import" / "dynamic module path" notices for the worker's
  cross-origin fallback; they are expected and do not affect loading. Size-limit warnings follow
  from the renderer size.
- `new URL('./map-worker.js', import.meta.url)` is rewritten by webpack and Rspack into an asset
  reference; build the URL from `document.baseURI` (as above) or a constant instead.

```ts
import { Map } from '@aceshooting/lyra-map';
import { NavigationControl } from '@aceshooting/lyra-map/controls/navigation';
import '@aceshooting/lyra-map/map.css';

const map = new Map({
  container: 'map',
  style: { version: 8, sources: {}, layers: [] }
});
map.addControl(new NavigationControl());
```

Object and URL styles, including `transformStyle` results, automatically prepare their required
features before loading or replacing the active style. Continue using `load` and `style.load`
events to observe completion. A failed feature import leaves the previous style active.

## Imperative feature preparation

Before adding a new source or layer family, prepare its descriptors on the map. The promise waits
for both renderer and worker registration. It also initializes an empty style for maps constructed
with `style: null`.

```ts
const source = { type: 'geojson', data: featureCollection } as const;
const layer = { id: 'points', type: 'circle', source: 'points' } as const;
await map.prepareFeatures({ sources: { points: source }, layers: [layer] });
map.addSource('points', source);
map.addLayer(layer);
```

For an awaited add-only batch, use actual source/layer descriptors:

```ts
await map.addPreparedFeatures({
  sources: { points: source },
  layers: [{ layer, before: 'labels' }]
}, { signal: new AbortController().signal });
```

The shorthand snapshots bounded plain data before preparation, waits for renderer and worker
registration, then calls native synchronous source/layer methods. Source dependencies and `before`
anchors may refer to existing resources or entries in the same batch. Forward anchors are ordered
automatically, and each layer lands between its anchor and the existing layer under that anchor;
missing anchors, cycles, duplicate IDs and existing ID collisions reject. Input order is preserved
where constraints permit. Canvas handles and plain custom-layer `render`, `prerender`,
`onAdd` and `onRemove` callbacks retain identity; other non-data handles/accessors are rejected.
Limits are 64 sources, 256 layers, 1024 code units per ID, 100000 copied nodes, depth 32 and 4194304 UTF-16
code units across string values and keys; batches adding layers cap existing and new layers together at 4096 for ordering.
Source-only batches do not inspect or cap unrelated native layer order. Only a
native-brand-checked AbortSignal in an own data property is accepted for options. This is a descriptor bound, not an engine-network byte limit.

A newer shorthand, any style replacement intent, map removal or the caller signal cancels pending
work. Preparation failure leaves native resources unchanged. Synchronous commit failure attempts
to remove newly added layers and sources in reverse order only while the map/style/intent is still
current. Native worker/network failures after return, callback/event side effects and mutations
made by reentrant newer code are outside rollback; cancellation during commit can leave additions.
This is not an ownership registry or general transaction. Use ordinary native APIs to update/remove.

Prepare again before introducing a different layer/source family, projection, or terrain. Already
prepared mutations and ordinary camera, query, image, and interaction methods stay synchronous.
`prepareFeatures(requirements, { signal })` accepts an AbortSignal. Removal or style replacement
also cancels pending map preparations. Global `prepareStyle(style)` only warms renderer modules;
use the per-map method for worker and empty-style readiness. Before anything else happens, the
call copies only the metadata it uses: each source's `type`, each layer's `id`, `ref` and `type`, the
projection and whether terrain is set. Accessors and values that are not strings reject without
changing the map. A missing entry in `layers` is skipped, and a projection expression may nest 32
levels deep.

Canvas source objects keep their canvas identity. Style snapshots copy plain containers so caller
mutation during loading cannot change the admitted style; accessors, sparse arrays, cycles and
nesting deeper than 256 levels reject. A replacement diff is calculated from
the current style after preparation, including imperative edits made while modules were loading.
A diff that a newer style replaced leaves the recorded style URL and fonts unchanged.

## Compatibility and worker delivery

All upstream runtime exports remain available from the root. Granular control entries include
`attribution`, `navigation`, `geolocate`, `scale`, `fullscreen`, `terrain`, `globe`, and `logo`.
Controls that introduce a new projection or terrain require those features to be prepared first.
The root can be imported during server rendering; map construction requires a browser.

The asynchronous boundary changes `Style.setState()` to return `Promise<boolean>`. The internal
`Style._load()` and `Map._updateDiff()` methods return `Promise<void>`. Published declarations
describe these changes. Native synchronous `Map.addSource()`, `Map.addLayer()`, `Map.setProjection()`
and `Map.setTerrain()` require prior preparation when introducing a new feature family.

The plugin resolves this package's worker entry automatically. `setWorkerUrl()` remains available
for an explicitly managed compatible worker graph. Deploy every transitive hashed worker module
together with its renderer version. A sandboxed iframe with an opaque origin needs CORS access
to the worker entry and its imported modules. Without the plugin or an override, worker creation reports a
configuration error; it does not load a different engine automatically.

`lr-map` in `@aceshooting/lyra-ui` uses this companion by default. Its explicit `engine="maplibre"`
mode uses the separate native `maplibre-gl` peer and retains that engine's full payload.

## Content Security Policy

Merge these directives into the application's policy, by resource:

| Resource | How it loads | Directive |
| --- | --- | --- |
| Renderer modules and feature chunks | dynamic `import()` | `script-src 'self'` |
| Same-origin worker (the Vite plugin's chunk, or a same-origin `setWorkerUrl()`) | `new Worker(url, { type: 'module' })` | `worker-src 'self'` (falls back to `child-src`, then `script-src`) |
| Worker URL on another origin | a `blob:` module that imports it | `worker-src blob:` plus that origin in `script-src` |
| Worker in a sandboxed (opaque-origin) frame | a `data:` module that imports it | `worker-src data:` |
| Style JSON, TileJSON, glyph PBFs, sprite JSON and PNG, style `font-faces` files | `fetch()` on the page | `connect-src` |
| Vector tiles, GeoJSON `data` URLs | `fetch()` inside the worker | `connect-src` |
| Raster and raster-DEM tiles, image sources | `fetch()` | `connect-src` |
| Plain raster tiles with `refreshExpiredTiles: false` | `<img crossorigin>` | `img-src` |
| Video sources | `<video>` | `media-src` |
| Control icons in `map.css` | CSS `data:` SVG images | `img-src data:` |

`refreshExpiredTiles` defaults to `true`. Pass `refreshExpiredTiles: false` to the `Map` constructor
to keep expired tiles and let plain raster tiles load through image elements (`img-src`, CORS still
required). Raster-DEM tiles, custom-protocol tiles and requests whose `transformRequest` result
sets headers other than `Accept` always use `fetch()`. Sprites decode with `createImageBitmap()`;
only a browser without it falls back to an `<img>` from a `blob:` URL (`img-src blob:`). Style
`font-faces` files are registered from fetched bytes, so they need `connect-src`, not `font-src`.

A worker started from a network URL runs under the policy delivered with its own script response,
not the page's. Send the same header on the worker chunk and its imported modules so worker
requests stay restricted. `blob:` and `data:` workers inherit the page's policy.

Minimal policy for one tile host serving the style, tiles, glyphs and sprites, merged into an
application served from its own origin:

```http
Content-Security-Policy: script-src 'self'; worker-src 'self';
  connect-src 'self' https://tiles.example.com; img-src 'self' data:
```

Add the tile host to `img-src` only when raster tiles load with `refreshExpiredTiles: false`.
`setRTLTextPlugin()` is not required for bundled right-to-left shaping; a plugin loaded through it
is imported inside the worker (`.mjs` through `script-src`; other module scripts need
`script-src blob:`, and classic scripts `'unsafe-eval'`). Pages enforcing Trusted Types call
`setTrustedTypesPolicy()` before creating a map.

## Migrating from Lyra Map 1.x to 2.x

Version 2 builds on MapLibre GL JS 6 (6.22 in this release). Maps configured through the `Map` constructor can
continue to use its gesture options, feature queries and custom layers. Integrations that call
the exported gesture handlers or renderer classes directly need the following changes.

- Prefer `map.cooperativeGestures` and `map.touchPitch` for enabling and disabling gestures.
  To construct these handlers directly, pass the canvas container, locale dictionary and gesture
  options to `CooperativeGesturesHandler`. Pass that cooperative gestures handler to
  `TwoFingersTouchPitchHandler`.
- A custom gesture handler can return `{ easeTo: options }` for a camera animation.
  Move other side effects out of the former `HandlerResult.cameraAnimation` callback. Calls
  to `KeyboardHandler.keydown`, `BoxZoomHandler.mouseupWindow`, `ScrollZoomHandler.wheel` and
  `ScrollZoomHandler.renderFrame` can return no result. Check the result and the individual
  fields before reading them.
- Prefer `map.queryRenderedFeatures()` for screen-space queries. Direct calls to
  `Style.queryRenderedFeatures()` now take the projected camera and world coordinate helper
  after the query options. In `Tile.queryRenderedFeatures()`, pass those two arguments in
  place of the transform and omit the former pixel-position matrix.
- Use `map.triggerRepaint()` to request a frame or implement a custom layer's render callback
  to draw into the map. A direct call to `Painter.render()` now takes the style, projected camera,
  world coordinate helper and frame data. Layer compositing uses `layerCompositeFbo` and
  `layerCompositeBackdrop` in place of `layerOpacityFbo`.

## Optional scene markers

`@aceshooting/lyra-map/scene` exports `createSceneBridge(map, host)` and the types `SceneBridge`,
`SceneBridgeHost`, `SceneBridgeNativeMap`, `SceneRenderInput`, `SceneMarker`, and `SceneBridgeStatus`,
plus `createSceneLayer` and its types for [custom 3D layers](#custom-3d-layers).
Import this entry only where scene markers are needed; the default map entry does not load its
bridge or glyph renderer. The bridge owns one native custom layer for geographic circle markers.
It does not provide models, Three rendering, labels, picking, clustering, or whole-scene readiness.

The host supplies a synchronous snapshot and subscription. Keep each accepted packet immutable,
return the same object until replacing it, and notify subscribers after replacement. Host methods
must be own data properties; getters are not accepted. The bridge subscribes before its initial
capture. All host-supplied revision fields are positive safe integers; advance the corresponding revision when
accepted positions, presentation, or allocation changes.

```ts
import { createSceneBridge, type SceneRenderInput } from '@aceshooting/lyra-map/scene';

const lifetime = new AbortController();
const listeners = new Set<() => void>();
let input: SceneRenderInput = {
  acceptedSceneRevision: 1,
  presentationRevision: 1,
  allocation: undefined,
  reducedMotion: false,
  markers: [{
    id: 'place',
    acceptedPositionRevision: 1,
    position: { lngLat: [6.13, 49.61], altitude: 0, altitudeReference: 'sea-level' },
    radiusCss: 6,
    rgba: [0.1, 0.4, 0.8, 1]
  }]
};

const bridge = createSceneBridge(map, {
  signal: lifetime.signal,
  isCurrent: () => !lifetime.signal.aborted,
  captureRenderInput: () => input,
  subscribeRenderInput: changed => {
    listeners.add(changed);
    return () => { listeners.delete(changed); };
  },
  onState: status => { console.log(status.state); },
  onError: code => { console.warn(code); }
});

function replaceInput(next: SceneRenderInput) {
  input = next;
  for (const changed of listeners) changed();
}
```

Publish an `allocation` object with `revision`, positive finite CSS `width` and `height`, positive
finite `pixelRatio`, and nonnegative finite `padding: { top, right, bottom, left }` matching the
current map allocation. The `allocation` field is required even when its value is `undefined`;
nonempty input remains pending until an allocation is available. Publish `reducedMotion` with the
current user preference. Replace packets and nested values instead of mutating a captured packet.

Each marker needs a unique nonblank `id`, `acceptedPositionRevision`, geographic `position`, positive
finite `radiusCss`, and an RGBA tuple whose four values lie between zero and one. Supply straight RGB;
the alpha value must already include authored opacity. The renderer applies edge coverage and
premultiplication. Resolve presentation defaults and theme colors before publishing the packet.
There are at most 2000 markers per packet. Altitude is meters; omitted altitude and reference mean
zero above sea level. With `altitudeReference: 'terrain'`, the bridge waits for current displayed
terrain height and adds the authored altitude once. Pending or unavailable terrain never substitutes
a sea-level marker. Terrain must be configured on the native map; the bridge does not add a DEM source.

`requestFrame()` requests a repaint, and `setVisible(false)` pauses the owned layer. Call
`invalidateStyle()` before `map.setStyle(...)`; the bridge waits for `style.load` before reinstalling.
A restored WebGL context waits for a pending `style.load` too. Call the idempotent `dispose()` before `map.remove()`. Aborting the host signal also disposes the
bridge. The subscription must return a function that removes its listener.

Status reports contain `state` (`pending`, `installed`, `empty`, or `unavailable`),
`acceptedSceneRevision`, `presentationRevision`, `allocationRevision` (possibly `undefined`), and
`markerInstallationRevision`. Optional status codes and `onError` use `engine`, `limit`, `render`,
or `context-lost`. `installed` describes accepted marker-layer installation; it does not establish
that terrain has resolved, a marker passed native depth/horizon tests, or pixels are visible.

The current bridge uses the full terrain GL state profile. No reduced UBO profile is enabled.
Package build, export, graph, and declaration checks establish the optional entry boundary; they do
not establish native terrain pixels, cross-browser rendering, or application-adapter behavior.

## Custom 3D layers

`createSceneLayer(map, layer, host)`, also from `@aceshooting/lyra-map/scene`, installs one trusted
WebGL2 layer through the engine's native custom-layer support. It never creates a second renderer
or context, and the default map entry does not load it.

```ts
import { createSceneLayer, type MapCustom3dLayer } from '@aceshooting/lyra-map/scene';

const cone: MapCustom3dLayer = {
  id: 'coverage', label: 'Coverage cone',
  create(context) {
    // Allocate programs and buffers on context.gl; return a fresh instance for this epoch.
    return {
      render(frame) {
        const resolved = frame.geographic.resolve({ lngLat: [6.13, 49.61], altitude: 500 });
        if (resolved.status !== 'resolved') return;
        const origin = context.geographic.frameFor(resolved);
        const shader = frame.geographic.shader(origin);   // prelude + projection uniforms
        const vertex = frame.geographic.encode(resolved, origin); // tile-local xy, meter z
        // Compile shader.vertexPrelude/fragmentPrelude with your body, upload shader.uniforms, draw.
      },
      dispose() { /* Delete owned GL objects unless context.gl.isContextLost(). */ },
      pick: async ([x, y]) => null
    };
  }
};
const lifetime = new AbortController();
const layer = createSceneLayer(map, cone, { signal: lifetime.signal, onState: state => console.log(state) });
```

The shader prelude defines `lrProjectPosition(vec3)` for tile-local xy and meter z, plus
`lrHorizonPosition`/`lrHorizonOccluded` for globe horizon discards. It is valid in Mercator, globe
and their transition. Positions are degrees with meter altitude: `sea-level` is absolute, and
`terrain` adds the authored altitude to the displayed terrain height from the engine's elevation
query (including exaggeration). A missing DEM tile resolves `terrain-pending`; without terrain the
result is `terrain-unavailable`. Frame services expire when the callback returns.

Each mount epoch (first install, style replacement, context restoration) calls `create()` again and
disposes the previous instance. Call `invalidateStyle()` before `map.setStyle(...)`; the next
`style.load` (or `styleReady()`) reinstalls. A lost WebGL context disposes the instance without GL
work and reports `unavailable` with `context-lost`; restoration remounts. States are `loading`,
`ready` after the first completed draw, and `unavailable` with `invalid`, `engine`, `render`,
`context-lost`, or a layer-reported `terrain`/`resource` code. Once a layer reports its own state,
that report stands until the layer reports `ready`. A failed installation is reported once and is
retried only by the next style, context restoration or explicit call, never on every frame. An
invalid `setInteraction()` value leaves the last accepted hover and selection in place; a blank or
omitted id clears it. A collapsed canvas skips frames without retiring
the instance. `pick(point)` asks the current instance and resolves `null` while hidden or for a
stale view, epoch or native removal. `dispose()` is idempotent and removes the
native layer. Native rendering resets cached GL state after each custom-layer callback.

## Opt-in PMTiles protocol

`@aceshooting/lyra-map/pmtiles` provides a peer-free helper for registering a `pmtiles://` protocol
adapter on top of MapLibre's `addProtocol()` / `removeProtocol()` hooks. It stays out of the
default map entry and bundles no PMTiles reader: supply your own archive loader (for example,
wrapping `PMTiles` from the `pmtiles` package or a custom range reader).

```ts
import { addProtocol, removeProtocol } from '@aceshooting/lyra-map';
import { registerPmtilesProtocol } from '@aceshooting/lyra-map/pmtiles';
import { PMTiles } from 'pmtiles';

const archives = new Map<string, PMTiles>();
const registration = registerPmtilesProtocol(
  { addProtocol, removeProtocol },
  {
    allowedOrigins: ['https://tiles.example.com'],
    getArchive(archiveUrl) {
      let archive = archives.get(archiveUrl);
      if (!archive) {
        archive = new PMTiles(archiveUrl);
        archives.set(archiveUrl, archive);
      }
      return archive;
    }
  }
);

// Later, cancel in-flight reads and remove the registered protocol:
registration.dispose();
```

Exports:

- `parsePmtilesUrl(url, options)` parses and validates archive (`pmtiles://<archive>`) and tile
  (`pmtiles://<archive>/{z}/{x}/{y}`) URLs. It permits only `http:` / `https:` archive URLs without
  credentials or fragments, enforces `0 <= z <= 30` and `0 <= x, y < 2^z`, and defaults to
  same-origin admission against `baseUrl` (the owner document's `baseURI` when omitted). Pass
  `allowedOrigins` for explicit cross-origin tile hosts, or `allowCrossOrigin: true` to permit any
  valid `http:` / `https:` origin.
- `createPmtilesProtocolHandler(options)` builds a MapLibre-compatible handler that enforces URL
  validation, cooperative and raced `AbortSignal` cancellation, and response byte caps
  (`maxTileBytes` defaults to 16 MiB; `maxTileJsonBytes` defaults to 1 MiB).
- `registerPmtilesProtocol(target, options)` registers the handler on `{ addProtocol, removeProtocol }`
  (or the `@aceshooting/lyra-map` module namespace) and returns an idempotent `{ protocol, handler, dispose }`
  handle that also tears down when `options.signal` aborts.
- `PmtilesProtocolError` exposes machine-readable `.code` values (`invalid-options`, `invalid-url`,
  `disallowed-origin`, `invalid-tile`, `invalid-archive`, `byte-limit`, `invalid-response`).

## Testing without WebGL

Import `@aceshooting/lyra-map/testing` in Node or jsdom. Use `FakeMap`, `FakeMarker`,
`FakePopup` and `FakeControl` as constructor replacements in a module mock, or create one map
per test with `createFakeMap(options)`. TypeScript callers can use
`createFakeLyraMapHost<LyraMapOverlayGroup>({ document })` with the group type from
`@aceshooting/lyra-ui/components/lr-map.js` to read back their typed sources, layers, images and style overrides. Pass a DOM container or `document` for real canvas,
marker, popup and control elements. With no document the map's state, camera and events still work.

```js
import { createFakeMap, FakeMarker } from '@aceshooting/lyra-map/testing';

const map = createFakeMap({ center: [4, 52], zoom: 8 });
map.addSource('sites', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
map.addLayer({ id: 'sites', type: 'circle', source: 'sites' });
new FakeMarker().setLngLat([4, 52]).addTo(map);
map.flyTo({ center: [5, 53], zoom: 10 });
const { style, camera } = map.describe(); // detached state and ordered camera calls
map.remove();
```

Source `setData`, ordered layers, filters, paint and layout properties update the style snapshot.
Use plain serializable data for recorded style and camera arguments. `map.on()` returns an
unsubscribe handle. Use `off()`, `once()` or `fire(type, data)` to control event delivery. A
layer-scoped event matches the supplied feature's `layer.id`. Assign fixture features to
`map.features` for hit queries and seed `loadImage(url)` with `addImage(url, data)`. Projection
is an identity mapping between longitude/latitude and x/y. Camera calls update state
synchronously. Prepared batches use the renderer's layer order and reject unknown anchors and cycles.
Rendering, animations, requests and automatic camera events are outside the fixture.

`createFakeLyraMapHost({ document, map })` returns a div in the supplied document. Without a DOM
it returns a Node EventTarget. Both expose `map`, ready promises, `drawMode`, drawing preferences,
`editDrawing(snapshot)`, `completeDrawing()`, `cancelDrawing()` and `anchorLngLat`.
Dispatch `lr-map-draw-complete` with a fixture snapshot to model a user's completed gesture.
Programmatic edits replay the supplied completed snapshot, including its supplied metrics.
`closeAnchor()` emits cancelable `lr-map-anchor-close-request` before clearing the coordinate,
then `lr-map-anchor-close` on acceptance. Each host owns its own state.

The host also models the keyed overlay-group contract. `setOverlayGroup(key, group, { order })`
and `removeOverlayGroup(key)` mirror the real return values. Reading `overlays`, `images` and
`styleOverrides` returns what the map would render: the value you assigned, then each group's
entries in ascending `order` and then first-set sequence, as a frozen value that stays identical
until something changes. Assigning those properties sets the value the groups merge into. The fake
does not check id uniqueness or admit entries.

## Right-to-left labels

The pinned renderer includes Arabic shaping and bidirectional text layout. Mixed Arabic, Latin
and numeric labels do not require `setRTLTextPlugin()` or an external CDN script. Supply fonts
covering the label characters through the style's glyph/font configuration. The browser fixture
uses a local font and a mixed-direction label; visual shaping/font coverage still need inspection
on the supported browsers.

## Source and licensing

This package is generated from pinned `maplibre-gl` source using reviewed transformations. The
build verifies the source-tree and license hashes before modifying feature registries and worker
ordering. Generated modules live under owned distribution paths; no upstream source tree is
committed. `UPSTREAM.json`, the generated provenance manifest, `LICENSE`, and
`THIRD_PARTY_NOTICES.md` identify the source, modifications, and included licenses. MapLibre and
its contributors do not endorse this derivative.
