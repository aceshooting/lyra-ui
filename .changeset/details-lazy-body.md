---
'@aceshooting/lyra-ui': minor
---

`lr-details` gains `lazy`: the panel body is not rendered until the panel first opens, then stays rendered. Nested lazy disclosures defer independently, so heavy collapsible content needs no opened-state bookkeeping or `lr-show` target guard.
