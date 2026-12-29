---
'@aceshooting/lyra-ui': patch
---

`lr-knowledge-graph-explorer` asks before it clears filters. The button that shows all types sends `lr-hidden-types-change-request`. Opening an entity outside the filtered list first looks it up, then asks for the selection and the hidden types, and only then clears the search and shows the types, with their events. A refused selection or an unknown entity leaves the filters as they are, and changes that a listener makes meanwhile are kept. The list never asks the source for more than the current filters allow, so `focusNode()` resolves `false` in the list for an entity they leave out.
