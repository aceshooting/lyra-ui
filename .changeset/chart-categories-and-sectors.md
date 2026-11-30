---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

Compared with 33.8.1, the standalone Lite Chart entry grows from 76,828 to 79,896 gzip bytes. Importing all registrations adds 10,135 gzip bytes across this release. The four initial loader entry graphs change by at most nine gzip bytes.

Two quick Chromium comparisons with 33.8.1 produced matching results and work counters for all 15 workloads. Document-library filtering took 7.6–8.0 ms longer at p95 in the paint phase, and filtering 10,000 table rows took 1.9–4.7 ms longer at p95 in the settling phase. For the table filter, p95 total time through paint went from 30.9 to 47.2 ms in the first run and from 56.7 to 47.2 ms on repeat. Its median total stayed within 0.2 ms of the baseline in each run. The table and document-library renderer modules match 33.8.1 byte for byte. Their production entry graphs differ in two generated English string modules and drop two warning modules. The measurements leave the source of the phase differences unresolved.

Other threshold crossings occurred in one run each. They included table sort update and no-op timing, Chart.js assignment update and settling, and metadata updates for 1,000 select and combobox options. The separate A/B benchmark passed for button creation, data-grid assignment, and virtual-list assignment, with all three 95% intervals including zero.
