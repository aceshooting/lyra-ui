---
"@aceshooting/lyra-ui": patch
---
`lr-stepper`, `lr-toggle-group` and `lr-reorder-list` hydrate server-rendered children without a mismatch, projecting step numbers, the roving tab stop and move boundaries right after hydration; `lr-reorder-list` also no longer throws when it upgrades before its items.
