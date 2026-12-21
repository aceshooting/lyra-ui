---
'@aceshooting/lyra-ui': patch
---

`lr-gantt` keeps acting on the focused task when new data inserts, removes or reorders rows, instead of on the row that took its place. A picked-up or dragged bar follows refreshed dates: a change made so far carries over, and dropping the bar untouched requests nothing.
