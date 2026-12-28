---
'@aceshooting/lyra-ui': patch
---

Data components keep, copy and add up data correctly in more cases:

- `lr-data-grid`: undo, redo and an open editor no longer write into another row after `rowKey` changed.
- `lr-data-grid`: group sums and means of large numbers no longer collect rounding errors. For example, 9,000,000,000,000,000 + 1 − 9,000,000,000,000,000 is 1.
- `lr-data-grid`: copying a block whose last row is one empty cell keeps that cell, so pasting it no longer fills the target with the cell above.
- `lr-data-grid`: a select editor tells options such as `1` and `'1'` apart, both when it shows the value and when it writes the choice.
- `lr-data-grid`: when a listener replaces the rows during a click, key press or context menu request, the event belongs to the row that was on screen, or to none if that row is gone.
- `lr-condition-builder`: `lr-input` always carries the full value. With very many selected options its detail was `null`.
- `lr-condition-builder`: a new condition or group never gets an id that a restored value already uses, which dropped the restored one.
- `lr-condition-builder`: a value bound before `max-depth`, `max-conditions` or `fixed-combinator` in the same template keeps its groups and conditions.
- `lr-calendar`: from a month outside `min` and `max`, the navigation button toward the range opens the nearest allowed month. Before, both buttons could be disabled.
- `lr-calendar`: focus stays on the same event when events with the same day and title change their order.
- `lr-choropleth`: overlapping polygons of one region stay filled where they overlap.
- `lr-context-meter`: `aria-valuenow` no longer exceeds `aria-valuemax` for very large totals.
- `lr-bar-list` and `lr-category-bar` show and announce a notice in the new part `limit` when entries beyond the first 10,000 were left out.
