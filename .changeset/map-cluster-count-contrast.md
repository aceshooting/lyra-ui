---
"@aceshooting/lyra-ui": patch
---

`lr-map`: without `countColor`, each cluster count now takes a readable foreground for its own circle fill (the on-tone color when it reaches 4.5:1 contrast, otherwise white or black), so counts stay legible over light `colorSteps` or `color` fills.
