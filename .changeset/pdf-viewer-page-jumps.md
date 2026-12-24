---
'@aceshooting/lyra-ui': patch
---

- `lr-pdf-viewer` lands on the requested page when `goToPage()`, `page`, `nextPage()`, a search or an anchor moves it while the pages are still loading, and it no longer moves back or forward by itself while you scroll. A page that does not fit the view is now shown from its top.
