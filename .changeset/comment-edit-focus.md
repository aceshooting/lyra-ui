---
"@aceshooting/lyra-ui": patch
---

- `lr-comment-thread` keeps focus where the app moved it while opening an inline editor. Building a thread and handling failed avatar images also use fewer temporary collections.
- `lr-chat-viewport` checks the rows of an array only once when `scrollToMessage()` cannot find a numeric message ID.
