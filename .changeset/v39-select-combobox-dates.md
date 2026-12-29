---
"@aceshooting/lyra-ui": major
---

Fixes in `lr-select`, `lr-combobox`, `lr-date-picker` and `lr-date-input`.

Change that can need an edit in your application:

- TypeScript code that constructs an `lr-filter` event for `lr-combobox` passes `{ query, value }` in its detail, and `{ query, searchTerm }` for the `lr-search-change` of `lr-data-grid`. Listeners need no change.

Fixes:

- `lr-select` and `lr-combobox`: the promise of `show()` or `hide()` called before the first render resolves. It stayed pending.
- `lr-combobox multiple`: a selected empty value is submitted as soon as an option or source row with that value arrives, and no longer after it leaves.
- `lr-combobox`: `.defaultValue` bound before `.multiple` in a template keeps all its values, as in `lr-select`.
- `lr-date-picker`: `min-range` and `max-range` no longer disable days after a finished range without an end, such as `2026-03-16/`.
- `lr-date-picker`: editing a time of such a range keeps its open end and fires `change`.
- `lr-date-picker`: a preset button applies only the preset that it shows, not one that replaced it before the next render.
- `lr-date-input`: `appliedPreset` is `undefined` after other code writes a different `value`.
- `lr-date-input`: a value that your `input` listener writes while the calendar commits stays. The following `change` replaced it.
