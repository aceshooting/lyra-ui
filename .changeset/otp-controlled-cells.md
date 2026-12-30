---
"@aceshooting/lyra-ui": patch
---

`lr-otp-input` keeps the caret and empty cells in place when an input listener writes the same code back. Replacing an unfinished edit programmatically no longer emits a change for the replacement on blur.
