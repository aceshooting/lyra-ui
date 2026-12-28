---
'@aceshooting/lyra-ui': patch
---

- `lr-include`, `lr-html-viewer`, `lr-email-viewer`, `lr-pptx-viewer` and the other viewers that show document text: a search step or a quote anchor scrolls to the match itself, also inside a long scrolling block, and leaves a match that already shows where it is.
- The same viewers update their text highlights when only the locale changes.
- `lr-text-select` fires again when the same text is selected after a selection of only spaces, and its text stays within the documented 4,096 characters.
- `lr-pdf-viewer`: search, quote anchors and highlights work on pages with text items that hold only a soft hyphen.
