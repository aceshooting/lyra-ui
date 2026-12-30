---
'@aceshooting/lyra-ui': patch
---

Components including `lr-select`, `lr-combobox`, `lr-number-input` and `lr-tree` load less JavaScript initially by formatting plain numbers and lists without custom-option checks. The text stays the same in every locale.
