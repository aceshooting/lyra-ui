---
"@aceshooting/lyra-ui": minor
---

`lr-chat-viewport` can be moved from code: `scrollToTop()` goes to the start of the transcript and `scrollToMessage()` to a message, given as an element, its id or its index. Both release `follow`, scroll only the transcript, never the page, and work with a slotted `lr-virtual-list`.
