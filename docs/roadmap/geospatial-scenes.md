# Geospatial scenes and synchronized playback

Status: core geospatial scene primitives (typed globe and terrain configuration, altitude-aware
paths/arcs and georeferenced models, shared simulation clock and irregular time binding, custom 3D
layer integration through `addMapCustomLayer`, and camera tours, object tracking and saved
viewpoints) have shipped across `lyra-ui` 30.x–35.x, `@aceshooting/lyra-map`, and
`@aceshooting/lyra-3d`. Only the reusable showcase below remains open.

Related plans: [map adoption](map-adoption.md) and [WebGL 3D views](lyra-3d.md).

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
