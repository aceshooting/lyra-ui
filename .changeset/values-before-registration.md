---
'@aceshooting/lyra-ui': patch
---

Three elements use values that were set before the element was registered. The accent popup of the `lr-style-panel` launcher shows its gemstones again, because `lr-swatch-picker` now loads them for items it received early. `lr-heatmap` and `lr-sequence-strip` load the data of a source that was set early; before, they stayed empty.
