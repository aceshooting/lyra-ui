---
"@aceshooting/lyra-live": minor
---

- `lr-live-chat` keeps the composer at the bottom on narrow screens. Below 45rem the conversation or the dashboard fills the area above it, and an empty dashboard takes no room. A switch in the top bar changes between the two and marks a dashboard the reader has not seen; the answer that drew it has a card that opens it.
- New setting `narrow-layout`: `switch` (default) or `stacked`, the earlier layout with the dashboard below the composer.
- On phones the composer stays above the safe area and the on-screen keyboard, scrolling does not move the page behind the chat, and the chat no longer moves the focus into the composer by itself.
