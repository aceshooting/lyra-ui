---
"@aceshooting/lyra-ui": minor
---

Map playback preserves the full trail for tracks of up to 16,384 observations. Set `playbackPaint` to style the trail and moving head. Use `playbackFollowDuration` and `playbackFollowZoom` to control the follow camera. Read `playbackPlaying` for its current state and listen for `lr-map-playback-ended` when it reaches the final observation.

Line data layers accept `opacityField` to look up opacity independently of the feature field used for color.

The installed MapLibre 6 bundle grows by 2,144 uncompressed bytes to 2,666,688 bytes for playback and line rendering.
