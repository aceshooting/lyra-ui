---
"@aceshooting/lyra-ui": major
---

- `lr-animation`: an exit with "Up" or "Down" in its name, such as `fadeOutUp`, `bounceOutDown` or `slideOutUp`, leaves in the direction that it names. Before, it left the opposite way. To keep the earlier movement, use the name with the other word.
- `lr-heatmap`: `cellGapX`, `cellGapY` and `cellRadius` are `undefined` until you set them, instead of 1, 1 and 0, and `undefined` or a removed attribute unsets them again. An unset gap is painted as before. Read `heatmap.cellGapX ?? 1` where you calculate with it.
- `lr-heatmap`: with `row-label-width="auto"` or `col-label-height="auto"` and only blank labels, no space is kept for the labels. It was at least 60px wide or 20px high.
- `lr-heatmap`: with `matrixSource`, the keyboard cursor stays visible on a selected cell, and cells without data have a border in forced colors.
