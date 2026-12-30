---
'@aceshooting/lyra-ui': patch
---

`lr-style-panel` with `layout="launcher"`: icon buttons in the `end` slot get the size of the built-in buttons when a surrounding element sets `--lr-icon-button-size-scope`. They always got the touch-target minimum before. A control of your own in that slot that reads this token now gets a value only when you set a size, around the panel or with `--lr-style-panel-launcher-size`.
