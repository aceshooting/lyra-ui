---
"@aceshooting/lyra-3d": major
"@aceshooting/lyra-ui": major
---

3D wheel zooming now zooms toward the pointer on the target plane by default instead of the viewport center.

- `@aceshooting/lyra-3d/core`: added `zoomAt(camera, factor, point, viewport, constrain?)` and `Lyra3dZoomAnchor` (`'pointer' | 'center'`). `createLyra3dViewport` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`, compensating for CSS transforms on ancestors and respecting built-in and `constrain` distance limits without sideways drift. Pass `zoomAnchor: 'center'` in `Lyra3dViewportOptions` to restore center-anchored wheel zoom.
- `@aceshooting/lyra-3d/graph-gl2`: `createGraphGl2Engine` / `createEngine` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`. Pass `zoomAnchor: 'center'` in `GraphGl2EngineOptions` to restore center-anchored wheel zoom.
- `@aceshooting/lyra-ui` (`lr-graph`): focused wheel zoom in 3D views now zooms toward the pointer identically in both the built-in Canvas and WebGL renderers while respecting `minZoom`/`maxZoom` limits without sideways drift. Keyboard `+`/`-`, toolbar zoom buttons, programmatic camera methods, and wheel focus-ownership rules remain unchanged.
