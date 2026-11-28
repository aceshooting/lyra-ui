---
"@aceshooting/lyra-ui": patch
---
`lr-checkpoint` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the render.
