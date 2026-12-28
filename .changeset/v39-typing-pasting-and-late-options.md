---
"@aceshooting/lyra-ui": patch
---

- `lr-phone-input`: a national number typed without its leading zero keeps the order of its digits. The caret stays behind the digit that was typed when the formatter adds a zero.
- `lr-rich-text-editor`: lines written as `<div>`, `<section>` or another block without a counterpart in the editor stay separate paragraphs in a value, a paste and an insertion. Before, they ran together. The attributes of these blocks are still dropped. With `table` off, each cell of a table becomes a paragraph.
- `lr-rich-text-editor`: typing `[ ] ` in front of an existing line keeps its links, formatting, line breaks and pictures, and `insertContent()` with several lines of plain text makes a paragraph of each line that is not empty, as a paste does.
- `lr-search-query-input`: new `facets` or a new `max-tokens` during typing leave the unfinished text alone. Before, they turned a half-typed filter into a chip and removed a space at the end.
- `lr-color-picker`: with `opacity` off, an enabled swatch is shown as selected before a disabled one that differs from it only in opacity.
- `lr-checkbox-group`: an option that is added and checked in the same task is part of `value` and the form at once, and checking an option that has just arrived wins over a `value` that still waits for its options.
- `lr-key-value-input`: a quoted value over several lines in pasted or assigned `.env` text is read in full.
- `lr-markdown` and `lr-markdown-core`: the copy button of a code block that is still arriving also follows an edit that only replaces spaces with a tab.
- `lr-prompt-input`: a pick inserts nothing when the suggestions were replaced and the new ones are not shown yet.
- `lr-diff-view`: a long comparison is no longer empty after a reconnect when the code of its list failed to load while it was away.
- Search and anchor jumps to a text that starts in a scrolling box and ends after it scroll that box too.
- `lr-markdown-editor` and `lr-mention-popover`: the reported place of the caret is right in an enlarged or reduced panel.
