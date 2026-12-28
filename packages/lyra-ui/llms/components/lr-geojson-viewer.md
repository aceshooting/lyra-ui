<!-- GENERATED from llms/viewers/lr-geojson-viewer.md -->

# `lr-geojson-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-geojson-viewer.js';` (stable alias, registers tag)
- **Class** `LyraGeoJsonViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/geojson-view/geojson-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `maplibre-gl` — see `llms/peers.md`
- **Themeable via** 7 parts, 1 custom property — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-geojson-viewer-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-geojson-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Document-registry bridge that fetches, validates, and renders a GeoJSON file through `<lr-map>`'s
`dataLayers`. The canonical class is `LyraGeoJsonViewer`, with `LyraGeoJsonViewerEventMap`.
The old `lr-geojson-view` tag and `LyraGeojsonViewEventMap` type were removed in 23.0.0, and the
`LyraGeojsonView` subclass in 32.0.0; import `LyraGeoJsonViewer` instead.
The document registry renders `lr-geojson-viewer` for `application/geo+json` and `.geojson` filenames.

Responses are limited to 4 MiB (4,194,304 bytes) before `JSON.parse`. The parsed JSON must be a
`Feature`/`FeatureCollection`/bare geometry (one of `Point`,
`LineString`, `Polygon`, `MultiPoint`, `MultiLineString`, `MultiPolygon`, `GeometryCollection`);
anything else renders the localized `geojsonViewInvalid` error. On success, it walks every
value and object key first, rejecting more than 50,000 graph units, nesting beyond 64 levels, more
than 2 Mi UTF-16 units of aggregate keys/string values, or more than 4,194,304 UTF-16 units of
formatted metadata. A size preflight rejects oversized pretty metadata before full serialization
or peer handoff. It then walks every coordinate under a separate
10,000-position ceiling to compute a bounding box, seeds `center`/`zoom` from it as a placeholder, and
frames the data with `<lr-map>.fitBounds()` (size-aware, padded, antimeridian-safe, no animation) once
the map exists, then hands the parsed value to
`<lr-map>` as a single `dataLayers` entry (`sourceId: 'lr-geojson'`). The nested map explicitly uses
`engine="maplibre"`, preserving this viewer's native `maplibre-gl` peer contract independently of
`lr-map`'s modular default. There is no viewer engine-selection property. Every `lr-map-*` event
the nested map raises stays inside the viewer, so none reaches a host listener as the viewer's own;
the viewer reports its own outcome through `lr-load`, `lr-render-error` and
`lr-viewer-diagnostic`. When the optional
`maplibre-gl` peer isn't installed, it falls back to a status line plus a `<lr-json-viewer
expand-depth="2">` of the raw value instead of the map. The JSON-viewer fallback is registered
lazily only when the map peer is unavailable. Loaded documents survive disconnect/reconnect while
`src` is unchanged, and a map rebuilt after a genuine reconnect is framed to the data again (a
same-task move keeps the reader's camera); changing `src` reloads the document. Replacing `src` or
`data` retires a pending `anchor` retry aimed at the previous document.

**Large spatial datasets:** `src` remains a bounded GeoJSON document preview; it accepts neither a
tile manifest nor a catalog provider. For a million-record spatial source, keep records, indexing,
global counts and identity lookup in a host-owned service and compose a separate
[`lr-map`](./lr-map.md) with a tiled vector style through `mapStyle`. Query style-owned rendered
features through that map's public `map` getter, then fetch a bounded selected-feature overlay or a
deliberately sized GeoJSON preview document. Keep the full source total and preview scope visible
in the host interface. The preview's feature count describes only the admitted file, and its
metadata search does not traverse the full spatial service. This composition preserves all file,
geometry and text guards above.

The root owns the named `region` landmark while loading, in fallback/error/idle states, and while a
lazy map initializes. As soon as the map constructs its canvas (before its style loads and before
`lr-map-load`), landmark ownership transfers to that canvas so there is exactly one named region; a
same-task DOM move keeps the existing canvas as the owner. Serialized metadata is locally inline-scrollable, preventing long
unbroken values from widening a 320px allocation.

**Plain data:** `data: unknown = null` (property only) accepts an already-parsed GeoJSON
`FeatureCollection`, `Feature` or bare geometry. It is admitted exactly like a fetched document:
the same shape validation and the same graph-unit, nesting, text, serialized-size and 10,000-position
ceilings, with the localized `geojsonViewInvalid` or `documentPreviewResourceTooLarge` message and
`lr-render-error` on failure. The value must be JSON-compatible plain data: `undefined`, functions,
non-finite numbers, cycles, an object reused at two places in the graph, and built-ins whose
contents live in internal slots (`Date`, `Map`, `Set`, typed arrays, `RegExp` and similar) are
rejected as invalid. The `data` getter returns a
deeply frozen snapshot.
The viewer synchronously snapshots each own data property once at assignment (rejecting own getters without invoking them), never calls `toJSON()`, and never mutates the host object; reassign a new object to change
the view. Whenever `data` is non-null it takes precedence over `src`, which
is not fetched (an in-flight load is superseded); `null` restores `src` and synchronously
supersedes a pending host-data admission. Supplied data survives
disconnect/reconnect.

**Properties:** `src: string = ''` — URL to fetch and parse; ignored while `data` is set.
`data: unknown = null` — already-parsed GeoJSON, described above. `name: string = ''` — accessible label,
used as `<lr-map>`'s `label` and the root's `aria-label` (falling back to the localized
`geojsonViewLabel` when unset; a whitespace-only `name` counts as unset). A nonempty host
`aria-label` takes precedence over `name`: it names the map, and while the map does not own the
landmark the host itself takes the `region` role through `ElementInternals` instead of a second
named shadow region.
`maxHeight: string = ''` (attribute `max-height`) is a CSS length that caps `[part="base"]` —
covering the loaded map, the serialized metadata, and the missing-peer fallback alike — by writing
`--lr-geojson-viewer-max-height` inline on it; invalid CSS `max-height` values, declaration breaks,
and `url()` are ignored. The shared
text-viewer contract adds `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`), plus `search()`, `searchNext()`, `searchPrevious()`,
`clearSearch()`, and `scrollToAnchor()` for the ordinary-DOM serialized feature metadata and status
text, independent of whether the optional map peer is available. Fragment resolution is an exact
DOM `id` lookup, but the generated metadata, status, and map output define no fragment ids, so a
fragment jump reports `found: false`. Use a text-quote anchor for serialized metadata.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-viewer-diagnostic` reports `geojson-map-unavailable` with `fatal: false` when the JSON preview replaces the map.
- `lr-render-error` — `detail: { error }` — fetch, parse, or shape-validation failure. A missing
  optional MapLibre peer is recoverable: it keeps the serialized metadata fallback visible and fires
  only `lr-viewer-diagnostic`.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever serialized-metadata search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
