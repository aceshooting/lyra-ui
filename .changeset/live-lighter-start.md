---
'@aceshooting/lyra-live': minor
---

`<lr-live-chat>` starts lighter: the dashboard view, the default catalog and the tool step list load with the first question instead of with the page, and each control loads when it is first shown.

`browserTransport()` and `serverTransport()` accept `catalog` as a function that loads it (new type `LiveCatalogSource`), called with the first turn that needs it.
