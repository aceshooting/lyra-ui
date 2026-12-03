---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` with `scale="logarithmic"` (and the built-in `lr-histogram` renderer) starts the
value axis at the power of ten below the smallest positive value, so that value keeps a visible
height and the bottom tick is a round decade. A histogram bin with a count of 1 no longer looks
like an empty bin.
