---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` measures value-axis tick labels with the resolved tick font. `value-axis-gutter="auto"`
sizes from those measurements instead of a fixed per-character estimate, and the unset gutter keeps
its 36px default but widens just enough when a tick label would otherwise be clipped.
