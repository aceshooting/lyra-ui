---
"@aceshooting/lyra-ui": patch
---

`lr-lightbox-item` now loads the `srcset` candidate it documents when `src` is also set; `src` stays the link target and the fallback. `lr-section-nav` reads its sticky inset through its own document's window.
