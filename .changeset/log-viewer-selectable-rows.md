---
'@aceshooting/lyra-ui': major
---

Breaking: `lr-log-viewer` rows are now `<div>` elements instead of `<button>`, and `aria-expanded` moved from `[part="row"]` to the new `[part="expand-button"]` disclosure button so row text can be selected.

Added: `lr-log-viewer` shows dates, deeper details and selectable text.

- `timestamp-format="datetime"` adds the date to the timestamps and the copied text. A timestamp is now a `<time>` element with the exact moment in `datetime`.
- `max-field-depth` and `max-field-rows` set how much of nested `fields` the details show.
- The text of a row can be selected. The details have their own disclosure button, `[part="expand-button"]`, and the message is no longer part of a button's name. A click, Enter or Space on the row works as before; `[part="row"]` is now a `<div>`, and `aria-expanded` is on the disclosure button.

Fixed:

- With `wrap`, a long source name wraps, and a message without enough room starts on its own line instead of shrinking to nothing.
- Line breaks inside a string value are visible in the details.
- A value cut at the depth limit no longer hides the contents of the values after it.
- Copy and export include every item of a long array instead of the first 200.
- The time and the source of a row keep enough contrast while the pointer is over it.
