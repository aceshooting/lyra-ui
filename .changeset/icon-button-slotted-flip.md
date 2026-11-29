---
"@aceshooting/lyra-ui": patch
---

`lr-icon-button`'s `flip` (including the direction-aware `flip="rtl"`) and `rotate` now also transform slotted custom icon content — an `<svg>`, an `lr-icon` or bare geometry — through the wrapper that holds the default slot, so an icon-only button with its own directional glyph mirrors under right-to-left without app code. A glyph rendered from `icon`/`src` is still transformed once, by the nested `lr-icon`.
