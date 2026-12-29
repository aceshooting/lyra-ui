---
"@aceshooting/lyra-ui": minor
---

`lr-virtual-list`: the new `keep-position` keeps the rows in view where they are when rows are added or removed in front
of them, also at the very start of the list. It needs `keyFunction`, or `keyAt` and `indexOfKey` for an indexed source.

`lr-chat-viewport` does this by itself for a slotted `lr-virtual-list` while `follow` is off, as it does for slotted
messages. Remove code that corrects `scrollTop` after loading older messages.
