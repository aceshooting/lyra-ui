---
"@aceshooting/lyra-ui": patch
---

- `lr-table` handles clicks and keys inside forms whose controls have names such as `matches` or `closest`.
- `lr-span-waterfall` and `lr-trace-tree` try to load the source view again when reconnected after a load failure.
- `lr-scheduler` restores focus to a time slot in one render when a picked-up event disappears and the visible hours shrink.
