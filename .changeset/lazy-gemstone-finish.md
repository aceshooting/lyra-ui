---
'@aceshooting/lyra-ui': patch
---

The style panel renders its accent glyph without loading the swatch picker's selection animation. The full registration bundle loads the gemstone finish on demand.

The packed Vite builds measure 6,356,810 raw bytes for all non-optional registrations, 2,835,325 bytes for the MapLibre v6 example with coordinate actions and layer pickers, and 575,470 bytes for the graph example with the localized pagination input. These totals include every emitted chunk.

The UI package ships the glyph in one separate module. The CDN includes it in its existing chunks.
