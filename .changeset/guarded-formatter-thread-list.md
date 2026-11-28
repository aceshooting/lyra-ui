---
"@aceshooting/lyra-ui": patch
---
`lr-thread-list` falls back to the localized month label when `formatDate` throws or returns nothing, instead of failing the render.
