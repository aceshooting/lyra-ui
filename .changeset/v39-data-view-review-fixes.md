---
"@aceshooting/lyra-ui": patch
---

Fixes in the data components.

- `lr-log-viewer` finds plain search text anywhere in a long message or source. A regular expression still reads the first 4,096 characters of each.
- `lr-org-chart` makes room for cards that are taller than the standard height, so they no longer cover other cards.
- The former names of the public interfaces of `lr-gantt`, `lr-scheduler`, `lr-tile-map`, `lr-time-strip`, `lr-masonry`, `lr-barcode`, `lr-video`, `lr-notification-list` and `lr-openapi-viewer`, such as `GanttResource`, can be extended with `declare module` again.
- `lr-gauge` with `uncertain` and `lr-sparkline` with `fill-style="gradient"` take fill colors that are set through `::part(fill)`.
- A linked `lr-stat` shows the exact values of its breakdown rows while the card link has keyboard focus.
- Pressed cards of `lr-org-chart`, the `jump-to-latest` button of `lr-log-viewer` and the current page of `lr-pagination` keep a custom resting or hover color.
- The end handle of an `lr-scheduler` event shows hover and press.
- In forced colors, `lr-sequence-strip` stays inside a narrow container, a selected `lr-scheduler` slot keeps a visible focus ring, and the controls of `lr-pivot-table` and `lr-table` show hover and press.
