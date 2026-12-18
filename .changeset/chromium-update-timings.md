---
"@aceshooting/lyra-ui": patch
---

A seven-sample Chromium comparison with 37.0.0 flagged a slower median update when sorting 10,000 rows (5.2 to 7.1 ms) and higher p95 update times for dataset selection and chart assignment. With seven samples, p95 is the slowest sample. Two longer comparisons reversed the run order to check for timing variation. Across 100 samples per version the sort median moved from 15.75 to 16.1 ms, selection p95 from 4.1 to 3.9 ms and chart p95 from 39.7 to 40.6 ms. None of those changes met both regression thresholds of 15% and 1 ms in the combined measurements.

Four full Chromium comparisons with 140 samples per version found slower 95th-percentile times for 10,000 rows. Assignment rose from 29.1 to 34.1 ms, including an increase from 0.4 to 2.9 ms while waiting for updates to settle. Filtering rose from 49.7 to 58.5 ms. Assignment exceeded both thresholds in two of the four runs and filtering in one. Median times changed by less than 0.5 ms for both operations.
