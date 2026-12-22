---
'@aceshooting/lyra-ui': patch
---

Smoother interaction with much content on the page:

- Panning or zooming `lr-flow-canvas` and dragging the divider of `lr-split-panel` no longer restyle everything inside them on every frame.
- Charts with calendar axes, calendars, date pickers and pivot tables that use a `time-zone` remember its offsets instead of asking the browser for each date again.
