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
