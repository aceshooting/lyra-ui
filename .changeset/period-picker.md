---
'@aceshooting/lyra-ui': minor
---

Add `<lr-period-picker>`, a dashboard period navigator: previous and next buttons around a trigger naming the current period (`‹ November 2026 ›`). The trigger opens a dialog listing All time, Yearly, Monthly, Weekly, Daily and Custom range beside a matching date picker. `value` is a compact period string (`month:2026-11`, `week:2026-11-23`, `custom:2026-01-05/2026-03-01`, `all`) and `period` the resolved `{ granularity, start, end }`. Steps move by the period's own length within `min`/`max`, `to-date` clamps the current period to today, `formatLabel` replaces the label, and every step or pick dispatches a cancelable `lr-change-request` before `lr-change`. `parsePeriodValue()`, `formatPeriodValue()` and `shiftPeriod()` are exported for persistence and server code.

Custom ranges can also be typed into the two date fields. The calendar and fields share a draft, and Apply commits a complete range within the configured bounds.

Switching from Yearly to Monthly opens the month grid. Recreating the embedded calendar on a granularity change brings the CDN and manual autoloaders to 1,942,409 and 1,942,278 gzip bytes. Their ceilings round up to 1,942,464 and 1,942,336 bytes.
