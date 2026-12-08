---
"@aceshooting/lyra-ui": patch
---

`lr-pagination`, `lr-radial-bar`, `lr-sankey`, `lr-sequence-strip` and `lr-sparkline` handle blank `aria-label`s, forced-colors paint, hydration, keyboard boundaries and hostile inputs more robustly; the localized pagination page field draws one control-sized frame with a single error message, and `lr-sparkline` gains an `unavailable` custom state that resizes the host to its message.
