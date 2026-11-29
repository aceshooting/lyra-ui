---
"@aceshooting/lyra-ui": minor
---

`lr-map` can play, pause, and seek through a timestamped route. Set `playbackTrack` to observations with a time in milliseconds, longitude, and latitude. The map draws the trail and its current position. `lr-map-playback-progress` reports the current time and point index for synchronizing other content.

`lr-pan-zoom` adds `centerView()`, point-anchored `zoomTo()`, and opt-in `click-to-zoom`. `lr-tab-group` adds `nav-start` and `nav-end` slots for content that shares space with the tab strip.

Set `row-activation` on `lr-table` to show which rows can be opened by pointer or keyboard. Popup rows in `lr-select` follow the control’s size. `LyraVirtualList<T>` carries the item type through its data source, renderer, and key function.

The select, table, tab-group, and pan-zoom changes add 5,397 raw bytes to the packed core bundle. Map playback and its clock add 10,448 raw bytes to the packed MapLibre v6 bundle. The respective ceilings are now 6,012,224 and 2,664,448 bytes.

Route playback and anchored zoom grow the media and viewer bundles. Row activation and select sizing also reach Lyra Gen’s lazy component bundles, and the tab slots add to the layout bundle. The exceeded JavaScript ceilings use measured sizes rounded up to the next 64 bytes.
