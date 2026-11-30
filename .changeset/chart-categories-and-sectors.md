---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

Compared with 33.8.1, the standalone Lite Chart entry grows from 76,828 to 79,896 gzip bytes. Importing all registrations adds 10,135 gzip bytes across this release. The four initial loader entry graphs change by at most nine gzip bytes.

Two quick Chromium comparisons with 33.8.1 produced matching results and work counters for all 15 workloads. In the first run, sorting 10,000 table rows took 1.8 ms longer at p95 during the update phase, and assigning 1,000 Chart.js points took 3.1 ms longer during the same phase. Both phases stayed below the threshold on repeat. Filtering 10,000 table rows took 3.3 ms longer at median paint in the repeat. The total time through paint for both table operations stayed within 0.2 ms of the baseline across both runs.

The runs flagged two distinct sets of five timing measurements. The first run also flagged document-library filter paint at p95 and two no-op timings for select metadata. The repeat flagged Chart.js label-only settling and two no-op timings, plus p95 update time for 1,000 select options. The separate A/B benchmark passed for button creation, data-grid assignment, and virtual-list assignment, with all three 95% intervals including zero.
