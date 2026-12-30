---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-docs": patch
---

The link rules now always judge the address that the browser opens, and count SVG references the way it resolves them. This applies to `lr-markdown`, the document, notebook, OpenAPI and ebook viewers, icons, and links pasted into the DOCX editor.

`lr-ebook-viewer`: SVG animations keep running for positions, sizes, transforms, plain colours, outlines, text size, blur, stroke widths, opacity, visibility and stop colours; animations of other attributes are left out. References in SVG drawings must be written plainly, as `url(#id)`; `var()` still works in `fill`, `stroke` and functions such as `blur(var(--size))`. The same now holds for `mask`, `clip-path`, `filter` and `backdrop-filter` in the `style` attribute of any other element; masks made of pictures and gradients stay.
