---
'@aceshooting/lyra-ui': patch
---

`lr-email-viewer`, `lr-notebook-viewer` and `lr-xml-viewer` no longer report `lr-render-error` for a file that failed after its `src` was replaced. Search methods of `lr-email-viewer` and `lr-docx-viewer` called before the first render answer without a match instead of throwing.
