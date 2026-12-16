---
'@aceshooting/lyra-ui': patch
---

Fix edge cases in the map, animation, waveform, playlist and anchor-navigation components:

- `<lr-map>` scene lines report `pending` instead of `drawn` while the engine rebuilds its style after a WebGL context loss, and they come back with an engine that cannot report whether its style is loaded.
- Elevated scene lines whose geometry was rebuilt for a new zoom or tile while terrain was still loading no longer draw the previous geometry once the terrain arrives.
- A point thumbnail whose load was interrupted by moving or removing the map is requested again instead of staying a plain circle.
- `<lr-map>` `fitToData()` stays within its reading budget for huge sparse or repeated coordinate arrays and keeps the leading features. `fitToData()` options, `project()` and `unproject()` read own data only, so a getter or revoked proxy is ignored instead of throwing.
- An `<lr-map>` update that throws no longer leaves camera sessions unavailable until the next successful update. A detached `canvasTarget` is no longer polled every frame. `playTrack()` returns `false` in a document without a window. A derived legend with `legend-flow="column"` shows no blank lines under an inherited `white-space: pre`, and the warning for a map control that cannot load no longer includes the importer error.
- `<lr-animation>` finishes and reports `lr-finish` when an `lr-finish` listener restarts it under reduced motion, with a disabled registration or with a zero duration. It could stay in `play` forever.
- `<lr-audio-waveform>` `reload()` called while detached no longer reloads a replaced, cleared or released clip when the host returns.
- `<lr-video-playlist>` reads only the first 10,000 slots of `items`, so a huge sparse array no longer blocks the page.
- A `scrollToAnchor()` request and text selection reporting in document viewers keep working when the detached viewer is moved to another document.
