---
'@aceshooting/lyra-ui': patch
---

- `lr-image-editor` stops drawing at the same limit used when restoring annotations. Changing the source clears an unfinished shape from the preview.
- `lr-data-grid` keeps a draft or undo from moving to a previously hidden duplicate row after a key change. Select edits retain the value's type when the options are reordered, and cancel if that option disappears.
