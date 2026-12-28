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
