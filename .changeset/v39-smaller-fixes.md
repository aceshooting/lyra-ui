---
"@aceshooting/lyra-ui": major
---

Smaller fixes in charts, data views, conversations and dialogs.

Changes that can need an edit in your application:

- `lr-json-schema-viewer`: `JsonSchemaNode` now has the type of what the viewer already accepts. Every sub-schema (`properties`, `patternProperties`, `$defs`, `definitions`, `items`, `oneOf`, `anyOf`, `allOf`, `not`, `if`, `then`, `else`) can be a boolean, and `schema` can be set to `true` or `false`. TypeScript code that reads a sub-schema must handle a boolean.
- `lr-chat-viewport`: with a slotted `lr-virtual-list`, a transcript with `unreadStartIndex` opens at its first unread row, as it already did without a virtual list. Leave `unreadStartIndex` unset to open at the end.
- `lr-data-grid`: a row whose column has a `formatter` is now exactly as high as `--row-height`; it was one pixel higher. Content that needs more room still makes the row higher.
- `lr-time-strip`: `--lr-time-strip-segment-separator` is drawn only between two segments that touch, no longer after the last one or before a gap.

Fixes and additions:

- `lr-dialog`, `lr-drawer` and the other surfaces that return focus: when the opener was removed while the surface was open, focus goes to the control that took its place, else to the nearest one around it. It was lost.
- `lr-lite-chart`: on pie and doughnut charts a `formatter` receives `percentage` for the plot, the table and the spoken text too, not only for the legend.
- `lr-agent-workspace`: new `fenceRenderers`, forwarded to the Markdown of every message.
- `lr-data-grid`: `scrollToIndex()` called right after `--row-height` changed goes to the row you asked for. It stayed at the old position when rows had measured heights.
- `lr-data-grid`: new column option `cellAlign(row)`, which aligns single cells in a column that mixes texts and numbers.
- `lr-tree`: an expand or collapse that is in progress when the tree passes 500 nodes still sends its `lr-after-expand` or `lr-after-collapse`.
- `lr-sparkline`: a `values` list that fails when it is read a second time no longer breaks rendering.
- `lr-message-actions`: `lr-feedback-withdraw-request` is documented as cancelable, which it always was.
