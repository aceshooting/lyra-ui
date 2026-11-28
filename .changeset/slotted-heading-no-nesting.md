---
"@aceshooting/lyra-ui": patch
---
`lr-callout`, `lr-dialog`, `lr-drawer` and `lr-app-rail-group` no longer nest headings: when the heading (or dialog `label`) slot holds its own `h1`–`h6` or `role="heading"` element, the wrapper drops its heading role and level, and the dialog title wrapper is now a `div` so a slotted heading is valid markup.
