---
'@aceshooting/lyra-gen': patch
---

`planDashboard` no longer raises a false `layout.last-row` for the what-if pattern: board children whose `visible` conditions read the same state are alternatives that share one grid cell, as `lr-gen-view` hides all but one of them.
