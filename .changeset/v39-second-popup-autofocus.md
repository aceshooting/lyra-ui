---
'@aceshooting/lyra-ui': patch
---

- `lr-popover`, `lr-color-picker` and `lr-period-picker`: one that opens right after a non-modal `lr-sheet`, before the sheet takes the focus, now gets its own initial focus.
- The focus that a closing dialog or panel returns a moment later no longer comes back in an application inside a shadow root after another control there had the focus.