readonly TextSelectRect[] }`) — fired after a selection ends inside the serialized metadata.

`lr-highlight-activate` is not part of this registry bridge's event contract: serialized-metadata
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base` (the root container with explicit `aria-busy="true"|"false"`), `status` (the
ordinary feature-count line, shown only in the `<lr-map>` path; a successful transition uses the
shared document-level polite sink), `metadata` (selectable/searchable serialized GeoJSON `<pre>`,
rendered in both map and fallback paths), `missing-library` (the missing-`maplibre-gl` callout shown
alongside the `lr-json-viewer` fallback; its transition uses the shared document-level assertive
sink), `error` (ordinary visible error text; later transitions use the same assertive sink),
`spinner` (a decorative skeleton plus an ordinary visually-hidden localized label; later loading
transitions use the shared document-level polite sink), and `anchor-live-region` (an aria-hidden,
non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree). No active live semantics are rendered in the viewer's shadow tree.

Those states carry the same visual tones the rest of this family uses rather than plain inherited
body text: `error` is `--lr-color-danger` (matching `lr-docx-viewer`/`lr-email-viewer`/
`lr-html-viewer`), `missing-library` is `--lr-color-warning` -- a missing optional peer is a degraded
but working state, since the `lr-json-viewer` fallback below it still renders the data, not a failure
-- and `status` is the quiet `--lr-color-text-quiet` metadata tone.

**Themeable custom properties:** `--lr-geojson-viewer-max-height` (default `none`) — maximum block
size of `[part="base"]`, matching every other viewer in this family. It is also settable via the
`maxHeight` property, which writes this token inline on `[part="base"]`.

The canonical tag is registered by importing `components/lr-geojson-viewer.js`. The former
`lr-geojson-view` tag-shaped, per-directory and class routes were removed in 23.0.0. Applications using them to register the viewer must use the canonical tag-shaped route.
Remote resources are capped at 4 MiB (4,194,304 bytes) before JSON parsing; exceeding that bound
surfaces the localized `documentPreviewResourceTooLarge` message instead of the map. Lyra supports
native MapLibre v5 and v6; consumers must import its CSS and configure that peer before connecting
the viewer. Installing only `@aceshooting/lyra-map` does not satisfy this viewer's native peer contract.
MapLibre v5's standard build includes its worker, while v6 is ESM-only, requires WebGL2, and needs
its module-worker URL configured for the bundler before this viewer constructs the nested map. See
`llms/components/lr-map.md` for the Vite v6 example and the other bundler variants.
