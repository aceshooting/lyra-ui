---
"@aceshooting/lyra-ui": patch
---

- `lr-file-input`: removing `multiple` or `directory` while several files are held still keeps only the first file, but no longer fires an event, like every change the application makes. Read `files` after such a change.
- `lr-video`: a volume, caption or speed chosen before hydration is kept.
- `lr-flag`: a load failure is announced reliably by screen readers, also for the first failure on a page.
- `lr-highlight-layer`: hit areas sized in container units follow the size of their container.
- `lr-attachment-trigger`, `lr-av-player`, `lr-image-editor`, `lr-map`, `lr-document-compare`, `lr-document-preview`, `lr-document-viewer`, `lr-docx-viewer`, `lr-notebook-viewer`, `lr-openapi-viewer`, `lr-pdf-viewer`, `lr-pptx-viewer` and `lr-spreadsheet-viewer`: when the code of one of their parts cannot be loaded, they show and announce a message, and the next use tries again. `lr-attachment-trigger`, `lr-document-compare` and `lr-image-editor` have a new part `error` for it.
