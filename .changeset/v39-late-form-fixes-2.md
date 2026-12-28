---
"@aceshooting/lyra-ui": patch
---

- `lr-rating`: a rating that a `lr-change-request` listener made impossible, for example with a smaller `max`, is dropped without `lr-input`, `lr-change` or `lr-activate`.
- `lr-knowledge-base`: a summary whose counts cannot fit into the sources outside the page shows the load error instead of impossible totals.
- `lr-search-query-input`: a word before a colon with more than 128 characters is text, so it stays in `value` and in the form. A long key no longer hides the value and the remove button of its token.
- `lr-slider`: a long value beside the track wraps inside the control.
- `lr-time-range`: handles always move in the direction of the value, also on the first step from an end, and their hit area stays inside the control.
- `lr-checkbox` keeps its invalid border under the pointer.
- `lr-select`: the documentation says that `selectedOptions` has no entry for a value without a matching option. Read such a value from `value`.
- `FormErrorSummaryController` clears its errors when only the second of two resets is canceled, and when a reset listener disconnects it. After a reset, `onChange` runs just after `form.reset()` returns, or in a task after a click on a reset button, no longer inside the call.
- Dropping a folder together with files no longer adds the folder itself as a file on systems where a folder has a size.
- `findUnscopedThemeInputs()` also reports a form with a field named `style`.
