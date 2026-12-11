---
'@aceshooting/lyra-ui': patch
---

- Cutting cells in `lr-data-grid` clears the editable cells from the copied range even when a formatter or copy listener moves the selection.
- `lr-signature-pad` ends a stroke when a pointer returns after a missed release. A new press can start another stroke even when the browser reuses the pointer ID.
- `lr-pptx-viewer` reads shared speaker notes once and preserves slide order. Presenter mode exits when a control inside the viewer takes over fullscreen.
- `lr-change-review` and `lr-permission-rules` restore focus to the last remaining row when multiple trailing rows disappear.
- Action popovers inside the `lr-style-panel` design dialog use their own width limits.
- `lr-tool-call-block` keeps a replacement call's disclosure state when a toggle request listener changes the call ID.
- Components retain a replacement collection supplied while the previous input is being read, including rows bound to `lr-data-view`.
- In the `lr-pivot-table` builder, plain Escape cancels a drag. A modified Escape or one already handled by another control leaves the drag active.
- `lr-image-editor` keeps a keyboard-drawn shape active while an input method handles a keystroke.
- Tabular viewers display the correct columns when switching between page scrolling and scrolling inside the viewer.
- Subagent Panel preserves focus moved outside the panel while a keyboard navigation update is pending.
- Chart PNG snapshots match the rendered SVG when bars have elliptical or percentage corner radii.
- An open `lr-map-anchor` that is moved back into a map keeps focus on the control the user focused elsewhere instead of moving it to its autofocus content.
- `lr-json-viewer` and `lr-xml-viewer` return matches from a search started before a tree source has finished loading.
