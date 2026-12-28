---
'@aceshooting/lyra-ui': patch
---

`lr-tag` and other components that build their accessible name from slotted content do less work when that content changes. In a list of 200 removable tags an update takes less time than in 38.4.0 again.
