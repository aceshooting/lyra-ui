---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

The standalone chart entry grows from 76,848 to 79,385 gzip bytes. Compared with 33.8.1, importing all registrations adds 5,250 gzip bytes across this release. The four initial loader entry graphs each grow by at most six gzip bytes.
