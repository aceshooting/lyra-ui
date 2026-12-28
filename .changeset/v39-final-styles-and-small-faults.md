---
"@aceshooting/lyra-ui": patch
---

- `lr-bar-list`: with `hint-mode="tooltip"`, a click on the label text reaches the row's link or selection button. The hint opens while the pointer is over the label, so it does not cover the next row when you point elsewhere on the row.
- `lr-calendar`: in the month view the days keep their minimum target size and never overlap; a calendar that is too narrow, such as one with week numbers on a phone, scrolls the weekday names and the days together. A wider one does not clip day content that reaches below the last week.
- `lr-context-meter`: bands stay inside the track when many of them are zero or very small. In forced colors, toned bands and arcs and a selected legend row with a custom background use system colors.
- `lr-data-grid`: with `striped`, a selected, hovered or pressed row looks the same on every row, and a grid inside another grid's row does not take the fill of that row. `--border-color`, `--header-background` and `--transition-duration` count when they are set on a part.
- `lr-virtual-list`: `--lr-virtual-list-sticky-header-offset` counts when it is set on `::part(sticky-group)`, also in `em`.
- `lr-map`: the legend keeps its edges and its height limit while picking, drawing or the scene panel is on. Legend patterns are centered in right-to-left pages and stay visible in forced colors.
- `lr-map`: in forced colors the icons of the zoom, compass and location controls stay visible, a focused pressed control shows its focus ring, and a disabled pressed one no longer looks selected. The pressed color of these controls is mixed from `--lr-map-control-hover-bg`.
- `lr-media-card`: the open button of a video stays inside a very narrow card.
- `lr-app-rail`: an auto-hiding rail follows the pointer directly while it is resized.
- `lr-breadcrumb-item`: the target stays at least 24px when a theme makes `--lr-icon-button-size` smaller.
- `lr-dashboard-grid`: a colliding cell keeps its collision outline under the pointer.
- `lr-command-palette`: a command icon of `0` is shown; `true` no longer shows as text.
- `lr-agent-eval-dashboard`: the note about metrics without a card appears only when there are some, and counts the card of the active metric.
- `lr-task-list`: a finished or waiting subtask no longer spins or takes the color of its running parent.
- `lr-code-block`: a very long `language` is shortened instead of pushing the copy button out of the header.
- `lr-markdown` and `lr-markdown-core`: a wide display formula can be focused and scrolled with the keyboard.
