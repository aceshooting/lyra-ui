---
'@aceshooting/lyra-ui': patch
---

Calling `playTrack()` on `lr-map` from the last progress event of a track now plays it again from the start. Before, the track jumped to its first point and stayed there.
