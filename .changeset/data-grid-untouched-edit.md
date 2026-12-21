---
'@aceshooting/lyra-ui': patch
---

`lr-data-grid` commits nothing when an inline editor closes on untouched text. A number under the default text editor stays a number, a date keeps its time of day, and a value refreshed while the editor was open is no longer overwritten.
