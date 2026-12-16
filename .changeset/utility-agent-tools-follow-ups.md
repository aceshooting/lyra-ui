---
"@aceshooting/lyra-ui": patch
---

Fix styling, timing and export edge cases in utility and agent-tools components:

- A selected `lr-compare-panel` vote button stays readable while it is pressed in forced-colors mode.
- `lr-poll-status` with `pause-when-hidden` no longer emits `lr-poll-due` early when its tab becomes visible, or it moves to another document, before its first update.
- The action buttons of `lr-artifact-panel`, `lr-browser-frame`, `lr-commit-card` and `lr-test-results` use their own small font size instead of the inherited one.
- `lr-agent-run` colors a `primary` metric like a `brand` one.
- The launcher layout of `lr-style-panel` keeps its light/dark button in step with the operating system while no mode is chosen.
- `lr-export-button` handles very long sparse `rows`, `columns` and `getRows` arrays without walking their empty positions, and a `getRows` callback that replaces `columns` no longer changes which fields the running download may contain.
- `lr-counter` stops its timer when the next month or year lies beyond the range of `Date`, instead of waking every second.
- `lr-approval-queue` no longer announces an outcome for a held decision that was rejected, or whose review the host closed or deselected, and announces every other resolved decision exactly once.
