---
"@aceshooting/lyra-ui": patch
---

`diagnoseLyraHydration()` now reports a nested component whose first update is waiting for an unregistered shadow host. Previously that component could keep the whole page's diagnostics from returning.
