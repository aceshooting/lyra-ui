---
"@aceshooting/lyra-ui": patch
---
`lr-tool-timeline` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the entry render.
