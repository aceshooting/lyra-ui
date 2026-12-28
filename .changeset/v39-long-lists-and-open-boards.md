---
'@aceshooting/lyra-ui': patch
---

- `lr-transcript-feed`: the text a reader scrolled back to stays in place while new entries arrive and the oldest ones leave the feed.
- `lr-chat-viewport` follows an `lr-virtual-list` whose code loads after the viewport.
- `lr-kanban`: long columns and lanes no longer look empty after another column or lane is hidden, moved or inserted, and they keep their scroll position.
- `lr-gantt`: the today line moves while the chart stays open, and the Today button and `T` go to the current day. Before, both kept the time at which the chart was opened.
- `lr-calendar`: in the year view, the navigation button toward the range between `min` and `max` opens the nearest allowed year. Before, it did nothing when that year was further away.
- `lr-data-grid`: fitting a column to its content, for example with a double-click on the resize handle, also makes a column narrower.
- `lr-email-viewer` lists the Cc recipients of an `.eml` message after the To recipients, as it does for `.msg` files.
