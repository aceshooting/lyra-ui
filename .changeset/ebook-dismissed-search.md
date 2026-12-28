---
"@aceshooting/lyra-ui": patch
---

`lr-ebook-viewer`: a search that is cleared or replaced while its match is still opening keeps the place shown before. The book used to end at the dismissed match. A search that replaces it is no longer called off by the late position reports of the book, and a failure on the way back is reported with `lr-render-error`.
