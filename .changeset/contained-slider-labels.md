---
'@aceshooting/lyra-ui': patch
---

Keep horizontal `lr-slider` mark labels inside the allocated track row in LTR and RTL. Thinning now accounts for the labels' fitted positions and gives the endpoints priority while ticks and handles stay at their numeric positions.

Fit `lr-time-strip` tick labels between adjacent positions so their text stays legible in narrow layouts. Truncated labels retain their full text for assistive technology and the native tooltip.
