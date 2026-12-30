---
'@aceshooting/lyra-ui': patch
---

- `lr-map`: the notices about too many markers or anchors appear only while a map is shown, and they come back when the map is created again, for example after a new `mapStyle`.
- `lr-map`, `lr-chart` and `lr-lite-chart`: when you move one of them in the page or into another shadow root or document, its open panel, drawing or tooltip keeps its place above the page, still closes with Escape and keeps the focus.
