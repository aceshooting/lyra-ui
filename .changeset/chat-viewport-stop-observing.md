---
"@aceshooting/lyra-ui": patch
---

- `lr-chat-viewport` stops calling a visible range observer as soon as its stop function runs, even inside another observer. A nested change no longer sends an older range after the new one. If the first call throws, `observeVisibleRange()` removes the subscription before passing the error back to the caller.
