---
"@aceshooting/lyra-ui": patch
---

Load the GeoJSON viewer’s nested map only after a document is accepted and MapLibre is available. The JSON fallback no longer loads the map implementation. Import the map registration explicitly when using a separate `<lr-map>` alongside the viewer.
