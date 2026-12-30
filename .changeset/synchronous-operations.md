---
'@aceshooting/lyra-ui': patch
---

Tab groups honor tabs that were just replaced, removed, enabled or disabled when you call `show()`. Carousels report a move made before the first render once the selected slide is ready. Reading pending terminal output no longer creates another element. A newer graph camera request now takes precedence while the spatial view loads, and tool timelines skip load warnings for results that have been removed.
