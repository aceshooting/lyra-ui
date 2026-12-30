---
'@aceshooting/lyra-ui': patch
---

An `anchor` set together with a new document now also works in the calendar, contact, HTML and SVG viewers when `scrollToAnchor()` was called in between. A jump asked of a refused document no longer lands in the next one, and a jump is no longer lost when you set a property that the viewer does not use at that time. In `lr-document-compare`, a jump right after a new `anchor` or `view` reports one result and leaves folded lines folded, and setting the same `anchor` again jumps again. `lr-data-grid` keeps the focus in a group row when its checkbox goes away. The migration tool also reports quoted keys of `GraphGl2Data` objects.
