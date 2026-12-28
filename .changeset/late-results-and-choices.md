---
"@aceshooting/lyra-ui": patch
---

- `lr-style-panel`: retrying a failed reset keeps every choice made since. A style pick whose stylesheet loads after the panel moved to another document no longer changes or reports anything there, and a failed pick is forgotten with the move.
- `lr-tour`: a step whose distance, placement or padding changes while its positioning code loads still takes focus, and the tour ends with `unavailable` when that code cannot be loaded. Before, an invisible step could block the page. A tour that was open before its `steps` arrived sends `lr-after-show` and `lr-after-hide`.
- `lr-transfer-manager`: the overall percentage is exact: 29 of 100 bytes is 29%, no longer 28%. A finished transfer whose own `statusText` is removed is announced with the words that replace it.
- `lr-copy-button`: a click right after a new `value`, `from` or `valueProvider` reports the result of that copy.
- `lr-diff-view`: in `layout="split"`, a highlight button no longer shifts one side against the other. A windowed split diff names the old and new side of each cell, and the cells have the part `side`. Text over the limits is refused without splitting all of it first.
- `lr-mention-popover`: a click on a row of a closing list, or on a row that is no longer offered, selects nothing. `lr-mention-close` stays silent when a `lr-mention-select` listener closes the list.
- `lr-export-button`: an export that the application takes over clears an earlier error also when it sets `loading` at once. Opening and closing the menu in one step sends no event and cannot open it. A format at any place of a sparse list is offered. `size` and `appearance` accept `undefined` again under `exactOptionalPropertyTypes`.
- `lr-icon`: a page whose `<base>` points to another origin can use sprite sheets of its own origin.
- `lr-counter`: a new `duration` that the date or `direction="up"` leaves unused no longer resets the running time or a pause.
- `lr-number-ticker`: value changes during the delay no longer start the delay again.
- `lr-random-content`: a sequence that wraps is returned, reported and announced in the order it is shown.
- `lr-element-picker`: Enter or a click no longer picks a highlighted element that was excluded since.
- `lr-intersection-observer`: a new `threshold` takes effect also when the array of the former one was changed.
- `lr-json-viewer`: copying a row with the key `toolbar` no longer marks the button for the whole document as copied. Cleared data is released.
- `lr-retrieval-results`: a long metadata key wraps inside its row.
