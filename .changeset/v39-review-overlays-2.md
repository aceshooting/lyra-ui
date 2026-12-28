---
"@aceshooting/lyra-ui": patch
---

- `lr-action-bar`: a text field keeps its own Tab stop, so the keyboard reaches every action next to it.
- `lr-alert`: the promise of `toast()` settles when the alert moves to another toast region, and an open alert that waited in a full region counts down again.
- `lr-callout` and `lr-dialog` follow a heading `role` that is added or removed in place. `lr-dialog` puts its body in the Tab order when text assigned directly to it grows.
- `lr-context-menu`: `showAt()` before the first render opens the menu, and the menu closes when its anchor, moved into another shadow root, scrolls away.
- `lr-chip`: a toggleable or removable chip with a `--lr-chip-height` below `--lr-icon-button-size` keeps the room of its target around the pill, so stacked targets no longer overlap.
