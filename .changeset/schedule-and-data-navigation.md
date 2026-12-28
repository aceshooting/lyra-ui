---
"@aceshooting/lyra-ui": major
---

- Moving a short event in `lr-scheduler` now keeps its duration, even when it takes less than one slot. Use the requested start and end when saving a move. Creating and resizing still require a full slot. Moves also preserve elapsed time when the clocks go back and the end reads earlier than the start.
- Changing the scheduler view, date or time zone cancels a press or drag on the previous view.
- `lr-gantt` honors jumps on first render and commands sent with new tasks. Keyboard navigation and reassignment keep the focused bar in view even when several bars overlap.
- `lr-gantt` and `lr-kanban` keep visible rows and cards in view after filtering or showing a hidden panel.
- `lr-kanban`, `lr-radial-bar` and `lr-org-chart` report omitted data. Boards with missing columns or lanes prevent moves.
- `lr-heatmap` clears the previous picture after a failed matrix read. Its accessible selection now matches the visible selection on calendar gaps.
- `lr-pagination` keeps the supplied offset in control when the page size changes after hydration.
- `lr-pivot-table` refuses moves into a full field list without losing the field.
- `lr-knowledge-base` shows a notice if a row badge or menu fails to load and clears it after recovery.
