---
'@aceshooting/lyra-ui': patch
---

Screen readers could announce untouched inputs, checkboxes, pickers, and other server-rendered fields as invalid before JavaScript ran. These fields now keep space for slotted errors without reporting an error just because the slot is present. An explicit `error-text` message still marks the field invalid, and errors supplied only through a slot take effect when the browser resolves it.

Server-rendered `lr-time-range` handles and `lr-graph-query-builder` now reflect their actual validation state. A query with no starting node still reports an error on the group.
