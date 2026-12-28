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
