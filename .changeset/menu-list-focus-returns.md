---
'@aceshooting/lyra-ui': patch
---

Keyboard focus is no longer lost when the element that holds it goes away. `lr-menu` takes the focus back when an open submenu or its row is removed: it goes to the row, else to the nearest item left. A row that moves to another menu together with the focus keeps it, and a submenu of a closing dropdown gives none back. A menu that was empty gives the focus to its first item as soon as it has one again. `lr-neighbor-list` keeps the focus on a row when the list becomes short enough to show without virtual scrolling.
