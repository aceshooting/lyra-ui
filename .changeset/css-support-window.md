---
'@aceshooting/lyra-ui': patch
---

The glass surfaces no longer guard their colours with `@supports (color: color-mix(...))`: Chrome 120, Firefox 125 and Safari 17, the oldest supported versions, all have `color-mix()`.
