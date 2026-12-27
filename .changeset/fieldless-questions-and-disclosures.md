---
'@aceshooting/lyra-ui': patch
---

- `lr-agent-question` accepts empty object schemas without waiting for a previous form or retaining its load error.
- `lr-details` and `lr-accordion-item` honor reversals and vetoes from listeners before the first render.
- `lr-neighbor-list` keeps the focused row tabbable after End in a list of variable-height rows.
- `lr-grounding-summary` clears the selected claim on disconnect, when claims disappear, or when a different claim reuses its ID.
