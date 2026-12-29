---
"@aceshooting/lyra-ui": minor
---

`lr-chat-composer` can keep its toolbar on one row and its chips beside the draft.

- `toolbar-overflow="collapse"` first shows toolbar buttons that have an icon without their label, then moves trailing controls that still do not fit into a popup behind a "More" button. The controls stay the same elements, and Send and Stop are never moved.
- `chips-placement="inline"` puts the chips beside the draft while all of them fit, and together above it otherwise.
- `--lr-chat-composer-textarea-padding-inline` and `--lr-chat-composer-textarea-line-height` set the side padding and the line height of the draft.
- `lr-button` and `lr-toggle` with an icon in `start` show only the icon while they have a `data-compact` attribute. The label stays the accessible name.

Without these settings nothing changes.
