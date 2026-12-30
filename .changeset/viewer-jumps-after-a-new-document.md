---
'@aceshooting/lyra-ui': patch
---

`scrollToAnchor()` and `search()` right after you set a new document no longer act on the former one. `lr-email-viewer` and `lr-calendar-viewer` (also with new `events`) now wait for the new content. `lr-document-compare` no longer drops a jump that follows a change of its view, versions or `anchor`, and that jump wins over the older `anchor`. A jump that was still looking for its place when `src` or `events` changed now ends in `lr-calendar-viewer`, `lr-contact-viewer`, `lr-html-viewer` and `lr-svg-viewer` instead of moving the new document, and in `lr-geojson-viewer` also after invalid `data`.
