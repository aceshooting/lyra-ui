---
'@aceshooting/lyra-ui': patch
---

- `lr-map-anchor`: a listener of `lr-map-anchor-dismiss-request` that sets `open` or `lngLat` abandons the close also when it sets the value back, for example by closing and reopening the anchor.
- `lr-map`: `whenControlsReady()` rejects with `MapReadinessError` when the layers control cannot be loaded or installed; the next update tries again.
- `lr-map`: the legend of a logarithmic choropleth shows the colors of the layer all along the bar, also for a wide range of values.
- `lr-map`: a label with `anchor: undefined` or `offset: undefined` counts as one without that option. The whole layer update failed.
- `lr-map`: with `drawing-sticky`, a `lr-map-draw-cancel` listener that arms another mode or opens another edit keeps it when an edit is cancelled.
- `lr-map`: with `drawing-sticky`, Escape on a focused drawing vertex moves the focus to the map.
- `lr-map`: after a theme change, labels take the colors of the next `dataLayers` also when these are the colors from before the change.
- `lr-map`: an exported image lists the credits in the order of the map, the shortest markup first, unless `attributionOrder` is `'declared'`.
