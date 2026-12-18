---
"@aceshooting/lyra-ui": patch
---

A seven-sample Chromium comparison with 37.0.0 flagged a slower median update when sorting 10,000 rows (5.2 to 7.1 ms) and higher p95 update times for dataset selection and chart assignment. With seven samples, p95 is the slowest sample. Two longer comparisons reversed the run order to check for timing variation. Across 100 samples per version the sort median moved from 15.75 to 16.1 ms, selection p95 from 4.1 to 3.9 ms and chart p95 from 39.7 to 40.6 ms. None of those changes met both regression thresholds of 15% and 1 ms in the combined measurements.

A second seven-sample comparison flagged different operations. Across four longer runs with 140 samples per version, the p95 update for a 5,000-item queue rose from 35.2 to 36.4 ms. For 10,000 rows, median repaint time rose from 9.8 to 10.2 ms when assigning unchanged data and from 10.05 to 11 ms when filtering. All three increases stayed below 15%.

In those four runs, two operations on 10,000 rows did exceed both thresholds at the 95th percentile. Assignment rose from 29.1 to 34.1 ms, including an increase from 0.4 to 2.9 ms while waiting for updates to settle. Filtering rose from 49.7 to 58.5 ms. Assignment exceeded both thresholds in two of the four runs and filtering in one. Median times changed by less than 0.5 ms for both operations.
