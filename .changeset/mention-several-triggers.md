---
'@aceshooting/lyra-ui': minor
---

`attachMentionTrigger()` accepts a list of trigger options, so one `lr-mention-popover` can serve `/`, `@` and `{{` together. Each trigger has its own candidates, terminators and closing text, and the one nearest before the caret opens the list. The new `wordStart` option opens it only where the trigger starts a word, so links, paths and addresses stay plain text. `items` also accepts a function, called each time the trigger opens the list, for candidates that load on first use.
