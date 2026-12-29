---
'@aceshooting/lyra-ui': patch
---

`lr-menu`, `lr-menubar`, `lr-table` and the arrow-key lists inside other components pass over items that CSS hides with `display: none` or `visibility: hidden`. Such an item no longer takes the tab stop, and arrow keys no longer stop at it. Hiding an item this way also closes its open submenu.
