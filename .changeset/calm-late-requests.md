---
'@aceshooting/lyra-ui': patch
---

A request that waits for an update or for code no longer acts after something newer has replaced it. Focus moves in charts, flow canvases, logs, comment threads, API references, mention lists and parameter forms leave the focus alone once the user or a listener has moved it. A menu or drawer that is still loading stays closed after a click elsewhere, Escape or a change of its capabilities. `lr-style-panel` drops a pick whose stylesheet arrives after the panel was disabled, even for a moment, and keeps no failure from the time it was out of the page. In a 3D graph and in document viewers, a newer camera or anchor call replaces an older one that is still waiting, a jump of `lr-document-compare` does not act on versions that replaced the compared ones, and `snapshotPng()` of `lr-chart` rejects if the chart was removed meanwhile.
