---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-gen': patch
---

- The context inspector no longer shows "Copied" for content that has changed since, and `diagnoseLyraHydration()` reports a detached element with server markup instead of waiting for it.
- Generated views send `lr-gen-warning` when a hidden repeat leaves out items.
