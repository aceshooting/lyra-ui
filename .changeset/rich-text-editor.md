---
'@aceshooting/lyra-ui': minor
---

New experimental `lr-rich-text-editor`: a form-associated WYSIWYG field whose value is a sanitized, semantic HTML fragment. It offers a roving formatting toolbar (headings, bold, italic, underline, strikethrough, inline code, links, quotes, lists, code blocks, horizontal rules, clear formatting, undo and redo) with keyboard shortcuts and Markdown-style input rules, sanitizes every value write, paste and drop, and keeps images out unless `images="remote"` admits `https:` sources. Editing runs on ProseMirror, added as eight optional peers loaded only when an editor connects; without them the field fails closed to a plain-text view that still submits its value. `lr-markdown-editor` now shares its toolbar and shortcut handling with the new editor, with no change to its behavior.
