---
'@aceshooting/lyra-ui': minor
---

Keep chart legend selections across reordering with `datasetKeys` and `datumKeys`. Use stable IDs alongside translated or repeated labels, restore selections with `hiddenDatasetKeys` or `hiddenDatumKeys`, and read the complete keyed preference from the existing visibility request and change events.

Keyed chart legends and fitted slider labels are loaded with the corresponding controls in generated views. Lazy JavaScript measures 925,098 raw and 274,400 gzip bytes in gen-view and 1,119,575 raw and 324,142 gzip bytes in chat-composition. The four exceeded ceilings advance to 64-byte boundaries.

Two seven-sample Chromium comparisons with 33.10.0 flagged different median timings. In the first, the 5,000-item ingestion queue’s wait for two animation frames rose from 19.1 to 31.8 ms and total time from 31.0 to 47.5 ms. On repeat, its total fell from 46.5 to 30.5 ms. The first run also saw a 3.5 ms increase in both frame wait and total for a 10,000-row table no-op, and a 3.8 ms increase in frame wait for a 1,000-point chart. Chart total time moved by less than 1 ms in both runs.

On repeat, filtering 10,000 table rows took 46.5 ms versus 30.4 ms, including increases of 2.0 ms for the update, 4.4 ms for settling and 7.4 ms for frame wait. Both builds recorded samples near 30 and 47 ms. Updating 1,000 options took 1.1 ms longer in `lr-select` and 1.2 ms longer in `lr-combobox`. Their median totals moved by at most 0.2 ms. Neither run showed a material p95 slowdown. Render counts and formatter calls matched in every paired sample.
