---
"@aceshooting/lyra-ui": patch
---

- `lr-chat-viewport` keeps following when `scrollToMessage()` encounters a stale message index or a failed lookup. It checks the row key with the same rules as `lr-virtual-list` before scrolling.
- `lr-retrieval-results` uses one index for local chunk lookups and selection reports, reducing memory use for large lists.
