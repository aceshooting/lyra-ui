---
"@aceshooting/lyra-ui": patch
---

`lr-stat`, `lr-table`, `lr-tile-map`, `lr-time-strip`, `lr-timeline`, `lr-timeline-item`, `lr-todo-list`, `lr-tree`, `lr-tree-item`, `lr-treemap` and `lr-word-cloud` fix accessibility, layout, RTL and forced-colors gaps: a loading stat no longer exposes a stale unit or value; tables keep grid roles when stacked and stop taking focus back when an editor closes; tile maps draw every custom square with locale names and gain an `empty` part; time strips keep focus when emptied; timelines and items accept Dates from other windows and ignore invalid timestamps; tree keyboard and collapse-all focus recovery is more reliable; the todo list gains a `limit` notice part; and the word cloud repairs invalid attributes and keeps outlines visible inside its scrolling area.
