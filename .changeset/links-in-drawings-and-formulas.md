---
"@aceshooting/lyra-ui": patch
---

Links inside SVG drawings and MathML formulas follow the same rules as other links. The `links` setting of the document, notebook and OpenAPI viewers covers them, and `internal-link-prefix` of `lr-markdown` routes them through `lr-link-activate`. With `without-images`, SVG elements other than links no longer load other files; `#fragment` references keep working.
