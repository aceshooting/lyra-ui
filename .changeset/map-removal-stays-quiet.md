---
"@aceshooting/lyra-map": patch
---

Removing a map while its workers are still busy no longer reports "Actor removed" as an uncaught error. This showed up in Firefox browser tests that remove or reconnect a map with GeoJSON sources. Code that waits for a worker request still receives the `AbortError`.
