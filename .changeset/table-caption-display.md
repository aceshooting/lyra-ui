---
'@aceshooting/lyra-ui': minor
---

`lr-table` adds `caption-display` (`captionDisplay`), with the same `'visible' | 'hidden'` values as the form controls' `label-display`. `caption-display="hidden"` keeps the `caption` as the grid's accessible name and in the accessibility tree while taking it off screen and out of the layout, so a table inside a container whose header already shows the same title (such as `lr-widget`) no longer paints it twice. Blank, unsupported and removed values read as `'visible'`, the default, so existing tables are unchanged.
