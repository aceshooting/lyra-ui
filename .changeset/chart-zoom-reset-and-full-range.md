---
'@aceshooting/lyra-ui': patch
---

A zoomable chart no longer says that it is zoomed when it shows its full range: after a reset or new data within a quarter of a second of a wheel zoom, and after zooming out completely, there is no late `lr-zoom` event with the old state and no reset button. Charts work with `chartjs-plugin-zoom` 3.1.
