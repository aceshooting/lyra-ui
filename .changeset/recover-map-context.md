---
'@aceshooting/lyra-ui': patch
---

`lr-map` keeps the latest data layers and restores feature selection when the browser recovers its WebGL context. If recovery takes longer than three seconds, the map shows a localized error and rejects pending readiness and idle waits. The notice clears when the context returns.
