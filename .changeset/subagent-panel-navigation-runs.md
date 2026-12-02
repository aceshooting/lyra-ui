---
'@aceshooting/lyra-ui': minor
---

Add `navigationRuns` to `lr-subagent-panel` for nested run navigation with native links, structural rows, and current-page indication. Each row can include status, task, model, progress, and a short detail.

The additional renderer increases the compressed agent-tools bundle and the registration bundles that include it. Their five size limits move to the next 64-byte boundary above the measured size. The Gen chat composition's lazy JavaScript grows by 75 compressed bytes with the same external imports.
