---
"@aceshooting/lyra-ui": patch
---

`lr-pdf-viewer` `goToPage()` no longer resolves `false` for a navigation that succeeds slowly: the wait for the target page now extends while the list keeps scrolling (500 ms without progress, 10 s overall), so a long smooth scroll through a large document resolves `true`.
