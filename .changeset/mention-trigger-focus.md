---
'@aceshooting/lyra-ui': minor
---

- `attachMentionTrigger()` with `requireMatches` moves focus from a textarea into the list again when an arrow key changes the highlighted option.
- `attachMentionTrigger()` has the option `escapeDoubling`. Set it to `false` for a syntax in which any `escape` right before the trigger makes it plain text, also a doubled one.
