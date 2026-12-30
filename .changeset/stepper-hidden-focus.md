---
'@aceshooting/lyra-ui': patch
---

A clickable `lr-stepper` skips child steps marked `aria-hidden="true"` when assigning the tab stop and moving focus with the arrow keys. Clicks that start on an excluded step are ignored. Steps marked only with `aria-hidden="true"` keep their numbers and remain selectable by name.
