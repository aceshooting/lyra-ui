---
"@aceshooting/lyra-ui": patch
---
`lr-agent-run` falls back to its default cost text when `formatCost` throws or returns nothing, instead of failing the render.
