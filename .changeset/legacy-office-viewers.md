---
'@aceshooting/lyra-ui': minor
---

`lr-docx-viewer` opens Word 97 to 2003 `.doc` files, `lr-pptx-viewer` opens PowerPoint 97 to 2003 `.ppt`, `.pps` and `.pot` files, and `lr-svg-viewer` draws `.emf` and `.wmf` metafiles and `.vsdx` and `.vsdm` Visio drawings. Each format has a small built-in reader that loads only when such a file is opened and needs no optional peer. The readers show text, pictures and basic layout; `lr-pptx-viewer` also draws the EMF and WMF pictures of `.pptx` slides; each viewer's documentation lists what is left out. `lr-document-viewer` picks these viewers by file type and extension.
