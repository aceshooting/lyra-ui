---
"@aceshooting/lyra-ui": minor
---

`lr-scatter-chart` can color points by a third numeric variable. Give points a `colorValue`, then
set `color-scale="sequential"` or `"diverging"`. Points are painted from the live
`--lr-color-chart-sequential-*` or `--lr-color-chart-diverging-*` tokens. The domain is automatic
or explicit (`color-min`, `color-max`), with an optional `color-midpoint` and `color-steps`
quantisation. A labelled color bar is rendered below the plot. It is accessible, locale-formatted
and mirrored in right-to-left layouts.

The color value also appears in the tooltip, data table, keyboard announcement and CSV export,
formatted through `formatter` with `statistic: 'color'`.

New `selectedPoints` and `pinnedPoints` properties draw persistent solid and dashed rings around
points by `id`. The ring colors and widths are tokens. The data table and keyboard announcement
name each point's state.
