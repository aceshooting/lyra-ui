---
'@aceshooting/lyra-ui': minor
---

New experimental `lr-markdown-editor`: a form-associated Markdown editor on a native textarea, with a formatting toolbar and keyboard shortcuts (heading, bold, italic, code, link, quote, bulleted and numbered lists) that keep native undo, and write, preview and split modes whose preview is the sanitized `lr-markdown` renderer, registered on first use and failing closed to plain text with a localized notice. It composes with `attachMentionTrigger()` through its `input` getter and with `lr-selection-toolbar` through `lr-selection-change`, `selectionRect()` and `applyFormat()`.
