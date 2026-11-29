---
"@aceshooting/lyra-ui": minor
---

Map playback preserves the full trail for tracks of up to 16,384 observations. Set `playbackPaint` to style the trail and moving head. Use `playbackFollowDuration` and `playbackFollowZoom` to control the follow camera. Read `playbackPlaying` for its current state and listen for `lr-map-playback-ended` when it reaches the final observation.

Use `playbackFollowMinZoom` to zoom in on the route while preserving a closer view. For routes with multiple observations at the same instant, pass `{ allowEqualTimestamps: true }` to `setPlaybackTrack()`. The trail keeps the vertices in input order, and seeking to that instant selects the last observation in the group.

Line data layers accept `opacityField` to look up opacity independently of the feature field used for color.

The installed MapLibre 6 bundle measures 2,667,200 uncompressed bytes with the new playback and line rendering options.
