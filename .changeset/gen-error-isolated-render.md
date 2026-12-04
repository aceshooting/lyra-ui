---
'@aceshooting/lyra-gen': patch
---

`lr-gen-error` for a property-preparation failure contained by `recovery="isolate"` now reports `{ rejected: false, isolated: [nodeId] }`, matching validation-time isolation and the view's ready status, instead of `{ rejected: true, isolated: [] }`.
