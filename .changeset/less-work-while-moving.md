---
"@aceshooting/lyra-ui": patch
---

- `lr-code-editor`: a caret move in wrapped text no longer measures every line number again.
- `lr-transfer-list` and `lr-tree-select`: scrolling, clicking and arrow keys no longer search the whole list again.
- `lr-tab-group`: changes inside a panel no longer wake the group.
- `lr-date-picker`: a day hover no longer formats every year of the caption select again, nor does a range pick without `isDateDisabled`, `minRange` and `maxRange`.
