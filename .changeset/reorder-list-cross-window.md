---
'@aceshooting/lyra-ui': minor
---

`lr-reorder-list`: a `controlled` list can now render one window of a longer sequence and still move
its edge rows into the neighbouring window. `has-previous` and `has-next` keep the edge row's move
control and Ctrl/Cmd+Arrow enabled toward rows the list does not render; such a move emits
`lr-reorder-request` with the moved row's `value` and `crossWindow` (`'previous'` or `'next'`), and
once the host shows the window that now holds the row, the list returns focus to it and announces
its position. `window-start` offsets the emitted indexes and the announced position to the whole
sequence, and `total-count` supplies the announced total; without it a windowed list announces the
position alone through the new `reorderItemMovedPosition` string. Lists that set none of these
behave exactly as before.
