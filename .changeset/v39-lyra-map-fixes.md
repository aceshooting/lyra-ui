---
'@aceshooting/lyra-map': minor
---

- A map scene and custom 3D layers recover after the browser drops and restores the WebGL context, and a failed frame leaves the map's own WebGL state as it was. `SceneBridgeNativeMap` listens for `webglcontextlost` and `webglcontextrestored`.
- Replacing the style or removing the map stops pending scene work, workers and their blob URLs.
- A scene repaints when terrain data arrives, and fractional pixel ratios no longer count as a size mismatch.
- `@aceshooting/lyra-map/pmtiles` checks the archive header and limits TileJSON to 64 levels and 50,000 nodes. A tile address can omit the extension. If present, it must be mvt, pbf, mlt, png, jpg, jpeg, webp or avif.
- The Vite plugin leaves server and SSR builds alone and keeps separate state per environment.
- After a worker script fails to load, the next map starts new workers instead of waiting for the dead ones. An uncaught error in a worker that already works is reported and no longer stops it.
- TileJSON is checked when a source loads: tile addresses with a script, `file:` or remote `data:` scheme, malformed fields and bounds far outside the world make the source fail. Other private schemes are kept for `transformRequest` or `addProtocol()`.
- A style is limited to 100,000 values, without the inline `data` of its GeoJSON sources, which may hold 5,000,000.
- The code that reports completed frames loads only when a scene uses it.
- The size limit of TileJSON applies before its tile addresses are checked.
- When several `setStyle()` calls overlap, only the last one is applied, also when the style URLs load out of order. A canceled style URL reports no error.
- A `setStyle()` call made inside `transformStyle`, or by a listener of a style error, is the one that is applied.
- TileJSON tile addresses are checked with any text in braces that is not a plain placeholder such as `{z}` left in, so a user name or another host cannot hide there.
- A style that a `setStyle()` call inside its own `transformStyle` replaces no longer reports a validation error, also with `diff: false` and for the first style.
- When a `setStyle()` call made from the `style.load` event of another style fails, the map keeps the address of the style that it shows.
- When a style change is stopped halfway, the map keeps the address of the style that it shows.
