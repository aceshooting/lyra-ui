---
"@aceshooting/lyra-ui": patch
---

When a smooth scroll reaches the end of an ungrouped, auto-height `lr-virtual-list` in one large step, the last row now lines up with the bottom of the view as soon as it appears. It could jump on the next frame as the list measured its height.
