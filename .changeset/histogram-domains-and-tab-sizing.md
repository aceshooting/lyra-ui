---
"@aceshooting/lyra-ui": minor
---

Set `binEdges` on `lr-histogram` to keep intervals fixed as samples change, or use `categoryColors` to assign colors to named categories. The built-in renderer supports `rounded-bars`.

Tab groups in overflow-menu mode recalculate which tabs fit when tab padding, fonts, or projected content changes, even when the strip's width stays the same.

`lr-segmented` updates its scroll fade when segment padding changes at a fixed track width.

The histogram options and legend behavior bring the charts entry to 147,019 gzip bytes. The date input also uses the shared overflow observer. Its initial route measures 40,083 gzip bytes with a limit of 40,128 bytes.

The Chromium quick benchmark flagged timing differences in table and chart scenarios. In a reversed repeat, 1,000-point chart assignment took 66.9 → 79.7 ms at the median and 80.5 → 80.1 ms at p95, consistent with frame scheduling variation. The 10,000-row table assignment had a higher update tail (p95 5.7 → 7.8 ms). Outputs and deterministic work counts matched the published baseline.
