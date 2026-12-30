---
"@aceshooting/lyra-ui": patch
---

- `lr-condition-builder` reports limits on query lists, operators and options used by existing rows. It keeps valid rows when a limit is lowered after an update, even if the original input contained blank IDs. Changing an unrelated limit preserves the current value.
