---
"@aceshooting/lyra-ui": patch
---

`lr-virtual-list` shows rows all the way during a smooth jump over rows of `row-height="auto"`. The list looked empty
for a moment when the rows were shorter than the estimate, and then moved to the right row.
