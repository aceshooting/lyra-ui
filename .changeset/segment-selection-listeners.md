---
'@aceshooting/lyra-ui': patch
---

`lr-segmented` keeps keyboard focus on the requested value when an `lr-change-request` listener reorders the segments. Replacing the items in an `lr-change` listener now preserves `lr-activate` when the selected value remains enabled.

`lr-stepper` avoids repeated searches through the steps during navigation. `lr-accordion` reuses its list of available items when moving the tab stop.
