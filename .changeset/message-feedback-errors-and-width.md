---
'@aceshooting/lyra-ui': patch
---

- `lr-message-feedback`: a closed detail panel no longer adds to the width of the control, so other buttons of `lr-message-actions` stay in the same row.
- `lr-message-feedback`: an error that appears or changes after mount is announced, and the submit button refers to it. It no longer marks the comment as invalid; only a comment over its length limit is.
- `lr-message-actions`: `reveal-on-interaction` keeps the bar visible while the detail form of its feedback control is open.
