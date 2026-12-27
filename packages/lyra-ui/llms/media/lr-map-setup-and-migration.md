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
