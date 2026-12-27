---
"@aceshooting/lyra-ui": patch
---

- Opening a modal `lr-dialog` or `lr-drawer` lays the page out once instead of twice. Locking the page scroll reads the root's padding only when a scrollbar has to be compensated for.
- `lr-markdown` and `lr-markdown-core` localize the name of each table once while a long answer streams in, instead of every name again for each new table.
- `lr-known-date` checks its visibility for an error announcement only when the error text changed, and an empty `lr-chat-viewport` measures nothing for the reading position.
- Opening an `lr-dialog` without an `autofocus` control reads the computed style of each element at most once, apart from one later measurement of the panel, instead of walking the whole dialog twice: 10 reads instead of 25 for a small form, and 3 instead of 6 to close it.
