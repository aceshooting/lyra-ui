---
"@aceshooting/lyra-ui": patch
---

`lr-log-viewer`: Home, Page Up, the wheel and the other scroll inputs leave the end of a fast stream. Before, each new entry moved the view back to the end before the browser had started to scroll. After such an input, new entries now wait a moment before the view follows them. The button that jumps to the newest entry no longer starts a jump when the view already is at the end.
