---
'@aceshooting/lyra-cdn': patch
---

Calling `stop()` now settles a pending `start()` on a same-origin frame with an empty list even while its component or locale chunks are still loading.
