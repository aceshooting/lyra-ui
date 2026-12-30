---
'@aceshooting/lyra-ui': patch
---

In `lr-map`, a track leg spanning exactly 180° of longitude keeps its trail on the route the marker followed. GeoJSON updates use less temporary storage and replace the source when sending removed IDs would cost more than sending the remaining features.
