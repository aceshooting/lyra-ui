---
"@aceshooting/lyra-ui": patch
---

- `lr-checkbox`, `lr-radio`, `lr-switch` and `lr-callout` accept content with an SVG element named `slot`.
- A name taken through `aria-labelledby` leaves out what a visible target hides, and the buttons of `lr-chip` and `lr-tag` follow changes of that target.
- `lr-callout` and `lr-empty` announce the first reveal of content that a stylesheet hid when they were added.
- `lr-model-select` and `lr-voice-picker` ask once to open or close when a listener repeats the request, and no longer select an option that a `lr-change-request` listener has just disabled or removed.
- `lr-spreadsheet-viewer` finds a sheet whose quoted name in a cell range contains an apostrophe.
- A form with a field named `id` can be assigned to the `form` property of a control, and `allDefined()` accepts a form with a field named `nodeType`.
- Assigning a list again and again while an entry with a date stays in it, as in `lr-transcript-feed`, no longer keeps every earlier list in memory.
