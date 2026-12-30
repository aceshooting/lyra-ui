---
'@aceshooting/lyra-ui': patch
---

`lr-message-feedback` ignores a second thumb click during a submit or withdrawal request, even if a listener clears `pending`. `lr-message-actions` skips edit and regenerate requests when a click listener has already removed the action.
