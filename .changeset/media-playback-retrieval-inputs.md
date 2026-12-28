---
'@aceshooting/lyra-ui': patch
---

Sequence playback respects restarts from step listeners and keeps time accurately when switching between index and time modes. Playlist rows select the intended video even when the list changes during activation. Video previews follow horizontal scrolling and avoid duplicate thumbnail requests on reconnect. Zoomable frames release references to previous documents.

Retrieval views render their empty states when data is initially undefined. Filtering the node palette from its search field skips a scan of the previous options.
