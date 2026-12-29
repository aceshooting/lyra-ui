---
"@aceshooting/lyra-ui": minor
---

New component `lr-transcript-minimap`: a narrow column of marks beside an `lr-chat-viewport`, one for each turn. It shows which turns are in view, previews a turn on hover or keyboard focus, and scrolls the viewport to it.

`lr-chat-viewport.observeVisibleRange(callback)` reports the first and last message in view and every change of them.
