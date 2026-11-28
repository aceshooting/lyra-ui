---
"@aceshooting/lyra-ui": patch
---
`lr-pdf-viewer` no longer answers `getPageText()`, `goToPage()`, `getOutline()` or `renderPageThumbnail()` from the previous document after `src` changes and before the new one loads.
