---
'@aceshooting/lyra-docs': patch
---

- `lr-docx-editor` no longer replaces unsaved text without `lr-before-open` or the discard question while the page of a single-page document is still blank on screen. A document that is really empty is still replaced without a question.
- `lr-docx-editor` sends `lr-change` for every state, also when a part of the editor fails while it follows the document. The failure is reported to the page's error handler.
