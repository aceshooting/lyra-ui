---
"@aceshooting/lyra-ui": patch
---

- Disabled controls are dimmed once. The rows, search field and buttons of a disabled `lr-transfer-list`, the days, fields and time inputs of `lr-date-picker`, the send button of `lr-chat-composer`, the buttons of `lr-token-input` and the toggle of a disabled `lr-org-chart` card were dimmed twice.
- With forced colors, disabled buttons and fields, and every other disabled part that shares the library's disabled style, use the gray of the system at full opacity, also for the text inside them and with `appearance="link"` or `appearance="accent"`, among them `lr-transfer-list`, `lr-tree-select`, `lr-input`, `lr-select`, `lr-button`, `lr-card` and `lr-details`. A disabled value of `lr-rating` stays dimmed, because gray already draws its empty stars.
- `lr-dialog` and form controls with an external `<label>`: a line break and a block, flex, grid, list or table box in the heading or label separate the words of the name, and an SVG `<slot>` in it no longer stops the update.
- `lr-markdown-editor` and `lr-mention-popover`: `selectionRect()` and the popup are at the caret with `wrap="off"`, next to a scrollbar and with a changed word break.
- `createWidgetDocument()` reads an optional field set to `undefined` as absent, as `lr-widget-renderer` does.
