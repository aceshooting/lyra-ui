---
'@aceshooting/lyra-ui': patch
---

Deleting a column from a merged header or a short row in `lr-rich-text-editor` now keeps the remaining columns. Submitted HTML respects an empty link allowlist and changes to image settings made during edits.

Large pastes use less memory, and replacing a document releases the previous selection and undo history. `lr-rubric-form` skips duplicate fields before processing their options and releases pending focus requests when removed.
