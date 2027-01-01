---
'@aceshooting/lyra-ui': patch
---

`lr-map` discards pending pointer positions when input is cancelled or disabled, even if the map is enabled again before the next frame. Picking the center with the keyboard no longer reports a selection if pick mode ends while the map projects the center.
