---
"@aceshooting/lyra-ui": patch
---

`diagnoseLyraHydration()` now skips form controls named `shadowRoot` when looking for open shadow roots. Multiple controls with that name could prevent the check from returning any results.
