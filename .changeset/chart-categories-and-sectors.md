---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

The standalone chart entry grows from 76,848 to 79,385 gzip bytes. Compared with 33.8.1, importing all registrations adds 5,250 gzip bytes across this release. The four initial loader entry graphs each grow by at most six gzip bytes.

Two Chromium comparisons with 33.8.1 produced the same output and work counts across all 15 benchmark scenarios. When filtering 10,000 documents, the median wait for paint increased by 2.5–6.0 ms. End-to-end p95 increased by 2.7–15.7 ms (2.3–13.8%). The compiled document renderer and its styles were identical to 33.8.1.

In the second run, reassigning an unchanged chart label took 15.9 ms longer at p95, with the same median. Setting 1,000 options on a select or combobox increased the median wait for paint by 3.3–3.7 ms. Their median end-to-end times increased by at most 0.5 ms. The separate A/B benchmark passed.
