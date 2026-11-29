---
"@aceshooting/lyra-ui": patch
---

`lr-file-input` recognizes `File` objects from DOM implementations without brand-checked accessors (happy-dom, jsdom) through the element's own and the global realm's `File` constructor, so selection, form restore and `relativePathOf(file)` work in those test environments; `relativePathOf(file)` also reads the path of any well-formed file-like object instead of returning `''`.
