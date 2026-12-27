---
'@aceshooting/lyra-ui': patch
---

- `lr-code-editor`: when the syntax highlighter or a grammar could not be loaded, the editor tries again on the next focus and with later edits.
- `lr-rich-text-editor`: Escape closes the link editor from the text and the toolbar too when its popup code could not be loaded, and the focus returns to the text.
