---
'@aceshooting/lyra-ui': minor
---

New `lr-scheduler` (data family, experimental): day, week and work-week time-grid views with an all-day row, side-by-side layout for overlapping events, a current-time line, business-hours shading, `time-zone` support across daylight-saving changes, and host-applied create, move and resize through the cancelable `lr-event-create`, `lr-event-move` and `lr-event-resize` events (pointer and keyboard, mirrored under RTL). Below a 30rem allocation the week views collapse to one day with the day headers as a toggle strip. It reads `lr-calendar`'s event records unchanged, adding optional `end` and `allDay` fields; `lr-calendar` now also accepts an ISO date-time string as an event `date`, so one array can feed both components.
