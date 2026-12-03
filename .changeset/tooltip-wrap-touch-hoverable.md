---
"@aceshooting/lyra-ui": patch
---

`lr-tooltip` fixes three interaction and layout defects. The bubble now resets `white-space`, so its content wraps inside the maximum inline size even when the trigger sits in a `nowrap` context such as a table header. With both `hover` and `click` in `trigger`, one touch tap opens the tooltip once and keeps it open, instead of the tap's click closing what its compatibility hover had just opened when `show-delay` is `0`; a second tap still closes it. A pointer that moves from the trigger onto the bubble within the hide delay now keeps a plain-text hover tooltip open while it rests there, as it already did for actionable content; leaving both the trigger and the bubble, or pressing Escape, closes it.
