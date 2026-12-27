---
'@aceshooting/lyra-ui': patch
---

Server-rendered `lr-dialog` and `lr-drawer` now display buttons in the `header-actions` slot before JavaScript runs, even when the buttons are the only header content.

Both components also handle a form used as a heading or label when its controls have names such as `getAttribute` or `getRootNode`.
