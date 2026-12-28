---
"@aceshooting/lyra-ui": patch
---

- `lr-lightbox`: with `min-zoom` above 1, the zoom button, the `zoomed` state and swiping match the image after a slide change, after reopening and after `without-zoom` is turned off. The zoom button then switches between the lowest zoom and one step above it; before, it could do nothing. A video or custom slide never counts as zoomed, so swiping works there.
