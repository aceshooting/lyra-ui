---
'@aceshooting/lyra-ui': patch
---

Adding or deleting a row or column in an `lr-rich-text-editor` table with merged cells now follows the visible rows and columns, so the text of other columns stays. A merged cell across the added or deleted row or column grows or shrinks and keeps its text. Deleting a column beside a short row keeps the remaining columns. A table that is already 12 columns wide, counting merged ones, takes no further column. Submitted HTML respects an empty link allowlist and changes to image settings made during edits.

Large pastes use less memory, and replacing a document releases the previous selection and undo history. `lr-rubric-form` skips duplicate fields before processing their options and releases pending focus requests when removed.
