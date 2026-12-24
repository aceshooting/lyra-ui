---
'@aceshooting/lyra-ui': minor
---

- `attachMentionTrigger` accepts `requireMatches` to keep the list closed while no candidate matches; it opens once one does, also when the items arrive later.
- `attachMentionTrigger` accepts `escape`, text that turns the trigger after it into plain text, such as `\{{`. A doubled escape leaves the trigger working.
- `LyraMentionItem` has `insertText`, inserted instead of the label, and `replaceTrigger`, which replaces the trigger as well as the query, also in `lr-prompt-input`.
- Completing a mention reuses closing text that already follows the caret, so `{{inp|}}` becomes `{{input}}` instead of `{{input}}}}`.
- `lr-rich-text-editor` has `textAfterCaret(max)`, and `replaceBeforeCaret()` takes an optional `lengthAfter`, so mentions reuse closing text there too. `LyraMentionTextSurface` lists both as optional.
