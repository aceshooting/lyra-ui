---
'@aceshooting/lyra-ui': patch
---

Reduce the initial download of 91 components, among them `lr-select`, `lr-combobox`, `lr-number-input` and `lr-tree`, by about 0.9 KiB compressed each. They write plain numbers and lists without loading the check for option objects that an application passes. The text stays the same in every locale.
