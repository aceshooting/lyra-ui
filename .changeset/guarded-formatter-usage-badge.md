---
"@aceshooting/lyra-ui": patch
---
`lr-usage-badge` falls back to its built-in duration text when `formatLatency` throws or returns nothing, instead of failing the render.
