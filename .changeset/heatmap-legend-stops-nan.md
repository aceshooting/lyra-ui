---
"@aceshooting/lyra-ui": patch
---

`lr-heatmap`: a nullish `legendStops` entry, or one with neither a finite `value` nor a `label`, is skipped instead of rendering "NaN".
