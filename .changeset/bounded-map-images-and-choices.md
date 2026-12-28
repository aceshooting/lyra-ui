---
'@aceshooting/lyra-ui': patch
---

`lr-map` now counts resized images against the shared image budget and shows a notice when a provider image exceeds a limit. Map image decoding and exports without attribution use less memory.

`lr-transfer-list` reports only moves that fit the selection limit. Hiding search restores both panes, and clearing a filter or resetting the form returns the affected lists to the top.

`lr-tree-select` skips malformed children in a lazy load. If the branch exceeds the tree limits or reuses an existing node ID, the selector keeps the original choices and allows a retry. Reassigning the same loader keeps pending loads active. Clearing the active key in `lr-virtual-list` releases the previous lookup so a returning source can resolve the key at its new position.
