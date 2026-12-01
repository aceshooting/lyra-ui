---
'@aceshooting/lyra-ui': patch
---

`lr-map` now moves stable-id features incrementally. When every previous and next feature of a `dataLayers` or `choropleth` collection has a unique `id`, a replaced geometry object (a moved point, a reshaped polygon or a new geometry type) reaches MapLibre as that feature's `newGeometry` in `updateData()`, alongside any property changes, additions and removals, instead of a whole-source `setData()`. Missing or duplicate ids, a changed `bbox`, a geometry that becomes null, or a geometry mutated in place still replace the source exactly as before. The exported `MapLibreGeoJsonDiff` type and the `buildGeoJsonPropertyDiff()` signature are unchanged; a returned `update` entry may additionally carry `newGeometry` at runtime.
