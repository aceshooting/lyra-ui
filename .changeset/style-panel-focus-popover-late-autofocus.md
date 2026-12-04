---
'@aceshooting/lyra-ui': minor
---

`lr-style-panel` gains `focus()` (first enabled control, waiting for the first render), and overlays (`lr-popover` and friends) retry an `[autofocus]` custom element whose controls render after the first pass, so a keyboard-opened popover reaches a style panel's controls.
