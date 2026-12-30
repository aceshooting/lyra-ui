---
'@aceshooting/lyra-ui': patch
---

`lr-segmented` keeps keyboard focus on the requested value when an `lr-change-request` listener reorders the segments. Recreating the same enabled segment in an `lr-change` listener preserves `lr-activate`. A replacement that only shares its value does not receive the activation.

`lr-stepper` avoids repeated searches through the steps during navigation. `lr-accordion` reuses its list of available items when moving the tab stop.
