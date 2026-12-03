---
'@aceshooting/lyra-gen': patch
---

`lr-gen-view` now retries a catalog component whose load failed when the next document arrives or
the view reconnects, instead of showing the load failure until the catalog is replaced. Rendering
and `lr-gen-ready` no longer stall in a page that delivers no animation frames, such as a hidden tab
or an undisplayed frame.

`lr-gen-devtools` now follows scrolling and resizing in the window of the document it is
connected in, so its highlight stays aligned inside an iframe or a popup window.
