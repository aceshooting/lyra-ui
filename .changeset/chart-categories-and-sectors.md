---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

Compared with 33.8.1, the standalone Lite Chart entry grows from 76,828 to 79,896 gzip bytes. Importing all registrations adds 10,135 gzip bytes across this release. The four initial loader entry graphs change by at most nine gzip bytes.
