---
'@aceshooting/lyra-ui': patch
---

Overlay, retrieval, utility and tabular-viewer components are hardened: blank or malformed inputs fall back instead of producing empty controls, focus, hover and announcements stay consistent across reconnects, view switches and server rendering, listeners and timers are released on teardown, locale fallbacks never throw, long caller text wraps in narrow layouts, and documentation now matches runtime behaviour.
