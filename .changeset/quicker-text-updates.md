---
'@aceshooting/lyra-ui': patch
---

Pages with many tags, callouts or toasts respond faster when their texts change together: the remove button of `lr-tag` and the message observer of `lr-toast-item` follow new text with much less work, and `lr-callout` announces the changes of one moment together, in the same order as before. An `lr-callout` that closes or empties in the same moment is no longer announced. Its announcement now reaches the page a moment later in the same task: a test that reads the live region right after an `lr-callout` change must wait for it. An `lr-progress-bar` without slotted content appears faster.
