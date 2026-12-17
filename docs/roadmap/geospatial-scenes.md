# Geospatial scenes and synchronized playback

Status: core geospatial scene primitives (typed globe and terrain configuration, altitude-aware
paths/arcs, shared simulation clock and irregular time binding, custom 3D
layer integration through `addMapCustomLayer`, and camera tours, object tracking and saved
viewpoints) have shipped across `lyra-ui` 30.x–35.x, `@aceshooting/lyra-map`, and
`@aceshooting/lyra-3d`. Drawing georeferenced models and the reusable showcase remain open.

Related plans: [map adoption](map-adoption.md) and [WebGL 3D views](lyra-3d.md).

## P1

- [ ] **Draw georeferenced 3D models on the map.** `lr-map.scene` already admits `kind: 'model'`
  objects, but reports them with the `model` code and draws nothing. The groundwork is in
  `packages/lyra-3d/src` with its own tests and is not reachable from any package entry yet:
  - `map/admission.ts`, `map/types.ts`: admitted scene models;
  - `map/model-placement.ts`, `map/camera-lighting.ts`: geographic placement, camera and lights;
  - `map/model-geometry-channels.ts`, `map/model-material-adapter.ts`: map-ready geometry and materials;
  - `map/owned-gl-context.ts`, `map/borrowed-renderer.ts`, `map/resource-ledger.ts`: rendering inside the
    map's WebGL context without disturbing its state, within a resource budget;
  - `model/model-asset.ts`: a shared, leased model asset.

  `packages/lyra-map/src/scene` also holds three tested helpers that nothing calls yet:
  `interpolateGeographic` (`geographic.mjs`), `createSceneCompletionDiagnostics` (`completion.mjs`) and
  `mapSceneAnchorPixel` (`completion-observation.mjs`). Use them in this work or delete them with it.

  Next: add a `lyra-3d` map entry over these modules, load it on demand from `lr-map` through
  `addMapCustomLayer`, and qualify it on a real GPU. Split `map/owned-gl-context.ts` as part of that work.

## P2

- [ ] **A generic network-monitoring showcase.** Build a reusable example with synthetic stations,
  moving objects, links, environmental overlays, availability history and detail panels. Show
  synchronized playback, responsive layout, themes, localization, keyboard operation and loading,
  empty and failure states. Keep example data and domain-specific calculations outside core UI.

## Boundaries and qualification

Orbital propagation, line-of-sight calculations, optical-link physics and environmental simulation
remain application logic or separately scoped optional extensions. Rendering a beam or coverage
cone does not imply that the library computes its physical validity.

Each increment needs a reviewed contract, granular imports, documentation and stories, three-engine
behavioral coverage, keyboard and text alternatives, localization and RTL, reduced-motion behavior,
and bounded lifecycle/resource handling. Measure representative scene sizes, interaction latency,
delivery cost and real-GPU performance before making scale claims. Preserve useful fallbacks when
WebGL, terrain data or an optional engine is unavailable.
