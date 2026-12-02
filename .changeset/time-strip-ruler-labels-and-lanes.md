---
'@aceshooting/lyra-ui': minor
---

Add packed lanes for overlapping `lr-time-strip` segments, centered interval annotations, and visible labels above or below the track for axis marks. Segments and kinds can set an edge color and add a labeled hatch over their fill. The hatch appears in the legend and remains visible in forced colors.

The additional time-strip rendering, keyboard navigation and optional empty axis bring the data bundle to 519,198 gzip bytes. The time-strip, clock playback and date field updates reach the registration bundles. Their exceeded gzip ceilings round up to 64-byte boundaries. These rendering changes and external command palette search bring the installed core bundle to 6,100,272 raw bytes across 12 files, an increase of 4,404 bytes.

In the first Chromium quick comparison with 33.11.0, filtering 10,000 documents took 21.0 ms at p95 for two animation-frame callbacks after settling, up from 16.7 ms. This was the only slowdown above the benchmark threshold across 150 comparisons. The same workload's total p95 fell from 113.2 to 104.2 ms, and both versions rendered 100 rows. The final comparison flagged different frame waits. Median paint for a 5,000-item queue rose from 24.7 to 29.1 ms, and median paint for a 10,000-row table filter rose from 13.4 to 21.2 ms (p95, 19.8 to 23.1 ms). The table filter’s no-op median rose from 17.1 to 22.3 ms for paint and from 17.4 to 22.5 ms overall. All workload counts matched in both runs.

Set `with-empty-axis` to show the clock ticks and track for a valid domain with zero intervals.

In a later Chromium run against 33.11.0, end-to-end p95 for filtering 10,000 documents rose from 82.5 to 113.3 ms, while the median moved from 80.2 to 80.3 ms. For 10,000 table rows, p95 rose from 31.1 to 46.7 ms and the median held at 31.0 ms. Chart label-only no-op p95 rose from 23.1 to 34.0 ms, and the 1,000-option select metadata update's p95 rose from 5.8 to 8.6 ms. These p95s are the maxima of seven samples. Functional counters matched in every workload.

A subsequent Chromium comparison found two p95 increases of 1.6 ms. Updating a 10,000-row table sort took 9.1 ms compared with 7.5 ms, and updating metadata for a 1,000-option select took 8.2 ms compared with 6.6 ms. Neither median crossed the timing threshold, and the functional counters matched across all 15 workloads.
