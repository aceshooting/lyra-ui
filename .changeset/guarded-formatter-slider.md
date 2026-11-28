---
"@aceshooting/lyra-ui": patch
---
`lr-slider` keeps its numeric `aria-valuetext`, tooltip and formatted readout when `valueFormatter` or `tooltipFormatter` throws, instead of failing the render.
