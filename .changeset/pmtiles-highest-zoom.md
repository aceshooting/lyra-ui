---
"@aceshooting/lyra-map": patch
---

- PMTiles: TileJSON from your own `getTileJson()` offers no zoom above 30 when `maxZoom` is 30 or not set. Higher tiles were refused.
