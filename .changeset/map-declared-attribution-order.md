---
"@aceshooting/lyra-ui": minor
---

`lr-map`'s attribution control accepts `attributionOrder: 'declared'` (type `LyraMapAttributionOrder`, `'length' | 'declared'`). Declared order lists `customAttribution` first in array order, then each style source's credit in source declaration order, dropping exact-markup and normalized-text duplicates, so a licence that requires one credit first (for example OpenStreetMap contributors before the tile provider) no longer depends on markup length or whitespace padding. `exportImage()` uses the same order. The default, `'length'`, keeps the renderer's shortest-markup-first order unchanged.
