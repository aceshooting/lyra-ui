---
'@aceshooting/lyra-ui': patch
---

`lr-date-time-input` with `time-zone` counts `step` on that zone's wall clock. Whole hours are valid in half-hour zones such as Asia/Kolkata, and a daily step keeps its clock time across daylight-saving changes.
