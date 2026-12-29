---
'@aceshooting/lyra-ui': patch
---

- Dragging a time-range handle or pressing the track now follows the visible scale, including near either end and in right-to-left layouts.
- The new `lr-tree.revealNode(id)` opens the ancestors and focuses the row unless the user moved focus during the refresh.
- Editing outside the current Markdown selection no longer repeats an unchanged selection event.
