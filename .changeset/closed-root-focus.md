---
'@aceshooting/lyra-ui': patch
---

Focus handling now works when an application places the components inside its own closed shadow root:

- `lr-dialog` returns the focus to the control that opened it.
- `lr-comment-thread`, `lr-file-tree`, `lr-flow-canvas`, `lr-org-chart`, `lr-transfer-manager` and `lr-pdf-viewer` keep or restore the focus when the focused control is replaced, disabled or removed.
- `lr-input` no longer takes the focus back from a control chosen before its first render.
