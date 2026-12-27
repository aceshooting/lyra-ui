---
"@aceshooting/lyra-ui": minor
---

`lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view`: `with-windowing` mounts only the rows near the viewport of content with more than 200 visible rows also while the page scrolls. Without it, nothing changes. Printing mounts every row in Chromium and Firefox; Safari was not verified.
