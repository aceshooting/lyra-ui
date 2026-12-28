---
"@aceshooting/lyra-ui": patch
---

Charts report and count what they show.

- `lr-chart-3d` with `engine="webgl"`, `lr-chart` and `lr-box-plot` ignore a click on the plot while new data still waits to be drawn. Before, such a click could select a point of the new data.
- The arrow keys and Enter on the canvas of `lr-chart` and `lr-box-plot` leave out hidden series and slices. They stay in the table and in the CSV export.
- A legend button of `lr-chart` or `lr-box-plot` works before the plot is on the screen for the first time.
- `stack-totals` of `lr-chart` no longer counts series of type `band`, and a band never stacks, even with its own `stack`.
- `lr-chart` with only `labels` in `config.data` keeps the values of a sampled plot, and the lower bounds of bands in the table and the CSV export.
- `lr-chart` with `sampling="none"` and a `sync-group` shares every bar and point it draws.
- `lr-chart` with `index-axis="y"` and `zoom-axis="y"` brings the categories that sampling left out back into the plot and the table when you zoom in.
- `--lr-chart-3d-control-hover-bg` also paints the selected row of `lr-chart-3d` under the pointer.
- `preloadCharts()` reports the features that you asked for, also when you change the options object while it loads.
- A vertical `lr-timeline` with `scale="time"` and more than 128 items makes room for a tall item anywhere on the axis.
