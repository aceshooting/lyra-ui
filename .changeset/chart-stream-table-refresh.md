---
"@aceshooting/lyra-ui": patch
---

`lr-chart` keeps the screen-reader table up to date during bounded streaming with `sync-group`. Assigning the current labels back before the next frame also preserves the pending canvas update.

Legend buttons ignore a click if a capture listener replaces the plotted data or its keys before the visibility request.
