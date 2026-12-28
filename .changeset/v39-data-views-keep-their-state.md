---
"@aceshooting/lyra-ui": patch
---

Pivot table, scheduler, org chart, log viewer and sparkline keep their data, selection and keyboard focus right in more cases.

- `lr-pivot-table` with many measures over many records or members no longer runs out of memory: past a fixed work limit the last measures are left out whole, with the note on hidden value columns. The totals that are shown stay exact, and the field builder keeps all measures.
- `lr-pivot-table`: a `sort` that a request listener assigns while the sorted measure is removed stays. Changing an aggregation keeps the `id`, `field`, `label` and `format` of a measure whose class defines them as getters. An accessor that throws is not called a second time.
- `lr-pivot-table` shows its record limit also when no record is left, and announces that a group stays open when `collapsedKeys` already holds 10,000 keys.
- `lr-scheduler` shows an event shorter than a slot with its own times, side by side only with events that really overlap it.
- `lr-scheduler`: turning `editable` off during a press no longer blocks the next one, and in the narrow layout the slot grid keeps its tab stop when an event key shows another day.
- `lr-org-chart` counts nodes past 10,000 in its limit notice and in `dataTruncated`. `focusNode()` before the first render opens the path to the node. The arrow keys reach the reports of a disabled manager, and a person who becomes enabled can be reached with Tab at once.
- `lr-log-viewer` applies `query`, `regex` and `levels` written in the same turn as a click or key in its toolbar. The selection stays on its entry when the filter changes and ends when the entry is hidden, and only one match of the active row has the part `match-active`.
- `lr-sparkline` skips accessor elements of `values`, as documented, instead of calling them.
- `lr-org-chart`: the card whose branch you open or close stays where it is on screen, with the pointer and with the keyboard. Before, it could move out of the view.
- `lr-log-viewer` keeps keyboard focus on its entry while you scroll it away or new entries push it out of view.
- Long lists in `lr-kanban`, `lr-gantt`, `lr-trace-tree` and `lr-span-waterfall` no longer take focus from the focused row and give it back while you scroll far away from it. `lr-gantt` no longer scrolls back to that row.
