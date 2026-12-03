---
'@aceshooting/lyra-ui': minor
---

`lr-input`, `lr-number-input` and `lr-native-time-input` emit a cancelable `lr-change-request` with `{ value, previousValue }` before a user commit (Enter, blur, stepping, clearing or keypad Apply). Calling `preventDefault()` restores the previous value in the field and its form data without emitting `change` or `lr-change`.
