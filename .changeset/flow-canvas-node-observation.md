---
'@aceshooting/lyra-ui': patch
---

Keep flow canvas node wrappers observed when selection or decoration changes. Retained nodes reuse their measured dimensions while removed nodes still release their observers.
