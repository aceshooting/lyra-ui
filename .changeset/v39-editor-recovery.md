---
'@aceshooting/lyra-ui': patch
---

- `lr-code-editor`: when the syntax highlighter or a grammar could not be loaded, the editor tries again on the next focus, on reconnect, and with later edits (at most every two seconds).
- `lr-rich-text-editor` loads the link overlay on demand. Escape closes the link editor and returns focus to the text even while that code is loading or if it fails.
