---
"@aceshooting/lyra-ui": patch
---

- `lr-combobox`: when it closes while `source` still searches for typed text, the late answer is dropped, the loading state ends, and a search that still waits for `source-delay` no longer starts. Opening it again loads the options for the current text and never shows those of the old one first.
