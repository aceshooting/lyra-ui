---
'@aceshooting/lyra-ui': patch
---

`@aceshooting/lyra-ui/testing` helpers report and respect what happens while they wait. `waitForLyraElement()` and `waitForToast()` now reject with the exception a `match` function throws at any point of the wait; before, one thrown after the first check was lost and the promise stayed pending until the timeout, or forever with `timeoutMs: Infinity`. `typeIntoSearch()` no longer writes to a field that a `beforeinput` listener edited, disabled or removed. `typeIntoControl()` on `lr-date-time-input` no longer commits the time part after an input listener replaced the time, disabled the control or removed it.
