---
'@aceshooting/lyra-ui': patch
---

`lr-knowledge-graph-explorer` clears a blank `selectedNodeId` before rendering instead of in `updated()`, so it no longer triggers a second render and Lit's change-in-update warning.
