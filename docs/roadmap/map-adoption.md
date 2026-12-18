# Map adoption (`lr-map`, `@aceshooting/lyra-map` 2.x)

The current `@aceshooting/lyra-map` source includes the modular MapLibre GL JS 6.22 renderer,
`@aceshooting/lyra-map/scene` custom 3D layer support, and `@aceshooting/lyra-map/testing`, in
addition to the camera, overlays, composition, ordering, controls, labels and lazy construction
APIs from 1.x. The archived release checks cover installed-package font and label rendering,
representative map configurations and visual review.

The completed camera, overlay, raw-engine, documentation and release-gate checklists (30.0.0 to
30.2.0) are [archived](../archive/roadmap/map-adoption.md). Caller responsibilities remain
explicit: direction-aware custom legend layout and, for direct engine scene transactions, the
documented bounded presentation repaint.

## Moving from the raw engine to `lr-map`

Use the [archived integration checklist](../archive/roadmap/map-adoption.md#raw-engine-applications)
to identify which workarounds `lr-map` replaces. Compare your existing style reload, layer ordering,
feature preparation, popup positioning, control labels, image rendering and startup code with the
public component APIs. Find API details and examples in [the media reference](../../packages/lyra-ui/llms/media.md).
