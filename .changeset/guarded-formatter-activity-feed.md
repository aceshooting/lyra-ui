---
"@aceshooting/lyra-ui": patch
---
`lr-activity-feed` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the entry render.
