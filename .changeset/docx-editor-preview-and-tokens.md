---
'@aceshooting/lyra-docs': minor
---

- New `previewEdits()` on `lr-docx-editor` and the session checks an edit batch and returns its before and after values without changing the document. Helpers turn the result into input for `lr-change-review` and `lr-confirm-bar`, and keep only the approved steps.
- New style properties: `--lr-docx-editor-border`, `--lr-docx-editor-radius`, `--lr-docx-editor-bg`, `--lr-docx-editor-status-bg`, `--lr-docx-editor-status-font-size`, `--lr-docx-editor-zoom-inline-size` and `--lr-docx-editor-toolbar-padding`. The toolbar compacts itself in short viewports, except for touch.
- SVG pictures whose internal references form a cycle or multiply without bound are refused.
- `open()`, `newDocument()`, `save()` and `exportBytes()` refuse unknown options and invalid input before they cancel or replace anything.
- Focus returns to the editor after image and table actions and after a failed image replacement. Dragging an image can no longer give it an extreme size.
- Charts follow their page when the document area is resized, and scrolling, long documents and paragraph changes need less work.
- The table context reads as one sentence with correct plural forms. For custom strings, `docxEditorTableDimensions` now receives complete row and column phrases from the new `docxEditorTableRowCount` and `docxEditorTableColumnCount`, `docxEditorTableContext` joins them with the cell, and the unused `docxEditorFindMatch` and `docxEditorReplace` are gone.
