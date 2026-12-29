---
"@aceshooting/lyra-ui": patch
---

- `lr-task-list`: a long list fills a tall viewport before the first scroll, and again when the viewport grows.
- `lr-gantt`: a dragged bar lands where the pointer is released, also when the last movement arrives only with the release.
- `lr-video`: `play()` and `togglePlay()` before the first render wait for the style sheets that the render waits for, so the player no longer stays without its styles.
- `lr-heatmap`: a server-rendered heatmap that gets a `matrixSource` before it is taken over drops the role and label of the plain data.
