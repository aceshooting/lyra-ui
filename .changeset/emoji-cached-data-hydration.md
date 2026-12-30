---
'@aceshooting/lyra-ui': patch
---

When emoji data is already cached, `lr-emoji-picker` now keeps its server-rendered controls in place during hydration and fills the grid after the first update.
