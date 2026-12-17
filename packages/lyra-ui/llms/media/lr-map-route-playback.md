### Route playback

Assign a timestamped GPS point list to `.playbackTrack` to show a route head and the trail so far.

Set `playback-controls` (`playbackControls`, default false) for a transport row below the map
canvas. The map's configured block size includes the row. It shares the map's playback clock and
provides play/pause, elapsed-time scrubbing,
rate selection and camera follow. Its controls are disabled when the track has no positive
time span. The scrubber displays time relative to the first point. `seekTrack()` and playback
event payloads continue to use absolute track timestamps.

Programmatic playback, rate and follow changes are reflected in the controls. Seek while playing
to continue from the new position. A natural end leaves the scrubber at the final point, and the
next Play starts again from the first point. Keep using `lr-map-playback-progress` and
`lr-map-playback-ended` for application content such as photos.

`LyraMapTrackPoint { readonly time: number; readonly longitude: number; readonly latitude: number }`
uses epoch or elapsed milliseconds and WGS84 degrees. Supply up to 16,384 observations in
strictly increasing time order. Assignment snapshots the points, stops playback and starts at
the first observation. Invalid coordinates, nonfinite or duplicate times, out-of-order points,
and oversized or empty lists clear the route. A single observation displays a stationary head.
The trail preserves every reached observation, including when a fast playback tick spans several
points. An application with a longer track can replay separate segments.

Use `map.setPlaybackTrack(points, { allowEqualTimestamps: true })` to retain observations with
equal timestamps in their original order. Times must still be nondecreasing and other validation
is the same as for property assignment. At a tied timestamp, the trail includes every reached
observation and the head and progress index identify the last observation at that time. A track
whose timestamps are all equal displays its trail and stays paused.
The method accepts `LyraMapPlaybackTrackOptions { readonly allowEqualTimestamps?: boolean | undefined }`.

`playTrack(): boolean` starts or resumes a connected multi-point track and restarts a completed
one; it returns `false` in a document without a window, which has no frames to play on. `pauseTrack(): void` holds the current time. `seekTrack(time: number): boolean` clamps a finite
timestamp to the ends and preserves a running clock until the last sample. Read the boolean
`playbackPlaying` to synchronize a play/pause control. Set `playbackSpeed` (`playback-speed`,
default 1, range 1/16–64) to change the rate. The head follows a linear interpolation of latitude
and the shortest longitude interval. With reduced motion it steps between recorded observations.
Set `playbackFollow` (`playback-follow`, default false) to center the camera on the head. The default
`playbackFollowDuration` (`playback-follow-duration`) is 0 for immediate camera updates. Set it to
a duration up to 1,000 milliseconds to ease toward each new head position. Reduced motion keeps
camera updates immediate. Set `playbackFollowZoom` (`playback-follow-zoom`) to follow at a fixed
zoom within the configured map zoom range. Set `playbackFollowMinZoom` (`playback-follow-min-zoom`)
to raise the zoom when it is below a floor and preserve closer views. The fixed zoom takes precedence
when both are set. Leave both unset to preserve the current zoom.
A genuine disconnect stops the clock. Reconnecting displays the first observation and stays paused.

Set `.playbackPaint` with a `LyraMapPlaybackPaint` object to repaint the current route in place.

`LyraMapPlaybackPaint { readonly trailColor?: string | undefined; readonly trailWidth?: number | undefined; readonly trailOpacity?: number | undefined; readonly headColor?: string | undefined; readonly headRadius?: number | undefined; readonly headStrokeColor?: string | undefined; readonly headStrokeWidth?: number | undefined }`

`trailColor` and `headColor` default to `var(--lr-color-brand)`. `headStrokeColor` defaults to
`var(--lr-color-surface)`. All three accept CSS colors and token references. Widths and radius
use CSS pixels in `[0, 200]`, with defaults of 3 for `trailWidth`, 6 for `headRadius`, and 2 for
`headStrokeWidth`. `trailOpacity` defaults to 1 and clamps to `[0, 1]`. Assign `undefined` to
restore the default paint. Changing paint preserves the current time and playing state.

The modular and MapLibre engines both restore the current route after a style swap. When using
playback, reserve the native source
`lyra-track-playback` and the layer IDs `lyra-track-playback-trail` and `lyra-track-playback-head`.
