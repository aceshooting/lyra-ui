---
"@aceshooting/lyra-ui": patch
---
`lr-av-player` `seek()` and `currentTime` writes made right after a `src` change now apply to the new source instead of being discarded.
