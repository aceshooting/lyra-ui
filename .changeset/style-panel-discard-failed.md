---
'@aceshooting/lyra-ui': minor
---

`lr-style-panel` forgets a failed optional-sheet pick once the user picks that axis again, including re-picking the current choice with a click, Enter or Space, so a later `retry()` no longer overrides the newest choice. The new `discardFailed(axis?)` method forgets failed picks on demand, and the new `lr-style-error-clear` event (`detail: { axes }`) tells the host which axes' error and Retry UI to remove. Re-picking the current choice always emits it for that axis, even when the failure belongs to the host, so a host that keeps its own retry can drop it. A custom accent write now also counts as a newer accent pick.
