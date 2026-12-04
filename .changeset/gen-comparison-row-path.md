---
'@aceshooting/lyra-gen': minor
---

A `comparison` row whose `values` do not match its `columns` is now reported as `props.invalid` at
that row's own path (`/props/rows/<index>/values`) with a repair hint, as the role's documentation
described, instead of a block-level `block.invalid` at the node.
