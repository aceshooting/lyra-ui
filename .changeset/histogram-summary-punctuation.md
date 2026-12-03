---
"@aceshooting/lyra-ui": patch
---

`lr-histogram` no longer doubles the sentence boundary between the distribution summary and the observed sample range (for example "invalid samples.. Observed"), in the visible `limit` notice and the accessible description, in every locale. The observed range now uses the number precision of the narrowest bin label instead of up to three fraction digits.

`lr-histogram renderer="builtin"` now honors the documented `--fill-color-1` through `--fill-color-6` hooks for its bars and legend swatches, falling back to `--lr-chart-color-N` as before.
