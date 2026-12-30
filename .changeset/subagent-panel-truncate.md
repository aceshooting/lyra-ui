---
"@aceshooting/lyra-ui": minor
---

`lr-subagent-panel` has a new `truncate` attribute. It keeps each run's label or link on one line and ends it with an ellipsis when it does not fit. It covers `runs` and `navigationRuns`. The full label stays in the accessible name, and a cut label shows it as a `title` under a mouse or pen pointer (not on touch).
