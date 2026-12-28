---
"@aceshooting/lyra-ui": patch
---

- A form with a field named like a member of its node, such as `contains`, `getRootNode`, `ownerDocument` or `nodeType`, no longer breaks focus handling, overlays, slot detection, names taken through `aria-labelledby`, reduced motion, 3D views, `setAnimation()` or `importNode()` of a scoped registry.
- `lr-select` and `lr-combobox`: a `show()` that reverses a `hide()` right after the first opening of a new element settles.
- `lr-chip` and `lr-tag`: the button name leaves out the remove and toggle buttons of a chip or tag that the label refers to, so two chips that name each other no longer build an ever longer name.
- `lr-code-block`: a line whose highlight was cleared while the code was highlighted is no longer marked when the block returns to plain text.
- `lr-drop-zone` and `lr-file-input` keep a file without a type that has the same name as a folder dropped with it.
- `lr-flow-controls`, `lr-flow-minimap` and `lr-flow-run-status` find a canvas that a scoped registry defines later, and wait for it once.
- `prepareLyraSeriesData()` with `maxTotalEntries` drops other samples of every series before the lowest or highest sample of one, in any order of the series.
- `FormErrorSummaryController` keeps its errors when any listener cancels the reset, not only one that was added earlier, and ignores a control that belongs to another form through its `form` attribute.
- `addEventListener('constructor', ...)` on a component no longer logs a warning about a removed event.
