---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-docs": minor
---

- `lyra-ui-migrate --origin=lyra-v38` renames more by itself: the removed names of `lr-live-chat`, `read-only` of `lr-docx-editor`, and deprecated type names in imports (the local name stays). It renames an event listener only if just the name of the event changed and no other component sends that event. It changes an attribute, a property or a listener only where the code proves which element it is, and reports the others with file and line.
- `lyra-ui-migrate --origin=lyra-v38` reports every import from `@aceshooting/lyra-3d/graph-gl2` that no longer exists.
- `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: writing `value` in an `lr-change-request` listener cancels the change, as on `lr-input`. The clear button of `lr-recurrence-input` asks before `input` and `lr-input`. The migration tool now reports both.
- `lr-json-schema-viewer` reads the note about keywords that are not shown from `schemaViewerOmittedKeywords`, no longer from `schemaViewerIssueInfo`. The migration tool now reports an override of the old key.
- `<lr-docx-editor>`: removing the attribute `file-actions` brings back New, Open and Save. An empty value still hides them.
