---
'@aceshooting/lyra-ui': patch
---

- `lr-agent-question` accepts empty object schemas without waiting for a previous form or retaining its load error.
- `lr-details` and `lr-accordion-item` honor reversals and vetoes from listeners before the first render.
- `lr-neighbor-list` keeps the focused row tabbable after End in a list of variable-height rows, and still has a tabbable row after the reader scrolls away from the focused row and leaves the list.
- `lr-grounding-summary` marks the selected claim and clears it when the component is removed from the page and when the claim is no longer shown, also when the same data returns before the next render.
