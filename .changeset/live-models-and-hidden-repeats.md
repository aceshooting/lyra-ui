---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-gen': patch
'@aceshooting/lyra-live': patch
'@aceshooting/lyra-flags': patch
---

- The context inspector no longer shows "Copied" for content that has changed since, and `diagnoseLyraHydration()` reports a detached element with server markup instead of waiting for it.
- Generated views send `lr-gen-warning` when a hidden repeat leaves out items. Browser chats remember between turns which models refuse reasoning titles, and both servers keep the most recently used ones.
- The internal modules of the flags package can no longer be imported with a query string.
