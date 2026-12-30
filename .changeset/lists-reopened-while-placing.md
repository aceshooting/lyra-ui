---
'@aceshooting/lyra-ui': patch
---

An open `lr-combobox` or `lr-select` no longer stays invisible when it is closed and opened again in the same moment, or when a listener keeps it open, while its position is still being computed. An `lr-combobox` whose list cannot be placed now closes, as `lr-select` does, instead of staying open unseen.
