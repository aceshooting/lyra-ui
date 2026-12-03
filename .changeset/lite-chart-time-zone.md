---
"@aceshooting/lyra-ui": minor
---

`lr-lite-chart` adds an opt-in `time-zone` attribute (an IANA zone name or `local`) so `time-axis`
ticks fall on that zone's hour, day and month boundaries, including across daylight-saving changes,
and tick labels and the default time readout are formatted in that zone. Unset keeps UTC.
