---
"@aceshooting/lyra-ui": patch
---

`lr-graph`: a node at a very large coordinate no longer freezes the canvas. A node replaced in the force layout keeps its place but none of the fields that the new record leaves out. A changed force or size settles a seeded or reduced-motion layout at once, so canvas hover keeps working. A second press on a selected edge clears it, also within half a second. A second finger no longer leaves a dragged canvas node pinned. The tooltip of a removed canvas node disappears. The canvas draws the dashed stub of an edge whose target is missing. Rows of the list view keep focus and activation with their record when the order changes. A camera that you assign after a gesture is not reported back by `lr-camera-change`. Activating a source row reports where the diagram draws the node, and proposes no selection when a listener has just changed the selection mode.
