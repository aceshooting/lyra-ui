---
'@aceshooting/lyra-ui': minor
---

Add `lr-kanban`, an accessible multi-column board with optional swimlanes, per-column work-in-progress limits, keyboard and pointer card movement, and windowed rendering of long columns. Moves are proposed through a cancelable `lr-card-move-request`; unless a listener prevents it, the board assigns a new `cards` array and fires `lr-card-move`.
