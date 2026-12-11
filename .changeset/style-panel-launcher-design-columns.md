---
"@aceshooting/lyra-ui": minor
---

`lr-style-panel`'s `--lr-style-panel-columns` and `--lr-style-panel-column-min-inline-size` now also lay out the design dialog of `layout="launcher"`, with the reset button and the design actions spanning every column; unset, the dialog keeps its single column. The new `--lr-style-panel-dialog-max-inline-size` token sets the dialog's maximum inline size and defaults to the popover's existing cap, so raise it with the column count to make room for the columns.
