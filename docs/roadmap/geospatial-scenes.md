# Geospatial scenes and synchronized playback

Status: core geospatial scene primitives (typed globe and terrain configuration, altitude-aware
paths/arcs, shared simulation clock and irregular time binding, custom 3D
layer integration through `addMapCustomLayer`, and camera tours, object tracking and saved
viewpoints) have shipped across `lyra-ui` 30.x–35.x, `@aceshooting/lyra-map`, and
`@aceshooting/lyra-3d`. Drawing georeferenced models remains open.

Related plans: [map adoption](map-adoption.md) and [WebGL 3D views](lyra-3d.md).

## P1

- [ ] **Draw georeferenced 3D models on the map.** `lr-map.scene` already admits `kind: 'model'`
  objects, but reports them with the `model` code and draws nothing. The groundwork is in
  `packages/lyra-3d/src` with its own tests and is not reachable from any package entry yet:
  - `map/admission.ts`, `map/types.ts`: admitted scene models;
  - `map/model-placement.ts`, `map/camera-lighting.ts`: geographic placement, camera and lights;
  - `map/model-geometry-channels.ts`, `map/model-material-adapter.ts`: map-ready geometry and materials;
  - `map/owned-gl-context.ts`, `map/owned-gl-policy.ts`, `map/borrowed-renderer.ts` and
    `map/resource-ledger.ts` support rendering inside the
    map's WebGL context without disturbing its state, within a resource budget;
  - `model/model-asset.ts`: a shared, leased model asset.

  `packages/lyra-map/src/scene` also holds three tested helpers that nothing calls yet:
  `interpolateGeographic` (`geographic.mjs`), `createSceneCompletionDiagnostics` (`completion.mjs`) and
  `mapSceneAnchorPixel` (`completion-observation.mjs`). Use them in this work or delete them with it.

  Run `node packages/lyra-3d/scripts/map-gpu-test.mjs` to check the map and renderer boundary
  in Chromium. Set `LYRA_3D_GPU` to `vulkan` or `egl` to require a hardware renderer. The check
  constructs and retires a borrowed Three renderer and separately draws a triangle using
  the guarded model context. It checks pixels, host state and resource cleanup across
  context loss and restoration. The hardware path passed on NVIDIA Vulkan.

  Next, implement a `lyra-3d` map entry, load it on demand through `addMapCustomLayer` and
  qualify actual georeferenced models, projection changes and fallback behavior on hardware.

## P2

- [x] **Network monitoring.** Open **Map → Network Monitoring Showcase** in Storybook.
  The [example](../../packages/lyra-ui/.storybook/map/monitoring.ts) synchronizes moving relays,
  links, environmental overlays, availability history and station details with a playback slider.
  Switch to Arabic to check the right-to-left layout, or try the loading, empty and failure states.
  The [synthetic observations](../../packages/lyra-ui/test/network-monitoring-fixture.ts) stay
  outside the component. [Browser tests](../../packages/lyra-ui/src/components/media/map/map-network-showcase.test.ts)
  cover keyboard use, themes, narrow layouts, reduced motion and text alternatives without WebGL2.

## Boundaries and qualification

Orbital propagation, line-of-sight calculations, optical-link physics and environmental simulation
remain application logic or separately scoped optional extensions. Rendering a beam or coverage
cone does not imply that the library computes its physical validity.

Each increment needs a reviewed contract, granular imports, documentation and stories, three-engine
behavioral coverage, keyboard and text alternatives, localization and RTL, reduced-motion behavior,
and bounded lifecycle/resource handling. Measure representative scene sizes, interaction latency,
delivery cost and real-GPU performance before making scale claims. Preserve useful fallbacks when
WebGL, terrain data or an optional engine is unavailable.
