---
'@aceshooting/lyra-gen': minor
---

`validateView()` takes `keepDefective: true` and then returns `storable` (fr_R9Y7gC-p3vcnZu5slvPgxg): the admitted, normalized input view before block expansion, with defective subtrees kept in place, as frozen plain JSON. Validating it again with `recovery: 'isolate'` (or rendering it with `recovery="isolate"`) yields the same accepted view and `isolated` list, so server-validating hosts store and transport it instead of re-inserting isolated subtrees by hand. Its options are now named `LyraGenViewValidationOptions`.
