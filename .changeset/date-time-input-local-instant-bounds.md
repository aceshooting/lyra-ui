---
'@aceshooting/lyra-ui': patch
---

`lr-date-time-input` without `time-zone` now reads an instant `value`, `min` or `max` (`Z` or an explicit offset) on the browser's own wall clock instead of as a UTC wall time, so a `min` of the current instant rejects earlier local times in every zone. The dates of `min` and `max` are also forwarded to the calendar, which disables out-of-range days.
