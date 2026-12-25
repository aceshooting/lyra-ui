---
"@aceshooting/lyra-ui": patch
---

- A closed `lr-tooltip` reads no styles when it mounts: it looks for the control inside its trigger, and reads its own content, when the trigger takes focus or the tooltip opens. Every `lr-copy-button` contains one. Until then the hidden popup keeps the `tooltip` role, also for content with controls; it becomes a `dialog` in the update that opens it. The tooltip listens for presses only while `trigger` contains `click`, and to its popup only while that is shown.
- `lr-select`, `lr-combobox`, `lr-locale-picker`, `lr-dropdown`, `lr-menu`, `lr-copy-button`, `lr-confirm-bar`, `lr-tab-group` and `lr-flag` no longer create text nodes for the line breaks of their templates.
- `lr-tab-group` binds its scroll buttons once the tab strip first overflows.
- `lr-heatmap` no longer lays the page out again before each repaint, and `lr-app-rail` measures itself only for a resize that took place and places a new resize handle once.
