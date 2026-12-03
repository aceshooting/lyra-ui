---
'@aceshooting/lyra-ui': patch
---

`lr-period-picker` now opens every granularity on the period holding the current period's reported end. Under `to-date` (or a `max` cutoff), switching a year to date to Custom range starts from 1 January to the cutoff, clamped to `min`/`max`, so Apply is available as shown instead of starting at the calendar year's end; Monthly, Weekly and Daily open on the month, week and day holding the cutoff.
