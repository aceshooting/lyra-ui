---
'@aceshooting/lyra-ui': minor
---

Add experimental `lr-data-view` to display one dataset as a table, bar chart or pie chart. The header offers the views supported by the data. A value-column picker appears when multiple columns suit the active chart. Pie charts accept additive, non-negative values and group the smallest slices into a localized “Others” slice.

Download the underlying data as CSV or as a typed Excel workbook with the optional SheetJS peer. Chart views also offer SVG and PNG. PNG export waits for the chart to finish rendering when a synchronous snapshot is unavailable. Failed downloads show a localized error and emit `lr-export-error`.

Applications can intercept `lr-data-view-change-request` and `lr-data-view-column-change-request` before a change takes effect. The component announces committed view changes and localizes the controls and export formats.
