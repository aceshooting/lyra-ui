---
"@aceshooting/lyra-ui": patch
---

- `lr-diagram-viewer` now returns the result of each `copySource()` call independently of event listeners. Superseded calls resolve to `undefined`.
- `lr-notebook-viewer` finds plain text across ANSI style changes and ignores malformed text arrays. Collapsed outputs no longer split every hidden line during rendering.
