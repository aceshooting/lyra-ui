---
'@aceshooting/lyra-ui': patch
---

Closed tooltips, popovers and dropdowns now defer reading their computed text direction until they open. This avoids forcing layout during their first render while preserving logical placement when the page direction changes.

The direction check adds up to six gzip bytes beyond the previous limits for the CDN autoloader and the conversation and layout bundles. Their size limits advance by 64 bytes each.

In the quick Chromium comparison with 35.3.0, the 10,000-row table's median no-op paint and total time each rose 2.6 ms. The 5,000-item ingestion queue's p95 update rose 3.0 ms and the 1,000-point chart's p95 settle rose 4.5 ms. All three standalone bundles had identical hashes across the comparison. The timings include browser scheduling, and these fixtures use no anchored overlays.
