---
'@aceshooting/lyra-ui': minor
---

Add `lr-time-strip` for proportional intervals on a numeric axis, with labeled ticks and edges, keyboard inspection, a counted legend, and a table alternative.

The new renderer and its helpers account for most of the registration bundle's increase from 1,656,091 to 1,660,112 gzip bytes alongside the table, tab and bar-list updates. The translated labels add 12,044 unpacked bytes across the existing catalogs.

The installed core graph reaches 6,080,359 raw bytes across 12 files. The extra file is the on-demand bar-list hint runtime.

A quick Chromium comparison against 33.9.0 produced matching functional results and work counts across all 15 workloads. Six update-phase p95 timings exceeded both the 15% and 1 ms thresholds. Ingestion queue progress took 6.2 ms longer, table filtering 5.0 ms longer, Chart.js assignment 4.8 ms longer, table sorting 2.4 ms longer, and table assignment and select metadata updates each took 1.4 ms longer. The affected workloads' p95 total time through paint changed by −0.4 to +0.3 ms.

The table adds one attribute binding per rendered cell. In three interleaved replays, pooled update p95 for 10,000 rows moved from 6.5 to 6.4 ms for assignment, 16.5 to 16.4 ms for sorting, and 26.2 to 25.6 ms for filtering. An alternating-order replay of the same builds also kept ingestion queue, Chart.js, and select update timings within the comparison limits. Ingestion queue paint was slower in the reverse order, with a pooled median of 19.4 to 23.6 ms and pooled p95 total time of 62.8 to 62.9 ms.

The separate A/B benchmark passed for button creation, data-grid assignment, and virtual-list assignment. Each 95% interval included zero.
