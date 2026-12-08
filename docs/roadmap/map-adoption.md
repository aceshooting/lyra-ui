# Map adoption (`lr-map`, `@aceshooting/lyra-map` 2.x)

Status: `@aceshooting/lyra-map` 2.1.x ships the modular MapLibre GL JS 6.20 renderer,
`@aceshooting/lyra-map/scene` custom 3D layer support, and `@aceshooting/lyra-map/testing`, in
addition to the camera, overlays, composition, ordering, controls, labels and lazy construction
APIs from 1.x. Installed-package font and label rendering, selected application prototypes, visual
review and release request acceptance are complete within the archived scope; complete consumer
application migration and non-Vite bundler worker guides remain open.

The completed camera, overlay, raw-engine, documentation and release-gate checklists (30.0.0 to
30.2.0) are [archived](../archive/roadmap/map-adoption.md). Caller responsibilities remain
explicit: direction-aware custom legend layout and, for direct engine scene transactions, the
documented bounded presentation repaint. These must be carried into the later application migration.

## Application migration (after the 30.0.0 release)

Maintained applications that build on the raw engine move to `lr-map` once the archived items ship,
deleting their engine workarounds (style-reload re-adding, z-order tables, dummy feature
preparation, hand-clamped popups, selector-based control relabelling, SVG rasterization, startup
timers and engine CSS overrides):

- [ ] Main site application and its shared map package.
- [ ] World site application.
- [ ] Regional site application (a separate fork of the main site's map package; re-sync first).
- [ ] Applications already on `lr-map` drop the workarounds listed in the archived checklists.
- [ ] Publish concise non-Vite bundler worker setup guides (webpack, esbuild, Rspack) alongside
  the Vite plugin guide.

## Exit

Every item has JSDoc, three-engine tests, a story and `llms/media.md` coverage; maintained
applications drop the corresponding workarounds in the consumer rollout after the release.
